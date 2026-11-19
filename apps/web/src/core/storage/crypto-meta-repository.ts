/**
 * Repositorio de `crypto_meta` (RF-16).
 *
 * Solo guarda y lee. No deriva llaves ni decide cuánto dura una pausa: eso es de
 * `core/crypto` y `core/lock`. Revisa la forma del registro para que un error de
 * programación no deje un campo prohibido en claro (`encrypted-record-format.md` §7).
 *
 * No existe un método para borrar: RF-18 llega en la Fase 2 y usa `deleteDatabase`.
 */
import type { DbSource } from './db';
import { StorageError } from './errors';
import { commit } from './transaction';
import type {
  CryptoMetaReplacement,
  CryptoMetaV1,
  CryptoMetaWritable,
  LockoutState,
} from './types';

const STORE = 'crypto_meta';
const RECORD_ID = 'main';

/**
 * Escritura de `crypto_meta` en disco antes de confirmar. Importa en dos casos: perder
 * la envoltura deja los datos inservibles, y perder un intento contado regala intentos.
 * El navegador que no conozca la opción la ignora.
 */
const STRICT: IDBTransactionOptions = { durability: 'strict' };

/** Exactamente estos campos. Rechaza por ejemplo una longitud del PIN (contrato §7, AC-1.5). */
const ALLOWED_FIELDS: ReadonlySet<string> = new Set([
  'id',
  'schema',
  'auth',
  'kdf',
  'deks',
  'dk',
  'seal',
  'recovery',
  'lockout',
  'policy',
  'enc_count',
]);

/** `ct` de la envoltura según el número de capas (contrato §7). */
const WRAPPED_CT_BYTES: Readonly<Record<number, number>> = { 1: 48, 2: 76 };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isArrayBuffer(value: unknown): value is ArrayBuffer {
  return Object.prototype.toString.call(value) === '[object ArrayBuffer]';
}

function isBytes(value: unknown, length: number): boolean {
  return value instanceof Uint8Array && value.byteLength === length;
}

function isCount(value: unknown): boolean {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isLockout(value: unknown): value is LockoutState {
  return (
    isRecord(value) &&
    isCount(value.fails) &&
    isCount(value.locked_until) &&
    isCount(value.last_attempt) &&
    Object.keys(value).length === 3
  );
}

function isNonExtractableKey(value: unknown): boolean {
  return (
    Object.prototype.toString.call(value) === '[object CryptoKey]' &&
    isRecord(value) &&
    value.type === 'secret' &&
    value.extractable === false
  );
}

function invalid(detail: string): StorageError {
  return new StorageError('crypto-meta-invalid', { detail });
}

/** Lo mínimo que debe cumplir cualquier registro leído. No rechaza por política. */
function assertReadable(value: unknown): asserts value is CryptoMetaV1 {
  if (!isRecord(value) || value.id !== RECORD_ID) throw invalid('id');
  if (typeof value.schema === 'number' && value.schema > 1) {
    // Contrato §4: lo que no se entiende no se toca ni se borra.
    throw new StorageError('crypto-meta-unsupported');
  }
  if (value.schema !== 1) throw invalid('schema');
  if (!isLockout(value.lockout)) throw invalid('lockout');
  if (!Array.isArray(value.deks) || value.deks.length === 0) throw invalid('deks');
}

/** Lo que debe cumplir un registro para poder escribirse en la Fase 1. */
/**
 * Exactamente esos campos en un objeto anidado. Sin esto, `kdf`, `policy` o `deks` podrían
 * llevar datos de más, por ejemplo la longitud del PIN (contrato §7, AC-1.5).
 */
function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => own.includes(key));
}

function assertWritable(value: unknown): asserts value is CryptoMetaWritable {
  assertReadable(value);
  const record: Record<string, unknown> = { ...value };

  for (const field of Object.keys(record)) {
    if (!ALLOWED_FIELDS.has(field)) throw invalid('campo no permitido');
  }
  for (const field of ALLOWED_FIELDS) {
    if (!(field in record)) throw invalid('campo faltante');
  }

  // Decisiones cerradas: D-01, D-03 y "Hueco reservado".
  if (value.seal !== null) throw invalid('seal debe ser null');
  if (value.recovery !== null) throw invalid('recovery debe ser null');
  if (!isRecord(value.policy) || value.policy.lock_scope !== 'data') throw invalid('lock_scope');
  if (!isCount(value.policy.autolock_idle_ms) || !isCount(value.policy.autolock_hidden_ms)) {
    throw invalid('policy');
  }
  if (!hasExactKeys(value.policy, ['autolock_idle_ms', 'autolock_hidden_ms', 'lock_scope'])) {
    throw invalid('policy: campo no permitido');
  }

  if (!isRecord(value.auth) || (value.auth.mode !== 'pin' && value.auth.mode !== 'passphrase')) {
    throw invalid('auth');
  }
  if (Object.keys(value.auth).length !== 1) throw invalid('auth: campo no permitido');
  if (!isRecord(value.kdf) || !isCount(value.kdf.iter) || !isBytes(value.kdf.salt, 32)) {
    throw invalid('kdf');
  }
  if (
    !hasExactKeys(value.kdf, ['alg', 'iter', 'salt', 'hkdf_info']) ||
    value.kdf.alg !== 'PBKDF2-HMAC-SHA256' ||
    value.kdf.hkdf_info !== 'contigo/v1/kek'
  ) {
    throw invalid('kdf: campo no permitido');
  }
  if (!isCount(value.enc_count)) throw invalid('enc_count');
  if (value.dk !== null && !isNonExtractableKey(value.dk)) throw invalid('dk');

  for (const dek of value.deks) {
    const wrapped: unknown = isRecord(dek) ? dek.wrapped : undefined;
    if (!isRecord(wrapped) || !isBytes(wrapped.iv, 12) || !isArrayBuffer(wrapped.ct)) {
      throw invalid('deks.wrapped');
    }
    if (!isRecord(dek) || !hasExactKeys(dek, ['kid', 'state', 'wrapped']) || !hasExactKeys(wrapped, ['layers', 'iv', 'ct'])) {
      throw invalid('deks: campo no permitido');
    }
    const expected = typeof wrapped.layers === 'number' ? WRAPPED_CT_BYTES[wrapped.layers] : undefined;
    if (expected === undefined || wrapped.ct.byteLength !== expected) throw invalid('deks.wrapped.ct');
    if (wrapped.layers === 2 && value.dk === null) throw invalid('layers = 2 requiere dk');
  }
}

export interface CryptoMetaRepository {
  /**
   * `undefined` significa "sin inicializar". Un fallo de lectura RECHAZA: nunca debe
   * confundirse con "no hay PIN" y llevar a crear uno.
   */
  read(): Promise<CryptoMetaV1 | undefined>;

  /** Alta (contrato §8.1.6). Una transacción. Si ya existe, rechaza y no sobrescribe. */
  create(record: CryptoMetaWritable): Promise<void>;

  /**
   * Reemplaza todo menos `lockout`, en una transacción (contrato §8.4, §9).
   * Conserva el `lockout` vigente aunque `record` se haya calculado hace tiempo.
   */
  replace(record: CryptoMetaReplacement): Promise<void>;

  /**
   * Cambia solo `lockout`, en su propia transacción. Resuelve con el valor nuevo cuando
   * quedó confirmado (escritura previa, contrato §8.2.2).
   *
   * `next` recibe el valor vigente dentro de la transacción, para que dos pestañas no
   * pierdan intentos. Debe ser síncrona y pura; la política la aporta `core/lock`.
   *
   * Si rechaza, el intento NO quedó contado y quien llama no debe derivar la llave.
   */
  updateLockout(next: (current: Readonly<LockoutState>) => LockoutState): Promise<LockoutState>;
}

export function createCryptoMetaRepository(getDb: DbSource): CryptoMetaRepository {
  return {
    async read() {
      const db = await getDb();
      const record: unknown = await db.get(STORE, RECORD_ID);
      if (record === undefined) return undefined;
      assertReadable(record);
      return record;
    },

    async create(record) {
      assertWritable(record);
      const db = await getDb();
      const transaction = db.transaction(STORE, 'readwrite', STRICT);
      await commit(transaction, async () => {
        const store = transaction.store;
        if ((await store.getKey(RECORD_ID)) !== undefined) {
          throw new StorageError('crypto-meta-exists');
        }
        await store.add(record);
      });
    },

    async replace(record) {
      const db = await getDb();
      const transaction = db.transaction(STORE, 'readwrite', STRICT);
      await commit(transaction, async () => {
        const store = transaction.store;
        const stored: unknown = await store.get(RECORD_ID);
        if (stored === undefined) throw new StorageError('crypto-meta-missing');
        assertReadable(stored);
        const merged = { ...record, lockout: stored.lockout };
        assertWritable(merged);
        await store.put(merged);
      });
    },

    async updateLockout(next) {
      const db = await getDb();
      const transaction = db.transaction(STORE, 'readwrite', STRICT);
      return commit(transaction, async () => {
        const store = transaction.store;
        const stored: unknown = await store.get(RECORD_ID);
        if (stored === undefined) throw new StorageError('crypto-meta-missing');
        assertReadable(stored);
        const lockout = next(stored.lockout);
        if (!isLockout(lockout)) throw invalid('lockout');
        await store.put({ ...stored, lockout });
        return lockout;
      });
    },
  };
}
