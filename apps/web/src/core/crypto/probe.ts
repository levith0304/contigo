/**
 * Sondeo de funciones (contrato §2). Si falla, no se ofrece el alta (aviso E-07) y la
 * ayuda pública sigue igual. No toca IndexedDB y no deja rastro.
 *
 * ECDH no se sondea: solo lo necesita el borrador sellado, que no existe en la Fase 1.
 */
import { encodeUtf8, randomBytes, sameBytes } from './bytes';

export type CryptoCapability = 'random' | 'subtle' | 'aes-gcm' | 'pbkdf2' | 'hkdf' | 'indexeddb';

export interface CryptoSupport {
  supported: boolean;
  missing: CryptoCapability[];
}

/** PBKDF2-HMAC-SHA256("sondeo", "contigo/sondeo", 1000), calculado con `node:crypto`. */
const PBKDF2_KNOWN_ANSWER = '6bb76ec1ec6e982ffa07df28b106fca8025313b030c1223e4d73bb8feac12e67';

function hex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function capable(check: () => Promise<boolean>): Promise<boolean> {
  try {
    return await check();
  } catch {
    return false;
  }
}

async function checkAesGcm(): Promise<boolean> {
  const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const iv = randomBytes(12);
  const additionalData = encodeUtf8('sondeo');
  const plaintext = randomBytes(32);
  const params: AesGcmParams = { name: 'AES-GCM', iv, additionalData, tagLength: 128 };
  const ciphertext = await crypto.subtle.encrypt(params, key, plaintext);
  if (ciphertext.byteLength !== 48) return false;
  return sameBytes(new Uint8Array(await crypto.subtle.decrypt(params, key, ciphertext)), plaintext);
}

async function checkPbkdf2(): Promise<boolean> {
  const material = await crypto.subtle.importKey('raw', encodeUtf8('sondeo'), 'PBKDF2', false, ['deriveBits']);
  const output = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encodeUtf8('contigo/sondeo'), iterations: 1000 },
    material,
    256,
  );
  return hex(output) === PBKDF2_KNOWN_ANSWER;
}

async function checkHkdf(): Promise<boolean> {
  const material = await crypto.subtle.importKey('raw', randomBytes(32), 'HKDF', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: randomBytes(32), info: encodeUtf8('sondeo') },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt'],
  );
  return key.extractable === false;
}

export async function probeCryptoSupport(): Promise<CryptoSupport> {
  const missing: CryptoCapability[] = [];
  const hasRandom = typeof globalThis.crypto?.getRandomValues === 'function';
  const hasSubtle = typeof globalThis.crypto?.subtle?.importKey === 'function';
  if (!hasRandom) missing.push('random');
  if (!hasSubtle) missing.push('subtle');
  if (hasRandom && hasSubtle) {
    if (!(await capable(checkAesGcm))) missing.push('aes-gcm');
    if (!(await capable(checkPbkdf2))) missing.push('pbkdf2');
    if (!(await capable(checkHkdf))) missing.push('hkdf');
  }
  if (typeof globalThis.indexedDB === 'undefined') missing.push('indexeddb');
  return { supported: missing.length === 0, missing };
}
