/** AC-1.5 y SEC-03: inspección de lo que queda en `crypto_meta`. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createCryptoMetaRepository } from '../storage/crypto-meta-repository';
import { openDataDb, type DataDb } from '../storage/db';
import { resetIndexedDb } from '../storage/test-fixtures';
import { encodeUtf8 } from './bytes';
import { createCredential } from './credential';

let db: DataDb;

beforeEach(async () => {
  resetIndexedDb();
  db = await openDataDb();
});
afterEach(() => {
  db.close();
});

const alta = async (pin: string): Promise<void> => {
  const repository = createCryptoMetaRepository(() => Promise.resolve(db));
  await createCredential(
    { secret: { mode: 'pin', value: pin }, confirmation: pin },
    { repository, calibrate: () => Promise.resolve(600_000) },
  );
};
const toHex = (bytes: Uint8Array): string => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

/** Recorre el registro y devuelve todo lo observable: nombres, textos, números y bytes. */
function collect(value: unknown, path = '$', out: Array<[string, string]> = []): Array<[string, string]> {
  if (value instanceof Uint8Array || Object.prototype.toString.call(value) === '[object ArrayBuffer]') {
    const bytes = value instanceof Uint8Array ? value : new Uint8Array(value as ArrayBuffer);
    out.push([`${path}#${bytes.byteLength}`, toHex(bytes)]);
  } else if (Object.prototype.toString.call(value) === '[object CryptoKey]') {
    out.push([path, 'CryptoKey']);
  } else if (typeof value === 'object' && value !== null) {
    for (const [key, item] of Object.entries(value)) collect(item, `${path}.${key}`, out);
  } else {
    out.push([path, String(value)]);
  }
  return out;
}

it('el registro no contiene el PIN, ni su hash, ni su longitud', async () => {
  const pin = '284751';
  await alta(pin);
  const entries = collect(await db.get('crypto_meta', 'main'));
  const text = entries.map(([path, value]) => `${path}=${value}`).join('\n').toLowerCase();

  const utf16Hex = [...pin].map((d) => `${d.charCodeAt(0).toString(16).padStart(2, '0')}00`).join('');
  expect(text).not.toContain(pin);
  expect(text).not.toContain(toHex(encodeUtf8(pin)));
  expect(text).not.toContain(utf16Hex);
  for (const algorithm of ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512']) {
    const digest = await crypto.subtle.digest(algorithm, encodeUtf8(pin));
    expect(text).not.toContain(toHex(new Uint8Array(digest)));
  }
  expect(text).not.toMatch(/pin_?len|length|digits|hash\b|verifier|verificador/);
});

it('PIN de 4, 5 y 6 dígitos dejan un registro con exactamente la misma forma y tamaños', async () => {
  const shapeFor = async (pin: string): Promise<string[]> => {
    db.close();
    resetIndexedDb();
    db = await openDataDb();
    await alta(pin);
    return collect(await db.get('crypto_meta', 'main')).map(([path]) => path);
  };
  const six = await shapeFor('284751');
  expect(await shapeFor('1397')).toEqual(six);
  expect(await shapeFor('13975')).toEqual(six);
});
