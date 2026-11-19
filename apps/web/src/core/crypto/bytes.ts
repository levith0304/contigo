/** Utilidades de bytes de `core/crypto`. Sin dependencias. */

/** Bytes respaldados por un `ArrayBuffer` real: lo que acepta `crypto.subtle`. */
export type Bytes = Uint8Array<ArrayBuffer>;

/** Fuente de bytes aleatorios. Solo las pruebas de vectores inyectan otra. */
export type RandomSource = (length: number) => Bytes;

export const randomBytes: RandomSource = (length) => crypto.getRandomValues(new Uint8Array(length));

/** Copia a un buffer propio. Los valores leídos de IndexedDB se tipan como `Uint8Array` genérico. */
export function toBytes(value: Uint8Array | ArrayBuffer): Bytes {
  return value instanceof Uint8Array ? new Uint8Array(value) : new Uint8Array(value.slice(0));
}

export function concatBytes(...parts: ReadonlyArray<Uint8Array>): Bytes {
  const output = new Uint8Array(parts.reduce((total, part) => total + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.byteLength;
  }
  return output;
}

export function encodeUtf8(text: string): Bytes {
  return new Uint8Array(new TextEncoder().encode(text));
}

/** Mejor esfuerzo: JavaScript no garantiza borrar copias internas (contrato §3, regla 1). */
export function wipe(value: Uint8Array | ArrayBuffer): void {
  (value instanceof Uint8Array ? value : new Uint8Array(value)).fill(0);
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  let difference = 0;
  for (let index = 0; index < a.byteLength; index += 1) {
    difference |= (a[index] as number) ^ (b[index] as number);
  }
  return difference === 0;
}

export function isArrayBuffer(value: unknown): value is ArrayBuffer {
  return Object.prototype.toString.call(value) === '[object ArrayBuffer]';
}
