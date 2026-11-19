/** SEC-05: escritura previa, falla cerrado, y SEC-07: sin autoborrado. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createContentRepository } from '../storage/content-repository';
import type { CryptoMetaRepository } from '../storage/crypto-meta-repository';
import { openDataDb } from '../storage/db';
import { makeManifest } from '../storage/test-fixtures';
import { createHarness, MINUTE, PIN, WRONG, type Harness } from './test-harness';

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => {
  vi.restoreAllMocks();
  h.dispose();
});

const hangDerivation = () =>
  vi.spyOn(crypto.subtle, 'deriveBits').mockImplementation(() => new Promise(() => undefined));

describe('escritura previa y falla cerrado', () => {
  it('el intento queda confirmado antes de derivar', async () => {
    await h.setUpLocked();
    const order: string[] = [];
    const logged: CryptoMetaRepository = {
      ...h.repository,
      updateLockout: async (next) => {
        const result = await h.repository.updateLockout(next);
        order.push(`confirmado:${result.fails}`);
        return result;
      },
    };
    const target = h.make(logged);
    const original = crypto.subtle.deriveBits.bind(crypto.subtle);
    vi.spyOn(crypto.subtle, 'deriveBits').mockImplementation((...args) => {
      order.push('deriva');
      return original(...args);
    });
    await target.unlock(WRONG);
    expect(order).toEqual(['confirmado:1', 'deriva']);
    target.dispose();
  });

  it('si updateLockout rechaza, NO deriva y no abre, ni con el PIN correcto', async () => {
    await h.setUpLocked();
    const failing: CryptoMetaRepository = {
      ...h.repository,
      updateLockout: () => Promise.reject(new Error('sin espacio')),
    };
    const target = h.make(failing);
    const derive = vi.spyOn(crypto.subtle, 'deriveBits');
    await expect(target.unlock(PIN)).resolves.toEqual({ status: 'unavailable', reason: 'read-failed' });
    expect(derive).not.toHaveBeenCalled();
    expect(target.getDek()).toBeNull();
    expect(target.getSnapshot().phase).toBe('locked');
    target.dispose();
  });

  it('cerrar a mitad de la derivación no regala el intento', async () => {
    await h.setUpLocked();
    // La derivación nunca termina: equivale a matar la pestaña en ese momento.
    const derive = hangDerivation();
    void h.controller.unlock(PIN);
    await vi.waitFor(() => {
      expect(derive).toHaveBeenCalledTimes(1);
    });
    expect(h.controller.getSnapshot().phase).toBe('checking');
    derive.mockRestore();

    const other = await openDataDb();
    expect((await other.get('crypto_meta', 'main'))?.lockout.fails).toBe(1);
    other.close();
    const reopened = h.make();
    expect((await reopened.refresh()).lockout?.fails).toBe(1);
    reopened.dispose();
  });

  it('cerrar a mitad en el fallo 5 deja la pausa activa', async () => {
    await h.setUpLocked();
    for (let fail = 1; fail <= 4; fail += 1) await h.controller.unlock(WRONG);
    const derive = hangDerivation();
    void h.controller.unlock(PIN);
    await vi.waitFor(() => {
      expect(derive).toHaveBeenCalledTimes(1);
    });
    derive.mockRestore();
    const reopened = h.make();
    const snapshot = await reopened.refresh();
    expect(snapshot.lockout?.fails).toBe(5);
    expect(snapshot.lockout?.paused).toBe(true);
    await expect(reopened.unlock(PIN)).resolves.toMatchObject({ status: 'paused' });
    reopened.dispose();
  });

  it('dos pestañas a la vez cuentan dos intentos', async () => {
    await h.setUpLocked();
    const other = h.make();
    await Promise.all([h.controller.unlock(WRONG), other.unlock(WRONG)]);
    expect((await h.stored()).lockout.fails).toBe(2);
    other.dispose();
  });

  it('un segundo intento en la misma pestaña se rechaza mientras hay otro en curso', async () => {
    await h.setUpLocked();
    const first = h.controller.unlock(WRONG);
    await expect(h.controller.unlock(WRONG)).resolves.toEqual({ status: 'busy' });
    await first;
    expect((await h.stored()).lockout.fails).toBe(1);
  });

  it('fallar el reinicio tras un PIN correcto no impide entrar', async () => {
    await h.setUpLocked();
    let calls = 0;
    const flaky: CryptoMetaRepository = {
      ...h.repository,
      updateLockout: (next) => {
        calls += 1;
        return calls === 1 ? h.repository.updateLockout(next) : Promise.reject(new Error('sin espacio'));
      },
    };
    const target = h.make(flaky);
    await expect(target.unlock(PIN)).resolves.toMatchObject({ status: 'unlocked' });
    expect((await h.stored()).lockout.fails).toBe(1);
    target.dispose();
  });
});

describe('SEC-07: 100 fallos no borran nada', () => {
  it('con cripto real: todo sigue, y el PIN correcto abre', async () => {
    await h.setUpLocked();
    const content = createContentRepository(() => Promise.resolve(h.db));
    await content.savePending({ manifest: makeManifest(3) });
    await content.activatePending({ version: 3 });
    const before = await h.stored();
    const deleteDatabase = vi.spyOn(indexedDB, 'deleteDatabase');
    const storeDelete = vi.spyOn(IDBObjectStore.prototype, 'delete');
    const storeClear = vi.spyOn(IDBObjectStore.prototype, 'clear');

    for (let fail = 1; fail <= 100; fail += 1) {
      await expect(h.controller.unlock(WRONG)).resolves.toEqual({ status: 'incorrect' });
      h.clock.advance(15 * MINUTE);
    }

    expect(deleteDatabase).not.toHaveBeenCalled();
    expect(storeDelete).not.toHaveBeenCalled();
    expect(storeClear).not.toHaveBeenCalled();

    const after = await h.stored();
    expect(after.lockout.fails).toBe(100);
    expect({ ...after, lockout: null, dk: null }).toEqual({ ...before, lockout: null, dk: null });
    expect(after.dk).not.toBeNull();
    expect((await content.readActive())?.version).toBe(3);

    await expect(h.controller.unlock(PIN)).resolves.toMatchObject({ status: 'unlocked' });
    expect((await h.stored()).lockout.fails).toBe(0);
  });
});
