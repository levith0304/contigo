import { describe, expect, it } from 'vitest';
import {
  calibrateIterations,
  isAllowedNewIterations,
  iterationsFromMeasurement,
  PBKDF2_MAX_ITERATIONS,
  PBKDF2_MIN_ITERATIONS,
} from './kdf';
import { probeCryptoSupport } from './probe';

describe('calibración (contrato §9)', () => {
  it.each([
    ['equipo rápido', 2, PBKDF2_MAX_ITERATIONS],
    ['justo en el tope', 5, PBKDF2_MAX_ITERATIONS],
    ['objetivo de 500 ms', 25, 2_000_000],
    ['redondea a múltiplos de 10 000', 33, 1_520_000],
    ['por debajo del piso', 500, PBKDF2_MIN_ITERATIONS],
    ['muy lento', 5000, PBKDF2_MIN_ITERATIONS],
  ])('%s', (_name, t100k, expected) => {
    expect(iterationsFromMeasurement(t100k)).toBe(expected);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])(
    'medición inválida (%s) usa el piso, no el tope',
    (t100k) => {
      expect(iterationsFromMeasurement(t100k)).toBe(PBKDF2_MIN_ITERATIONS);
    },
  );

  it('usa la mediana de 3 mediciones', async () => {
    const runs = [1000, 25, 1];
    const iterations = await calibrateIterations(() => Promise.resolve(runs.shift() as number));
    expect(iterations).toBe(2_000_000);
    expect(runs).toHaveLength(0);
  });

  it('la medición real da un valor permitido', async () => {
    expect(isAllowedNewIterations(await calibrateIterations())).toBe(true);
  });

  it.each([599_999, 0, -600_000, 600_000.5, Number.NaN, 10_000_001])('rechaza %s', (iterations) => {
    expect(isAllowedNewIterations(iterations)).toBe(false);
  });
});

describe('sondeo de funciones', () => {
  it('sin IndexedDB lo informa', async () => {
    const original = globalThis.indexedDB;
    Reflect.deleteProperty(globalThis, 'indexedDB');
    const result = await probeCryptoSupport();
    if (original !== undefined) globalThis.indexedDB = original;
    expect(result.supported).toBe(false);
    expect(result.missing).toEqual(['indexeddb']);
  });

  it('con WebCrypto e IndexedDB, pasa', async () => {
    const original = globalThis.indexedDB;
    globalThis.indexedDB = {} as IDBFactory;
    const result = await probeCryptoSupport();
    if (original === undefined) Reflect.deleteProperty(globalThis, 'indexedDB');
    else globalThis.indexedDB = original;
    expect(result).toEqual({ supported: true, missing: [] });
  });

  it('un PBKDF2 que no da la respuesta conocida cuenta como ausente', async () => {
    const original = crypto.subtle.deriveBits.bind(crypto.subtle);
    crypto.subtle.deriveBits = () => Promise.resolve(new ArrayBuffer(32));
    const result = await probeCryptoSupport();
    crypto.subtle.deriveBits = original;
    expect(result.missing).toContain('pbkdf2');
  });
});
