/**
 * Alta (contrato §8.1) y apertura de la credencial (contrato §8.2).
 *
 * Fase 1: `seal = null`, `recovery = null`, `lock_scope = 'data'`. Sin cambio de PIN.
 * El conteo de intentos no vive aquí: `core/lock` lo escribe antes de llamar a `openCredential`.
 */
import type { CryptoMetaRepository } from '../storage/crypto-meta-repository';
import { StorageError } from '../storage/errors';
import type { CryptoMetaV1, CryptoMetaWritable, DekEntry, WrappedDek } from '../storage/types';
import {
  isArrayBuffer,
  randomBytes,
  sameBytes,
  toBytes,
  wipe,
  type Bytes,
  type RandomSource,
} from './bytes';
import {
  calibrateIterations,
  deriveKek,
  HKDF_INFO,
  isAllowedNewIterations,
  KDF_ALG,
  PBKDF2_MAX_ITERATIONS,
  PBKDF2_MIN_ITERATIONS,
  SALT_BYTES,
} from './kdf';
import { probeCryptoSupport } from './probe';
import { checkNewSecret, encodeSecret, type SecretInput, type SecretRejection } from './secret';
import { DEK_BYTES, importDek, IV_BYTES, openDeviceLayer, unwrapDek, wrapWithDeviceKey, wrapWithKek } from './wrap';

export const DEFAULT_AUTOLOCK_IDLE_MS = 120_000;
export const DEFAULT_AUTOLOCK_HIDDEN_MS = 15_000;

const FIRST_KID = 1;

export interface ActiveDek {
  kid: number;
  /** AES-GCM-256 no extraíble. */
  key: CryptoKey;
}

export type CredentialFailure = 'kdf-floor' | 'verification' | 'storage';

export type CreateCredentialResult =
  | { status: 'created'; dek: ActiveDek; layers: 1 | 2 }
  | { status: 'rejected'; reason: SecretRejection }
  | { status: 'unsupported' }
  | { status: 'exists' }
  | { status: 'cancelled' }
  | { status: 'failed'; reason: CredentialFailure };

export interface CreateCredentialDeps {
  repository: CryptoMetaRepository;
  /** Cancela mientras no se haya escrito nada (Salir durante "Preparando…"). */
  signal?: AbortSignal;
  calibrate?: () => Promise<number>;
  random?: RandomSource;
}

/** DK no extraíble. Si no se puede crear, se opera con una capa (contrato §8.1.3). */
async function generateDeviceKey(): Promise<CryptoKey | null> {
  try {
    return await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  } catch {
    return null;
  }
}

function buildRecord(
  mode: SecretInput['mode'],
  salt: Bytes,
  iterations: number,
  dk: CryptoKey | null,
  wrapped: WrappedDek,
): CryptoMetaWritable {
  return {
    id: 'main',
    schema: 1,
    auth: { mode },
    kdf: { alg: KDF_ALG, iter: iterations, salt, hkdf_info: HKDF_INFO },
    deks: [{ kid: FIRST_KID, state: 'active', wrapped }],
    dk,
    seal: null,
    recovery: null,
    lockout: { fails: 0, locked_until: 0, last_attempt: 0 },
    policy: {
      autolock_idle_ms: DEFAULT_AUTOLOCK_IDLE_MS,
      autolock_hidden_ms: DEFAULT_AUTOLOCK_HIDDEN_MS,
      lock_scope: 'data',
    },
    enc_count: 0,
  };
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function isCode(error: unknown, code: StorageError['code']): boolean {
  return error instanceof StorageError && error.code === code;
}

/**
 * Un navegador podría guardar la DK y luego no poder usarla. Sin recuperación, eso dejaría
 * los datos inservibles, así que se relee y se prueba. Si no abre, se baja a una capa.
 */
async function ensureStoredDeviceKeyWorks(
  repository: CryptoMetaRepository,
  record: CryptoMetaWritable,
  inner: WrappedDek,
): Promise<1 | 2> {
  const stored = await repository.read();
  const entry = stored?.deks[0];
  if (stored?.dk == null || entry === undefined) return 2;
  try {
    await openDeviceLayer(entry.wrapped, entry.kid, stored.dk);
    return 2;
  } catch {
    const { lockout: _lockout, ...replacement } = record;
    await repository.replace({
      ...replacement,
      dk: null,
      deks: [{ kid: FIRST_KID, state: 'active', wrapped: inner }],
    });
    return 1;
  }
}

/** Alta completa. Nada se escribe si la verificación no pasa. Los resultados esperados no lanzan. */
export async function createCredential(
  request: { secret: SecretInput; confirmation: string },
  deps: CreateCredentialDeps,
): Promise<CreateCredentialResult> {
  const { repository, signal, calibrate = calibrateIterations, random = randomBytes } = deps;
  const rejection = checkNewSecret(request.secret, request.confirmation);
  if (rejection !== null) return { status: 'rejected', reason: rejection };

  const secretBytes = encodeSecret(request.secret);
  if (secretBytes === null) return { status: 'rejected', reason: 'invalid' };

  let dekRaw: Bytes | null = null;
  try {
    if (!(await probeCryptoSupport()).supported) return { status: 'unsupported' };
    // Un fallo de lectura no equivale a "no hay PIN": nunca debe llevar a crear otro.
    if ((await repository.read()) !== undefined) return { status: 'exists' };

    const iterations = await calibrate();
    if (!isAllowedNewIterations(iterations)) return { status: 'failed', reason: 'kdf-floor' };

    dekRaw = random(DEK_BYTES);
    const salt = random(SALT_BYTES);
    const kek = await deriveKek(secretBytes, salt, iterations);
    const dk = await generateDeviceKey();
    const inner = await wrapWithKek(kek, dekRaw, FIRST_KID, random);
    const wrapped = dk === null ? inner : await wrapWithDeviceKey(dk, inner, FIRST_KID, random);
    let record = buildRecord(request.secret.mode, salt, iterations, dk, wrapped);

    // §8.1.5: se recorre el mismo camino que el desbloqueo, con el registro que se va a escribir.
    const opened = await openCredential(record, secretBytes);
    const verified = opened !== null && sameBytes(opened, dekRaw);
    if (opened !== null) wipe(opened);
    if (!verified) return { status: 'failed', reason: 'verification' };

    if (isAborted(signal)) return { status: 'cancelled' };

    let layers: 1 | 2 = record.dk === null ? 1 : 2;
    try {
      await repository.create(record);
    } catch (error) {
      // §3.4: solo este error baja a una capa. Cuota o fallo de escritura se informan.
      if (!isCode(error, 'not-cloneable') || record.dk === null) throw error;
      record = buildRecord(request.secret.mode, salt, iterations, null, inner);
      const reopened = await unwrapDek(inner, FIRST_KID, kek, null);
      const stillValid = sameBytes(reopened, dekRaw);
      wipe(reopened);
      if (!stillValid) return { status: 'failed', reason: 'verification' };
      if (isAborted(signal)) return { status: 'cancelled' };
      await repository.create(record);
      layers = 1;
    }
    if (layers === 2) layers = await ensureStoredDeviceKeyWorks(repository, record, inner);

    const key = await importDek(toBytes(dekRaw));
    return { status: 'created', dek: { kid: FIRST_KID, key }, layers };
  } catch (error) {
    if (isCode(error, 'crypto-meta-exists')) return { status: 'exists' };
    return { status: 'failed', reason: 'storage' };
  } finally {
    if (dekRaw !== null) wipe(dekRaw);
    wipe(secretBytes);
  }
}

/** Entrada `active` única, o `undefined` si el registro no la tiene. */
function findActiveEntry(meta: CryptoMetaV1): DekEntry | undefined {
  const active = meta.deks.filter((entry) => entry?.state === 'active');
  return active.length === 1 ? active[0] : undefined;
}

/**
 * ¿Se puede intentar abrir este registro? Se revisa antes de contar el intento.
 *
 * Un `iter` por debajo del piso se permite a propósito (contrato §9): no descifra nada por
 * sí solo, y rechazarlo convertiría un dato alterado en la pérdida de todo el expediente.
 * Un `iter` por encima del tope se rechaza, porque colgaría el desbloqueo.
 */
export function isUsableCredential(meta: CryptoMetaV1): boolean {
  const { kdf, auth, dk } = meta;
  if (auth?.mode !== 'pin' && auth?.mode !== 'passphrase') return false;
  if (kdf?.alg !== KDF_ALG || kdf.hkdf_info !== HKDF_INFO) return false;
  if (!(kdf.salt instanceof Uint8Array) || kdf.salt.byteLength !== SALT_BYTES) return false;
  if (!Number.isSafeInteger(kdf.iter) || kdf.iter < 1 || kdf.iter > PBKDF2_MAX_ITERATIONS) return false;

  const entry = findActiveEntry(meta);
  if (entry === undefined || !Number.isSafeInteger(entry.kid) || entry.kid < 1) return false;
  const { wrapped } = entry;
  if (!(wrapped?.iv instanceof Uint8Array) || wrapped.iv.byteLength !== IV_BYTES) return false;
  if (!isArrayBuffer(wrapped.ct)) return false;
  if (wrapped.layers === 1) return wrapped.ct.byteLength === 48;
  return wrapped.layers === 2 && wrapped.ct.byteLength === 76 && dk != null;
}

/**
 * Abre la envoltura con el `iter` guardado. `null` ante cualquier fallo, sin causa: PIN
 * incorrecto, AAD alterado, DK ajena y bytes dañados son indistinguibles (contrato §8.2.3).
 */
export async function openCredential(meta: CryptoMetaV1, secret: Uint8Array): Promise<Bytes | null> {
  try {
    const entry = findActiveEntry(meta);
    if (entry === undefined) return null;
    const kek = await deriveKek(secret, meta.kdf.salt, meta.kdf.iter);
    return await unwrapDek(entry.wrapped, entry.kid, kek, meta.dk);
  } catch {
    return null;
  }
}

export function needsKdfUpgrade(meta: CryptoMetaV1): boolean {
  return meta.kdf.iter < PBKDF2_MIN_ITERATIONS;
}

/**
 * `iter` por debajo del piso tras un desbloqueo correcto (contrato §9, aviso E-11): reenvuelve
 * con sal e `iter` nuevos. Mismo secreto y misma DEK: esto no es el cambio de PIN de §8.4.
 *
 * Devuelve `true` si quedó actualizado. Un fallo no impide desbloquear y se reintenta después.
 */
export async function upgradeKdf(
  meta: CryptoMetaV1,
  secret: Uint8Array,
  dekRaw: Uint8Array,
  deps: Pick<CreateCredentialDeps, 'repository' | 'calibrate' | 'random'>,
): Promise<boolean> {
  const { repository, calibrate = calibrateIterations, random = randomBytes } = deps;
  const entry = findActiveEntry(meta);
  // La rotación de DEK y el sello llegan después; aquí no hay cómo reenvolverlos.
  if (entry === undefined || meta.deks.length !== 1 || meta.seal !== null) return false;
  try {
    const iterations = await calibrate();
    if (!isAllowedNewIterations(iterations)) return false;
    const salt = random(SALT_BYTES);
    const kek = await deriveKek(secret, salt, iterations);
    const inner = await wrapWithKek(kek, dekRaw, entry.kid, random);
    const wrapped = meta.dk === null ? inner : await wrapWithDeviceKey(meta.dk, inner, entry.kid, random);
    const { lockout: _lockout, ...current } = meta;
    const candidate: CryptoMetaV1 = {
      ...meta,
      kdf: { ...meta.kdf, iter: iterations, salt },
      deks: [{ ...entry, wrapped }],
    };
    const opened = await openCredential(candidate, secret);
    const verified = opened !== null && sameBytes(opened, dekRaw);
    if (opened !== null) wipe(opened);
    if (!verified) return false;
    await repository.replace({ ...current, seal: null, kdf: candidate.kdf, deks: candidate.deks });
    return true;
  } catch {
    return false;
  }
}
