/**
 * Envoltura de la DEK en 1 o 2 capas (contrato §3 y §7).
 *
 *   c1 = AES-GCM(KEK, iv1, DEK, AAD "contigo/v1/kek|<kid>")           48 B
 *   c2 = AES-GCM(DK,  iv2, iv1‖c1, AAD "contigo/v1/dk|<kid>")         76 B
 *
 * Con dos capas, `c1` nunca se guarda por separado.
 */
import type { WrappedDek } from '../storage/types';
import { concatBytes, encodeUtf8, randomBytes, toBytes, wipe, type Bytes, type RandomSource } from './bytes';

export const DEK_BYTES = 32;
export const IV_BYTES = 12;
const TAG_BITS = 128;
const INNER_CT_BYTES = 48;
const OUTER_CT_BYTES = 76;

const kekAad = (kid: number): Bytes => encodeUtf8(`contigo/v1/kek|${kid}`);
const dkAad = (kid: number): Bytes => encodeUtf8(`contigo/v1/dk|${kid}`);

function gcm(iv: Uint8Array, additionalData: Bytes): AesGcmParams {
  return { name: 'AES-GCM', iv: toBytes(iv), additionalData, tagLength: TAG_BITS };
}

/** Capa 1: la DEK dentro de la KEK. */
export async function wrapWithKek(
  kek: CryptoKey,
  dekRaw: Uint8Array,
  kid: number,
  random: RandomSource = randomBytes,
): Promise<WrappedDek> {
  const iv = random(IV_BYTES);
  const ct = await crypto.subtle.encrypt(gcm(iv, kekAad(kid)), kek, toBytes(dekRaw));
  return { layers: 1, iv, ct };
}

/** Capa 2: `iv1‖c1` dentro de la DK. Recibe la capa 1 ya calculada. */
export async function wrapWithDeviceKey(
  dk: CryptoKey,
  inner: WrappedDek,
  kid: number,
  random: RandomSource = randomBytes,
): Promise<WrappedDek> {
  const iv = random(IV_BYTES);
  const plaintext = concatBytes(inner.iv, new Uint8Array(inner.ct));
  const ct = await crypto.subtle.encrypt(gcm(iv, dkAad(kid)), dk, plaintext);
  return { layers: 2, iv, ct };
}

/** Abre la capa de dispositivo. Rechaza si la DK o los bytes no corresponden. */
export async function openDeviceLayer(wrapped: WrappedDek, kid: number, dk: CryptoKey): Promise<WrappedDek> {
  const inner = new Uint8Array(
    await crypto.subtle.decrypt(gcm(wrapped.iv, dkAad(kid)), dk, toBytes(wrapped.ct)),
  );
  if (inner.byteLength !== IV_BYTES + INNER_CT_BYTES) throw new Error('capa interna inválida');
  return { layers: 1, iv: inner.slice(0, IV_BYTES), ct: inner.slice(IV_BYTES).buffer };
}

/**
 * Devuelve los bytes de la DEK. Rechaza ante cualquier fallo: quien llama no distingue
 * la causa, porque el mensaje al usuario es siempre el mismo (contrato §8.2.3).
 */
export async function unwrapDek(
  wrapped: WrappedDek,
  kid: number,
  kek: CryptoKey,
  dk: CryptoKey | null,
): Promise<Bytes> {
  const expected = wrapped.layers === 1 ? INNER_CT_BYTES : OUTER_CT_BYTES;
  if (wrapped.iv.byteLength !== IV_BYTES || wrapped.ct.byteLength !== expected) {
    throw new Error('envoltura inválida');
  }
  let inner = wrapped;
  if (wrapped.layers === 2) {
    if (dk === null) throw new Error('falta la llave del dispositivo');
    inner = await openDeviceLayer(wrapped, kid, dk);
  }
  const dek = new Uint8Array(await crypto.subtle.decrypt(gcm(inner.iv, kekAad(kid)), kek, toBytes(inner.ct)));
  if (dek.byteLength !== DEK_BYTES) {
    wipe(dek);
    throw new Error('DEK inválida');
  }
  return dek;
}

/** Importa la DEK no extraíble y borra los bytes de entrada, también si la importación falla. */
export async function importDek(dekRaw: Bytes): Promise<CryptoKey> {
  try {
    return await crypto.subtle.importKey('raw', dekRaw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  } finally {
    wipe(dekRaw);
  }
}
