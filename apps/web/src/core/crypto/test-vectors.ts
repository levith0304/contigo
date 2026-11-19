/**
 * Vectores de `encrypted-record-format.md` §13. Solo los importan los `*.test.ts`.
 * Generados con Python `cryptography` y verificados con WebCrypto (apéndices A y B).
 * Nunca usar estos valores en producción.
 */
import type { CryptoMetaV1, WrappedDek } from '../storage/types';
import { kekFromIkm } from './kdf';
import type { Bytes } from './bytes';

export const hex = (text: string): Bytes => {
  const bytes = new Uint8Array(text.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(text.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
};

export const toHex = (value: ArrayBuffer | Uint8Array): string =>
  [...(value instanceof Uint8Array ? value : new Uint8Array(value))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');

export const V = {
  pin: '135790',
  iter: 600000,
  salt: '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f',
  ikm: '3add7a613391e8f203eda80608f1e0b68630a78faf4e07e8b0a826772e6b6fa8',
  kek: '7d73b4e03277bd20727f2a57f7a376a8d8cdfcbb57c02b974ec1d47428ff5a18',
  dek: '202122232425262728292a2b2c2d2e2f303132333435363738393a3b3c3d3e3f',
  iv1: 'a0a1a2a3a4a5a6a7a8a9aaab',
  c1: '3733b38c30d819781631c7f32730bd69df8b287b376ead9651b294279eda8fe2700fb50df8ebdb3f9d080e3155ce8815',
  dk: '404142434445464748494a4b4c4d4e4f505152535455565758595a5b5c5d5e5f',
  iv2: 'b0b1b2b3b4b5b6b7b8b9babb',
  c2: 'a3a1222665ef4d3e93478d53dac5ff478ed09d505224116cd4f6dd52563bdaebb6552806d3832aa9c87afeed7dd0d1e3457ee019eef347cec377732d763dab7b282399b65342e57448b23f22',
};

export const importVectorDk = (): Promise<CryptoKey> =>
  crypto.subtle.importKey('raw', hex(V.dk), 'AES-GCM', false, ['encrypt', 'decrypt']);

export const vectorKek = (): Promise<CryptoKey> => kekFromIkm(hex(V.ikm).buffer, hex(V.salt));

export const layerOne = (): WrappedDek => ({ layers: 1, iv: hex(V.iv1), ct: hex(V.c1).buffer });
export const layerTwo = (): WrappedDek => ({ layers: 2, iv: hex(V.iv2), ct: hex(V.c2).buffer });

export function metaWith(wrapped: WrappedDek, dk: CryptoKey | null, kid = 1): CryptoMetaV1 {
  return {
    id: 'main',
    schema: 1,
    auth: { mode: 'pin' },
    kdf: { alg: 'PBKDF2-HMAC-SHA256', iter: V.iter, salt: hex(V.salt), hkdf_info: 'contigo/v1/kek' },
    deks: [{ kid, state: 'active', wrapped }],
    dk,
    seal: null,
    recovery: null,
    lockout: { fails: 0, locked_until: 0, last_attempt: 0 },
    policy: { autolock_idle_ms: 120_000, autolock_hidden_ms: 15_000, lock_scope: 'data' },
    enc_count: 0,
  };
}
