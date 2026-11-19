/**
 * Sobre de registro cifrado v1 (`encrypted-record-format.md` §4 y §5, CERRADO).
 *
 *   plaintext = u32be(len(payload)) ‖ payload ‖ 0x00 * pad,  pad = (-(4 + len)) mod B
 *   ct        = AES-GCM-256(DEK, iv de 12 B aleatorio, plaintext, AAD = "id|kind|v|kid")
 *
 * B = 256 para incident, contact y draft; B = 4096 para evidence. La AAD no se guarda: mover un
 * `ct` a otro `id`, cambiar su `kind` o rotular otro `kid` hace fallar la autenticación.
 *
 * Solo `crypto.subtle`. Este módulo no conoce IndexedDB ni los esquemas JSON de cada tipo.
 */
import type { EncryptedRecordV1, SecureKind } from '../storage/types';
import type { ActiveDek } from './credential';
import { concatBytes, encodeUtf8, isArrayBuffer, randomBytes, toBytes, type Bytes, type RandomSource } from './bytes';
import { IV_BYTES } from './wrap';

export const RECORD_VERSION = 1;
const TAG_BYTES = 16;
const LENGTH_PREFIX_BYTES = 4;

/** Plaintext enmarcado máximo por registro (§5): 16 MiB. */
export const RECORD_MAX_PLAINTEXT_BYTES = 16 * 1024 * 1024;
/** Cotas de `ct` al leer (§4): entre 20 B y 16 MiB + 4096 + 20 B. */
export const RECORD_MIN_CT_BYTES = 20;
export const RECORD_MAX_CT_BYTES = RECORD_MAX_PLAINTEXT_BYTES + 4096 + 20;

export const PAD_BLOCK: Readonly<Record<SecureKind, number>> = {
  incident: 256,
  contact: 256,
  draft: 256,
  evidence: 4096,
};

export const SECURE_KINDS: readonly SecureKind[] = ['incident', 'evidence', 'contact', 'draft'];

/**
 * - `corrupt`: el registro no autentica o su contenido no cumple el formato. Nunca se distingue
 *   la causa (bit alterado, AAD distinta, llave equivocada).
 * - `key-unavailable`: el registro usa un `kid` que no es la DEK de la sesión.
 * - `too-large`: el plaintext enmarcado excede 16 MiB.
 */
export type RecordCryptoErrorCode = 'corrupt' | 'key-unavailable' | 'too-large';

export class RecordCryptoError extends Error {
  readonly code: RecordCryptoErrorCode;

  constructor(code: RecordCryptoErrorCode, options?: { cause?: unknown }) {
    super(code, { cause: options?.cause });
    this.name = 'RecordCryptoError';
    this.code = code;
  }
}

/** AAD de §4: `${id}|${kind}|${v}|${kid}`, decimal ASCII sin ceros a la izquierda. */
export function recordAad(id: string, kind: SecureKind, v: number, kid: number): Bytes {
  return encodeUtf8(`${id}|${kind}|${v}|${kid}`);
}

export function framePayload(payload: Uint8Array, block: number): Bytes {
  const used = LENGTH_PREFIX_BYTES + payload.byteLength;
  const total = used + ((block - (used % block)) % block);
  if (total > RECORD_MAX_PLAINTEXT_BYTES) throw new RecordCryptoError('too-large');
  const framed = new Uint8Array(total);
  new DataView(framed.buffer).setUint32(0, payload.byteLength, false);
  framed.set(payload, LENGTH_PREFIX_BYTES);
  return framed;
}

/** Verifica la longitud y que todo el relleno sea cero (§5); si no, es corrupción. */
export function unframePayload(plaintext: Uint8Array): Bytes {
  if (plaintext.byteLength < LENGTH_PREFIX_BYTES) throw new RecordCryptoError('corrupt');
  const length = new DataView(plaintext.buffer, plaintext.byteOffset, plaintext.byteLength).getUint32(0, false);
  const end = LENGTH_PREFIX_BYTES + length;
  if (end > plaintext.byteLength) throw new RecordCryptoError('corrupt');
  for (let index = end; index < plaintext.byteLength; index += 1) {
    if (plaintext[index] !== 0) throw new RecordCryptoError('corrupt');
  }
  return plaintext.slice(LENGTH_PREFIX_BYTES, end);
}

export interface SealRequest {
  id: string;
  kind: SecureKind;
  dek: ActiveDek;
  payload: Uint8Array;
  /** Solo los vectores de prueba inyectan otra fuente. */
  random?: RandomSource;
}

/** Cifra con un IV nuevo cada vez, incluso al reescribir el mismo `id` (§6). */
export async function sealRecord({ id, kind, dek, payload, random = randomBytes }: SealRequest): Promise<EncryptedRecordV1> {
  const framed = framePayload(payload, PAD_BLOCK[kind]);
  const iv = random(IV_BYTES);
  try {
    const ct = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: recordAad(id, kind, RECORD_VERSION, dek.kid), tagLength: TAG_BYTES * 8 },
      dek.key,
      framed,
    );
    return { id, kind, v: RECORD_VERSION, kid: dek.kid, iv, ct };
  } finally {
    framed.fill(0);
  }
}

/**
 * Descifra y desenmarca. Rechaza con `corrupt` ante cualquier fallo de autenticación o formato.
 * No borra ni modifica el registro.
 */
export async function openRecord(record: EncryptedRecordV1, dek: ActiveDek): Promise<Bytes> {
  if (record.kid !== dek.kid) throw new RecordCryptoError('key-unavailable');
  if (
    record.v !== RECORD_VERSION ||
    !(record.iv instanceof Uint8Array) ||
    record.iv.byteLength !== IV_BYTES ||
    !isArrayBuffer(record.ct) ||
    record.ct.byteLength < RECORD_MIN_CT_BYTES ||
    record.ct.byteLength > RECORD_MAX_CT_BYTES
  ) {
    throw new RecordCryptoError('corrupt');
  }
  let plaintext: Bytes;
  try {
    plaintext = new Uint8Array(
      await crypto.subtle.decrypt(
        {
          name: 'AES-GCM',
          iv: toBytes(record.iv),
          additionalData: recordAad(record.id, record.kind, record.v, record.kid),
          tagLength: TAG_BYTES * 8,
        },
        dek.key,
        toBytes(record.ct),
      ),
    );
  } catch (error) {
    throw new RecordCryptoError('corrupt', { cause: error });
  }
  try {
    return unframePayload(plaintext);
  } finally {
    plaintext.fill(0);
  }
}

/** Payload de `evidence` (§5): `u32be(len(meta)) ‖ meta ‖ bytes`. */
export function packEvidence(meta: Uint8Array, file: Uint8Array): Bytes {
  const prefix = new Uint8Array(LENGTH_PREFIX_BYTES);
  new DataView(prefix.buffer).setUint32(0, meta.byteLength, false);
  return concatBytes(prefix, meta, file);
}

export function unpackEvidence(payload: Uint8Array): { meta: Bytes; file: Bytes } {
  if (payload.byteLength < LENGTH_PREFIX_BYTES) throw new RecordCryptoError('corrupt');
  const length = new DataView(payload.buffer, payload.byteOffset, payload.byteLength).getUint32(0, false);
  const end = LENGTH_PREFIX_BYTES + length;
  if (end > payload.byteLength) throw new RecordCryptoError('corrupt');
  return { meta: payload.slice(LENGTH_PREFIX_BYTES, end), file: payload.slice(end) };
}
