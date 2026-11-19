import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCryptoMetaRepository, type CryptoMetaRepository } from '../storage/crypto-meta-repository';
import { openDataDb, type DataDb } from '../storage/db';
import { StorageError } from '../storage/errors';
import { resetIndexedDb } from '../storage/test-fixtures';
import type { CryptoMetaV1 } from '../storage/types';
import { encodeUtf8, randomBytes, type Bytes, type RandomSource } from './bytes';
import { createCredential, isUsableCredential, openCredential } from './credential';

let db: DataDb;
let repository: CryptoMetaRepository;
const calibrate = (): Promise<number> => Promise.resolve(600_000);
const PIN = '284751';
const request = (value = PIN, confirmation = value) => ({
  secret: { mode: 'pin' as const, value },
  confirmation,
});

beforeEach(async () => {
  resetIndexedDb();
  db = await openDataDb();
  repository = createCryptoMetaRepository(() => Promise.resolve(db));
});

afterEach(() => {
  vi.restoreAllMocks();
  db.close();
});

describe('alta (contrato §8.1)', () => {
  it('escribe el registro del contrato con dos capas', async () => {
    const result = await createCredential(request(), { repository, calibrate });
    expect(result).toMatchObject({ status: 'created', layers: 2 });

    const stored = (await repository.read()) as CryptoMetaV1;
    expect(stored.auth).toEqual({ mode: 'pin' });
    expect(stored.kdf.alg).toBe('PBKDF2-HMAC-SHA256');
    expect(stored.kdf.hkdf_info).toBe('contigo/v1/kek');
    expect(stored.kdf.iter).toBe(600_000);
    expect(stored.kdf.salt.byteLength).toBe(32);
    expect(stored.seal).toBeNull();
    expect(stored.recovery).toBeNull();
    expect(stored.policy).toEqual({ autolock_idle_ms: 120_000, autolock_hidden_ms: 15_000, lock_scope: 'data' });
    expect(stored.lockout).toEqual({ fails: 0, locked_until: 0, last_attempt: 0 });
    expect(stored.deks[0]).toMatchObject({ kid: 1, state: 'active' });
    expect(stored.deks[0]?.wrapped.layers).toBe(2);
    expect(stored.deks[0]?.wrapped.ct.byteLength).toBe(76);
    expect(stored.dk?.extractable).toBe(false);
    expect(isUsableCredential(stored)).toBe(true);
  });

  it('la DEK queda no extraíble y coincide con la envuelta', async () => {
    const result = await createCredential(request(), { repository, calibrate });
    if (result.status !== 'created') throw new Error('alta fallida');
    expect(result.dek.key.extractable).toBe(false);
    expect(result.dek.key.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 });
    await expect(crypto.subtle.exportKey('raw', result.dek.key)).rejects.toThrow();

    const iv = randomBytes(12);
    const stored = (await repository.read()) as CryptoMetaV1;
    const raw = (await openCredential(stored, encodeUtf8(PIN))) as Bytes;
    const other = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, result.dek.key, encodeUtf8('x'));
    await expect(crypto.subtle.decrypt({ name: 'AES-GCM', iv }, other, ct)).resolves.toBeDefined();
  });

  it('borra los bytes crudos de la DEK', async () => {
    const generated: Bytes[] = [];
    const random: RandomSource = (length) => {
      const bytes = randomBytes(length);
      generated.push(bytes);
      return bytes;
    };
    await createCredential(request(), { repository, calibrate, random });
    expect(generated[0]?.byteLength).toBe(32);
    expect(generated[0]?.every((byte) => byte === 0)).toBe(true);
  });

  it('funciona con frase de paso, guardando solo el modo', async () => {
    const value = 'canción del río azul';
    const result = await createCredential(
      { secret: { mode: 'passphrase', value }, confirmation: value },
      { repository, calibrate },
    );
    expect(result.status).toBe('created');
    expect((await repository.read())?.auth).toEqual({ mode: 'passphrase' });
  });
});

describe('SEC-04: iter < 600000 rechazado en el alta', () => {
  it.each([599_999, 1, 0, Number.NaN, 600_000.5, 10_000_001])('%s no escribe nada', async (iterations) => {
    const result = await createCredential(request(), {
      repository,
      calibrate: () => Promise.resolve(iterations),
    });
    expect(result).toEqual({ status: 'failed', reason: 'kdf-floor' });
    await expect(repository.read()).resolves.toBeUndefined();
  });
});

describe('verificación antes de escribir (contrato §8.1.5)', () => {
  it('si la envoltura no abre, aborta sin escribir', async () => {
    const original = crypto.subtle.decrypt.bind(crypto.subtle);
    const calls = { count: 0 };
    vi.spyOn(crypto.subtle, 'decrypt').mockImplementation(async (algorithm, key, data) => {
      calls.count += 1;
      // La primera llamada es del sondeo; las siguientes son de la verificación.
      if (calls.count === 1) return original(algorithm, key, data);
      throw new DOMException('simulado', 'OperationError');
    });
    const result = await createCredential(request(), { repository, calibrate });
    expect(result).toEqual({ status: 'failed', reason: 'verification' });
    await expect(repository.read()).resolves.toBeUndefined();
  });

  it('si la cancelan antes de escribir, no escribe', async () => {
    const controller = new AbortController();
    controller.abort();
    const result = await createCredential(request(), { repository, calibrate, signal: controller.signal });
    expect(result).toEqual({ status: 'cancelled' });
    await expect(repository.read()).resolves.toBeUndefined();
  });
});

describe('rechazos y fallos del alta', () => {
  it.each([
    ['PIN débil', request('1234'), 'weak'],
    ['PIN corto', request('139'), 'too-short'],
    ['confirmación distinta', request(PIN, '284752'), 'mismatch'],
  ])('%s: no escribe', async (_name, input, reason) => {
    const result = await createCredential(input, { repository, calibrate });
    expect(result).toEqual({ status: 'rejected', reason });
    await expect(repository.read()).resolves.toBeUndefined();
  });

  it('ya existe: no sobrescribe', async () => {
    await createCredential(request(), { repository, calibrate });
    const before = await repository.read();
    const result = await createCredential(request('139758'), { repository, calibrate });
    expect(result).toEqual({ status: 'exists' });
    expect((await repository.read())?.kdf.salt).toEqual(before?.kdf.salt);
  });

  it('un fallo de lectura no equivale a "sin PIN"', async () => {
    const failing: CryptoMetaRepository = {
      ...repository,
      read: () => Promise.reject(new StorageError('crypto-meta-invalid')),
      create: vi.fn(),
    };
    const result = await createCredential(request(), { repository: failing, calibrate });
    expect(result).toEqual({ status: 'failed', reason: 'storage' });
    expect(failing.create).not.toHaveBeenCalled();
  });
});
