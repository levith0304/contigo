/** Desbloqueo, DEK y estados de lectura. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CryptoMetaRepository } from '../storage/crypto-meta-repository';
import { StorageError } from '../storage/errors';
import { createHarness, PIN, WRONG, type Harness } from './test-harness';

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => {
  vi.restoreAllMocks();
  h.dispose();
});

const hasCryptoKey = (value: unknown): boolean => {
  if (Object.prototype.toString.call(value) === '[object CryptoKey]') return true;
  return typeof value === 'object' && value !== null && Object.values(value).some(hasCryptoKey);
};

describe('desbloqueo y DEK', () => {
  it('la DEK no es extraíble y no aparece en el estado publicado', async () => {
    await h.setUpLocked();
    await h.controller.unlock(PIN);
    const dek = h.controller.getDek();
    expect(dek?.kid).toBe(1);
    expect(dek?.key.extractable).toBe(false);
    expect(dek?.key.usages.sort()).toEqual(['decrypt', 'encrypt']);
    await expect(crypto.subtle.exportKey('raw', dek?.key as CryptoKey)).rejects.toThrow();
    expect(hasCryptoKey(h.controller.getSnapshot())).toBe(false);
    expect(JSON.stringify(h.controller.getSnapshot())).not.toContain(PIN);
  });

  it('el alta deja la sesión abierta', async () => {
    await h.controller.refresh();
    expect(h.controller.getSnapshot().phase).toBe('no-credential');
    await expect(h.create()).resolves.toEqual({ status: 'created', layers: 2 });
    expect(h.controller.getSnapshot().phase).toBe('unlocked');
    expect(h.controller.getDek()).not.toBeNull();
  });

  it('frase de paso: otra forma Unicode de la misma frase abre', async () => {
    const value = 'canci\u00F3n del r\u00EDo azul';
    await h.controller.createCredential({ secret: { mode: 'passphrase', value }, confirmation: value });
    h.controller.lock();
    await expect(h.controller.unlock('cancio\u0301n del  ri\u0301o azul ')).resolves.toMatchObject({
      status: 'unlocked',
    });
    h.controller.lock();
    await expect(h.controller.unlock('Canci\u00F3n del r\u00EDo azul')).resolves.toEqual({ status: 'incorrect' });
  });

  it.each(['', '123', 'abcd', '1234567'])('formato imposible (%j): no cuenta ni deriva', async (value) => {
    await h.setUpLocked();
    const derive = vi.spyOn(crypto.subtle, 'deriveBits');
    await expect(h.controller.unlock(value)).resolves.toEqual({ status: 'invalid-format' });
    expect(derive).not.toHaveBeenCalled();
    expect((await h.stored()).lockout.fails).toBe(0);
  });

  it('un error no filtra el secreto ni escribe en la consola', async () => {
    await h.setUpLocked();
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m));
    const result = await h.controller.unlock(WRONG);
    expect(JSON.stringify(result)).not.toContain(WRONG);
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
  });
});

describe('estados de lectura', () => {
  it('fallo de lectura: unavailable, nunca sin PIN', async () => {
    const failing: CryptoMetaRepository = {
      ...h.repository,
      read: () => Promise.reject(new StorageError('crypto-meta-invalid')),
    };
    const target = h.make(failing);
    const snapshot = await target.refresh();
    expect(snapshot).toMatchObject({ phase: 'unavailable', unavailableReason: 'read-failed' });
    await expect(target.unlock(PIN)).resolves.toEqual({ status: 'unavailable', reason: 'read-failed' });
    target.dispose();
  });

  it('schema más nuevo: pide actualizar y no toca nada', async () => {
    const failing: CryptoMetaRepository = {
      ...h.repository,
      read: () => Promise.reject(new StorageError('crypto-meta-unsupported')),
    };
    const target = h.make(failing);
    expect((await target.refresh()).unavailableReason).toBe('needs-update');
    target.dispose();
  });

  it('iter sobre el tope: no deriva ni cuenta', async () => {
    await h.setUpLocked();
    const meta = await h.stored();
    await h.db.put('crypto_meta', { ...meta, kdf: { ...meta.kdf, iter: 2 ** 40 } });
    const derive = vi.spyOn(crypto.subtle, 'deriveBits');
    await expect(h.controller.unlock(PIN)).resolves.toEqual({ status: 'unavailable', reason: 'read-failed' });
    expect(derive).not.toHaveBeenCalled();
    expect((await h.stored()).lockout.fails).toBe(0);
  });
});
