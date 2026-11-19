/** Degradación a una capa (contrato §3, regla 4) y validación al leer. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCryptoMetaRepository, type CryptoMetaRepository } from '../storage/crypto-meta-repository';
import { openDataDb, type DataDb } from '../storage/db';
import { resetIndexedDb } from '../storage/test-fixtures';
import type { CryptoMetaV1 } from '../storage/types';
import { encodeUtf8 } from './bytes';
import { createCredential, isUsableCredential, openCredential } from './credential';

let db: DataDb;
let repository: CryptoMetaRepository;
const calibrate = (): Promise<number> => Promise.resolve(600_000);
const PIN = '284751';
const request = { secret: { mode: 'pin' as const, value: PIN }, confirmation: PIN };

beforeEach(async () => {
  resetIndexedDb();
  db = await openDataDb();
  repository = createCryptoMetaRepository(() => Promise.resolve(db));
});

afterEach(() => {
  vi.restoreAllMocks();
  db.close();
});

async function expectOpensWithOneLayer(): Promise<void> {
  const stored = (await repository.read()) as CryptoMetaV1;
  expect(stored.dk).toBeNull();
  expect(stored.deks[0]?.wrapped.layers).toBe(1);
  expect(stored.deks[0]?.wrapped.ct.byteLength).toBe(48);
  expect(isUsableCredential(stored)).toBe(true);
  await expect(openCredential(stored, encodeUtf8(PIN))).resolves.not.toBeNull();
  await expect(openCredential(stored, encodeUtf8('139758'))).resolves.toBeNull();
}

describe('reintento con layers = 1', () => {
  // Simula el error. NO prueba que un navegador rechace un CryptoKey.
  it('not-cloneable: reintenta una vez con una capa y queda utilizable', async () => {
    const original = IDBObjectStore.prototype.add;
    const add = vi.spyOn(IDBObjectStore.prototype, 'add');
    add.mockImplementation(function (this: IDBObjectStore, ...args) {
      return original.apply(this, args);
    });
    add.mockImplementationOnce(() => {
      throw new DOMException('simulado', 'DataCloneError');
    });

    const result = await createCredential(request, { repository, calibrate });
    expect(result).toMatchObject({ status: 'created', layers: 1 });
    await expectOpensWithOneLayer();
  });

  it('otros errores no degradan: cuota llena no baja a una capa', async () => {
    // Solo falla la PRIMERA escritura: un reintento con una capa tendría éxito, así que si el
    // código degradara ante cualquier error, esta prueba lo vería (mutación "degrada con
    // cualquier error").
    const original = IDBObjectStore.prototype.add;
    const add = vi.spyOn(IDBObjectStore.prototype, 'add');
    add.mockImplementation(function (this: IDBObjectStore, ...args) {
      return original.apply(this, args);
    });
    add.mockImplementationOnce(() => {
      throw new DOMException('simulado', 'QuotaExceededError');
    });
    const result = await createCredential(request, { repository, calibrate });
    expect(result).toEqual({ status: 'failed', reason: 'storage' });
    expect(add).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
    await expect(repository.read()).resolves.toBeUndefined();
  });

  it('si not-cloneable se repite sin dk, se informa', async () => {
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(() => {
      throw new DOMException('simulado', 'DataCloneError');
    });
    const result = await createCredential(request, { repository, calibrate });
    expect(result).toEqual({ status: 'failed', reason: 'storage' });
    vi.restoreAllMocks();
    await expect(repository.read()).resolves.toBeUndefined();
  });

  it('si no se puede generar la DK, una capa desde el inicio', async () => {
    const original = crypto.subtle.generateKey.bind(crypto.subtle);
    let calls = 0;
    vi.spyOn(crypto.subtle, 'generateKey').mockImplementation(((...args: Parameters<typeof original>) => {
      calls += 1;
      // La primera llamada es del sondeo.
      if (calls === 1) return original(...args);
      return Promise.reject(new DOMException('simulado', 'NotSupportedError'));
    }) as typeof original);
    const result = await createCredential(request, { repository, calibrate });
    expect(result).toMatchObject({ status: 'created', layers: 1 });
    vi.restoreAllMocks();
    await expectOpensWithOneLayer();
  });

  it('la DK se guardó pero no sirve al releerla: baja a una capa, no deja el registro inservible', async () => {
    const stranger = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    const realRead = repository.read.bind(repository);
    const flaky: CryptoMetaRepository = {
      ...repository,
      async read() {
        const stored = await realRead();
        return stored !== undefined ? { ...stored, dk: stranger } : stored;
      },
    };
    const result = await createCredential(request, { repository: flaky, calibrate });
    expect(result).toMatchObject({ status: 'created', layers: 1 });
    await expectOpensWithOneLayer();
  });

  it('con dos capas, c1 no queda guardado por separado', async () => {
    await createCredential(request, { repository, calibrate });
    const stored = (await db.get('crypto_meta', 'main')) as CryptoMetaV1;
    expect(Object.keys(stored.deks[0]?.wrapped ?? {}).sort()).toEqual(['ct', 'iv', 'layers']);
    expect(stored.deks[0]?.wrapped.ct.byteLength).toBe(76);
  });
});

describe('isUsableCredential: revisa el registro antes de contar un intento', () => {
  async function valid(): Promise<CryptoMetaV1> {
    await createCredential(request, { repository, calibrate });
    return (await repository.read()) as CryptoMetaV1;
  }

  it('iter por debajo del piso sigue siendo legible (contrato §9)', async () => {
    const meta = await valid();
    meta.kdf.iter = 1000;
    expect(isUsableCredential(meta)).toBe(true);
  });

  const first = (m: CryptoMetaV1) => m.deks[0] as CryptoMetaV1['deks'][0];
  const mutations: Array<[string, (meta: CryptoMetaV1) => void]> = [
    ['iter sobre el tope', (m) => (m.kdf.iter = 10_000_001)],
    ['iter cero', (m) => (m.kdf.iter = 0)],
    ['iter fraccionario', (m) => (m.kdf.iter = 1.5)],
    ['alg desconocido', (m) => ((m.kdf as { alg: string }).alg = 'argon2id')],
    ['info distinta', (m) => ((m.kdf as { hkdf_info: string }).hkdf_info = 'otra')],
    ['sal corta', (m) => (m.kdf.salt = new Uint8Array(16))],
    ['sin kdf', (m) => Reflect.deleteProperty(m, 'kdf')],
    ['sin auth', (m) => Reflect.deleteProperty(m, 'auth')],
    ['sin dk con dos capas', (m) => (m.dk = null)],
    ['dos activas', (m) => m.deks.push({ ...first(m) })],
    ['ninguna activa', (m) => (first(m).state = 'retiring')],
    ['kid inválido', (m) => (first(m).kid = 0)],
    ['ct de otro tamaño', (m) => (first(m).wrapped.ct = new ArrayBuffer(75))],
    ['iv de otro tamaño', (m) => (first(m).wrapped.iv = new Uint8Array(11))],
  ];

  it.each(mutations)('rechaza: %s', async (_name, mutate) => {
    const meta = await valid();
    mutate(meta);
    expect(isUsableCredential(meta)).toBe(false);
  });
});
