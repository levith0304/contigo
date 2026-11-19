/** Ayudas de las pruebas de firma. Solo las importan los `*.test.ts`. */
import { makeManifest } from '../storage/test-fixtures';
import { CONTENT_SIGNATURE_CONTEXT, sha256Hex } from './verify';

export type Buf = Uint8Array<ArrayBuffer>;

export const encode = (text: string): Buf => new Uint8Array(new TextEncoder().encode(text));
export const fromHex = (text: string): Buf =>
  Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

export const generatePair = (): Promise<CryptoKeyPair> =>
  crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);

export async function signDescriptor(descriptorBytes: Buf, key: CryptoKey): Promise<Buf> {
  const context = encode(CONTENT_SIGNATURE_CONTEXT);
  const message = new Uint8Array(context.length + descriptorBytes.length);
  message.set(context);
  message.set(descriptorBytes, context.length);
  return new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, message));
}

export async function makeRelease(key: CryptoKey, version = 2, overrides: Record<string, unknown> = {}) {
  const packageBytes = encode(JSON.stringify(makeManifest(version)));
  const descriptor = {
    v: 1,
    version,
    schemaVersion: 1,
    size: packageBytes.length,
    sha256: await sha256Hex(packageBytes),
    ...overrides,
  };
  const descriptorBytes = encode(JSON.stringify(descriptor));
  return { packageBytes, descriptorBytes, signature: await signDescriptor(descriptorBytes, key) };
}

export const flip = (bytes: Buf, index = 0): Buf => {
  const copy = new Uint8Array(bytes);
  copy[index] = (copy[index] as number) ^ 1;
  return copy;
};
