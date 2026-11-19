import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCryptoMetaRepository } from './crypto-meta-repository';
import { openDataDb, type DataDb, type DbSource } from './db';
import { makeCryptoMeta, resetIndexedDb } from './test-fixtures';
import type { CryptoMetaWritable, LockoutState } from './types';

let db: DataDb;
let getDb: DbSource;

beforeEach(async () => {
  resetIndexedDb();
  db = await openDataDb();
  getDb = () => Promise.resolve(db);
});

afterEach(() => {
  vi.restoreAllMocks();
  db.close();
});

const failedAttempt = (current: Readonly<LockoutState>): LockoutState => ({
  fails: current.fails + 1,
  locked_until: 0,
  last_attempt: 1_000 + current.fails,
});

describe('read y create', () => {
  it('sin registro devuelve undefined', async () => {
    await expect(createCryptoMetaRepository(getDb).read()).resolves.toBeUndefined();
  });

  it('guarda y recupera el registro con sus bytes', async () => {
    const repository = createCryptoMetaRepository(getDb);
    await repository.create(makeCryptoMeta());

    const stored = await repository.read();
    expect(stored).toEqual(makeCryptoMeta());
    expect(stored?.kdf.salt).toBeInstanceOf(Uint8Array);
    expect(stored?.deks[0]?.wrapped.ct).toBeInstanceOf(ArrayBuffer);
    expect(stored?.seal).toBeNull();
    expect(stored?.recovery).toBeNull();
    expect(stored?.policy.lock_scope).toBe('data');
  });

  it('create no sobrescribe un registro existente', async () => {
    const repository = createCryptoMetaRepository(getDb);
    await repository.create(makeCryptoMeta());
    const other = makeCryptoMeta();
    other.kdf.iter = 700_000;

    await expect(repository.create(other)).rejects.toMatchObject({ code: 'crypto-meta-exists' });
    expect((await repository.read())?.kdf.iter).toBe(600_000);
  });

  it('dos altas simultáneas: solo una gana', async () => {
    const second = await openDataDb();
    const first = createCryptoMetaRepository(getDb);
    const other = createCryptoMetaRepository(() => Promise.resolve(second));

    const results = await Promise.allSettled([first.create(makeCryptoMeta()), other.create(makeCryptoMeta())]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    second.close();
  });

  it('un registro con schema mayor se informa y no se toca', async () => {
    const stored = { ...makeCryptoMeta(), schema: 2 };
    await db.put('crypto_meta', stored as never);

    const repository = createCryptoMetaRepository(getDb);
    await expect(repository.read()).rejects.toMatchObject({ code: 'crypto-meta-unsupported' });
    await expect(repository.updateLockout(failedAttempt)).rejects.toMatchObject({
      code: 'crypto-meta-unsupported',
    });
    expect(await db.get('crypto_meta', 'main')).toEqual(stored);
  });

  it('un registro dañado rechaza: no equivale a "sin PIN"', async () => {
    await db.put('crypto_meta', { id: 'main', schema: 1 } as never);
    await expect(createCryptoMetaRepository(getDb).read()).rejects.toMatchObject({
      code: 'crypto-meta-invalid',
    });
  });
});

describe('invariantes al escribir', () => {
  const cases: Array<[string, (meta: Record<string, unknown>) => void]> = [
    ['seal distinto de null', (meta) => (meta.seal = { v: 1 })],
    ['recovery distinto de null', (meta) => (meta.recovery = {})],
    ['lock_scope all', (meta) => (meta.policy = { autolock_idle_ms: 1, autolock_hidden_ms: 1, lock_scope: 'all' })],
    ['campo extra con longitud del PIN', (meta) => (meta.pinLength = 6)],
    ['campo extra con el PIN', (meta) => (meta.pin = '135790')],
    ['campo extra en auth', (meta) => (meta.auth = { mode: 'pin', length: 6 })],
    // Regresión (mutación "campo extra"): longitud del PIN escondida en objetos anidados.
    ['campo extra en kdf', (meta) => (meta.kdf = { ...(meta.kdf as object), len: 6 })],
    ['kdf.alg distinto', (meta) => (meta.kdf = { ...(meta.kdf as object), alg: 'SHA-1' })],
    ['campo extra en policy', (meta) => (meta.policy = { ...(meta.policy as object), len: 6 })],
    [
      'campo extra en deks[0]',
      (meta) => (meta.deks = (meta.deks as object[]).map((d) => ({ ...d, len: 6 }))),
    ],
    [
      'campo extra en deks[0].wrapped',
      (meta) =>
        (meta.deks = (meta.deks as Array<{ wrapped: object }>).map((d) => ({ ...d, wrapped: { ...d.wrapped, len: 6 } }))),
    ],
    ['campo faltante', (meta) => delete meta.enc_count],
    ['sal de otro tamaño', (meta) => (meta.kdf = { ...(meta.kdf as object), salt: new Uint8Array(8) })],
    ['lockout con campo extra', (meta) => (meta.lockout = { fails: 0, locked_until: 0, last_attempt: 0, x: 1 })],
    ['lockout con fails negativo', (meta) => (meta.lockout = { fails: -1, locked_until: 0, last_attempt: 0 })],
    [
      'dos capas sin dk',
      (meta) =>
        (meta.deks = [
          {
            kid: 1,
            state: 'active',
            wrapped: { layers: 2, iv: new Uint8Array(12), ct: new ArrayBuffer(76) },
          },
        ]),
    ],
    [
      'envoltura de tamaño incorrecto',
      (meta) =>
        (meta.deks = [
          {
            kid: 1,
            state: 'active',
            wrapped: { layers: 1, iv: new Uint8Array(12), ct: new ArrayBuffer(47) },
          },
        ]),
    ],
  ];

  it.each(cases)('rechaza: %s', async (_name, change) => {
    const meta: Record<string, unknown> = { ...makeCryptoMeta() };
    change(meta);

    const repository = createCryptoMetaRepository(getDb);
    await expect(repository.create(meta as unknown as CryptoMetaWritable)).rejects.toMatchObject({
      code: 'crypto-meta-invalid',
    });
    await expect(repository.read()).resolves.toBeUndefined();
  });

  it('rechaza un dk extraíble', async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
    await expect(createCryptoMetaRepository(getDb).create(makeCryptoMeta(key))).rejects.toMatchObject({
      code: 'crypto-meta-invalid',
    });
  });
});

describe('CryptoKey por clonación estructurada', () => {
  it('guarda un dk no extraíble que sigue descifrando tras reabrir la BD', async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = new Uint8Array(12).fill(5);
    const plaintext = new TextEncoder().encode('dato de prueba');
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);

    await createCryptoMetaRepository(getDb).create(makeCryptoMeta(key));
    db.close();
    db = await openDataDb();

    const stored = await createCryptoMetaRepository(getDb).read();
    expect(stored?.dk).not.toBe(key);
    expect(Object.prototype.toString.call(stored?.dk)).toBe('[object CryptoKey]');
    expect(stored?.dk?.extractable).toBe(false);
    expect(stored?.dk?.type).toBe('secret');

    const opened = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, stored?.dk as CryptoKey, ciphertext);
    expect(new Uint8Array(opened)).toEqual(plaintext);
  });

  it('updateLockout conserva un dk utilizable', async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const iv = new Uint8Array(12).fill(6);
    const plaintext = new TextEncoder().encode('otro dato');
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);

    const repository = createCryptoMetaRepository(getDb);
    await repository.create(makeCryptoMeta(key));
    await repository.updateLockout(failedAttempt);

    const stored = await repository.read();
    const opened = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, stored?.dk as CryptoKey, ciphertext);
    expect(new Uint8Array(opened)).toEqual(plaintext);
  });

  // Solo comprueba la traducción del error. NO prueba que un navegador rechace un CryptoKey.
  it('si el navegador no puede clonar el valor, informa not-cloneable y no escribe', async () => {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt']);
    vi.spyOn(IDBObjectStore.prototype, 'add').mockImplementation(() => {
      throw new DOMException('simulado', 'DataCloneError');
    });
    const repository = createCryptoMetaRepository(getDb);

    await expect(repository.create(makeCryptoMeta(key))).rejects.toMatchObject({ code: 'not-cloneable' });
    vi.restoreAllMocks();
    await expect(repository.read()).resolves.toBeUndefined();
  });
});

describe('updateLockout (escritura previa)', () => {
  it('cambia solo lockout', async () => {
    const repository = createCryptoMetaRepository(getDb);
    await repository.create(makeCryptoMeta());

    const result = await repository.updateLockout((current) => ({
      fails: current.fails + 1,
      locked_until: 30_000,
      last_attempt: 5_000,
    }));

    expect(result).toEqual({ fails: 1, locked_until: 30_000, last_attempt: 5_000 });
    expect(await repository.read()).toEqual({ ...makeCryptoMeta(), lockout: result });
  });

  it('ya está confirmado al resolver: otra conexión lo lee y sobrevive a cerrar', async () => {
    const repository = createCryptoMetaRepository(getDb);
    await repository.create(makeCryptoMeta());

    await repository.updateLockout(failedAttempt);

    const other = await openDataDb();
    expect((await other.get('crypto_meta', 'main'))?.lockout.fails).toBe(1);
    other.close();
    db.close();
    db = await openDataDb();
    expect((await repository.read())?.lockout.fails).toBe(1);
  });

  it('se puede ordenar la escritura antes de una tarea lenta', async () => {
    const repository = createCryptoMetaRepository(getDb);
    await repository.create(makeCryptoMeta());
    const order: string[] = [];

    await repository.updateLockout((current) => {
      order.push('calcula');
      return failedAttempt(current);
    });
    order.push('confirmado');
    await crypto.subtle.digest('SHA-256', new Uint8Array(8));
    order.push('derivación');

    expect(order).toEqual(['calcula', 'confirmado', 'derivación']);
  });

  it('dos pestañas a la vez no pierden intentos', async () => {
    await createCryptoMetaRepository(getDb).create(makeCryptoMeta());
    const second = await openDataDb();
    const tabA = createCryptoMetaRepository(getDb);
    const tabB = createCryptoMetaRepository(() => Promise.resolve(second));

    await Promise.all([
      tabA.updateLockout(failedAttempt),
      tabB.updateLockout(failedAttempt),
      tabA.updateLockout(failedAttempt),
      tabB.updateLockout(failedAttempt),
    ]);

    expect((await tabA.read())?.lockout.fails).toBe(4);
    second.close();
  });

  it('sin registro rechaza', async () => {
    await expect(createCryptoMetaRepository(getDb).updateLockout(failedAttempt)).rejects.toMatchObject({
      code: 'crypto-meta-missing',
    });
  });

  it('si la función falla, no escribe nada', async () => {
    const repository = createCryptoMetaRepository(getDb);
    await repository.create(makeCryptoMeta());

    await expect(
      repository.updateLockout(() => {
        throw new Error('fallo de política');
      }),
    ).rejects.toMatchObject({ code: 'write-failed' });
    expect((await repository.read())?.lockout.fails).toBe(0);
  });

  it('si la función devuelve un valor inválido o asíncrono, no escribe nada', async () => {
    const repository = createCryptoMetaRepository(getDb);
    await repository.create(makeCryptoMeta());

    const invalid = { fails: Number.NaN, locked_until: 0, last_attempt: 0 };
    await expect(repository.updateLockout(() => invalid)).rejects.toMatchObject({ code: 'crypto-meta-invalid' });
    const asynchronous = (async () => invalid) as unknown as () => LockoutState;
    await expect(repository.updateLockout(asynchronous)).rejects.toMatchObject({ code: 'crypto-meta-invalid' });
    expect((await repository.read())?.lockout.fails).toBe(0);
  });

  it('si la conexión ya no sirve, rechaza: quien llama no debe derivar', async () => {
    const repository = createCryptoMetaRepository(getDb);
    await repository.create(makeCryptoMeta());
    db.close();

    await expect(repository.updateLockout(failedAttempt)).rejects.toThrow();
  });
});

describe('replace', () => {
  it('reemplaza en una transacción y conserva el lockout vigente', async () => {
    const repository = createCryptoMetaRepository(getDb);
    await repository.create(makeCryptoMeta());
    // Calculado antes de que otra pestaña contara un intento.
    const { lockout: _stale, ...replacement } = makeCryptoMeta();
    replacement.kdf.iter = 900_000;
    await repository.updateLockout(failedAttempt);

    await repository.replace(replacement);

    const stored = await repository.read();
    expect(stored?.kdf.iter).toBe(900_000);
    expect(stored?.lockout.fails).toBe(1);
  });

  it('sin registro rechaza', async () => {
    const { lockout: _unused, ...replacement } = makeCryptoMeta();
    await expect(createCryptoMetaRepository(getDb).replace(replacement)).rejects.toMatchObject({
      code: 'crypto-meta-missing',
    });
  });

  it('aplica las mismas invariantes y no escribe si fallan', async () => {
    const repository = createCryptoMetaRepository(getDb);
    await repository.create(makeCryptoMeta());
    const { lockout: _unused, ...replacement } = makeCryptoMeta();
    const bad = { ...replacement, pinLength: 6 };

    await expect(repository.replace(bad)).rejects.toMatchObject({ code: 'crypto-meta-invalid' });
    expect(await repository.read()).toEqual(makeCryptoMeta());
  });
});
