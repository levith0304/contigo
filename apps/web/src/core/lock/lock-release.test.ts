/** SEC-06 y SEC-27: bloqueo que suelta llaves, cancelación, cobertura y autobloqueo. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHarness, PIN, type Harness } from './test-harness';

let h: Harness;
beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => {
  vi.restoreAllMocks();
  h.dispose();
});

describe('bloqueo (contrato §8.3)', () => {
  it('es síncrono: suelta la DEK y avisa antes de volver', async () => {
    await h.setUpLocked();
    await h.controller.unlock(PIN);
    const onLock = vi.fn();
    h.controller.onLock(onLock);
    h.controller.lock('exit');
    expect(h.controller.getDek()).toBeNull();
    expect(onLock).toHaveBeenCalledWith('exit');
    expect(h.controller.getSnapshot()).toMatchObject({ phase: 'locked', lockReason: 'exit' });
  });

  it('una limpieza que falla no impide las demás', async () => {
    await h.setUpLocked();
    await h.controller.unlock(PIN);
    const second = vi.fn();
    h.controller.onLock(() => {
      throw new Error('vista rota');
    });
    h.controller.onLock(second);
    h.controller.lock();
    expect(second).toHaveBeenCalled();
    expect(h.controller.getDek()).toBeNull();
  });

  it('Salir durante la derivación: la llave que llegue tarde se descarta', async () => {
    await h.setUpLocked();
    const pending = h.controller.unlock(PIN);
    await vi.waitFor(() => {
      expect(h.controller.getSnapshot().phase).toBe('checking');
    });
    h.controller.lock('exit');
    await expect(pending).resolves.toEqual({ status: 'cancelled' });
    expect(h.controller.getDek()).toBeNull();
    expect(h.controller.getSnapshot().phase).toBe('locked');
    expect((await h.stored()).lockout.fails).toBe(0);
  });

  it('Salir durante "Preparando…": no escribe ni abre sesión', async () => {
    await h.controller.refresh();
    const pending = h.create();
    h.controller.lock('exit');
    await expect(pending).resolves.toEqual({ status: 'cancelled' });
    expect(h.controller.getDek()).toBeNull();
    await expect(h.repository.read()).resolves.toBeUndefined();
    expect(h.controller.getSnapshot().phase).toBe('no-credential');
  });
});

describe('autobloqueo integrado', () => {
  beforeEach(async () => {
    await h.setUpLocked();
    await h.controller.unlock(PIN);
  });

  it('2 min de inactividad bloquean y dicen por qué', () => {
    h.clock.advance(120_000);
    expect(h.controller.getDek()).toBeNull();
    expect(h.controller.getSnapshot().lockReason).toBe('idle');
  });

  it('15 s oculta: bloquea ANTES de quitar la cobertura', () => {
    const seen: Array<[string, boolean]> = [];
    h.controller.subscribe(() => {
      const { phase, covered } = h.controller.getSnapshot();
      seen.push([phase, covered]);
    });
    h.controller.notifyHidden();
    expect(h.controller.getSnapshot().covered).toBe(true);
    h.clock.sleep(15_000);
    h.controller.notifyVisible();
    expect(seen.at(-1)).toEqual(['locked', false]);
    expect(seen.filter(([phase, covered]) => phase === 'unlocked' && !covered)).toEqual([]);
    expect(h.controller.getSnapshot().lockReason).toBe('hidden');
  });

  it('menos de 15 s: sigue abierta, sin cobertura', () => {
    h.controller.notifyHidden();
    h.clock.sleep(14_999);
    h.controller.notifyVisible();
    expect(h.controller.getDek()).not.toBeNull();
    expect(h.controller.getSnapshot().covered).toBe(false);
  });
});

describe('regresión: Salir mientras se importa la llave (mutación "llave tardía")', () => {
  it('si Salir llega durante importDek, no se abre sesión', async () => {
    await h.setUpLocked();
    const original = crypto.subtle.importKey.bind(crypto.subtle);
    const spy = vi.spyOn(crypto.subtle, 'importKey').mockImplementation(((...args: Parameters<SubtleCrypto['importKey']>) => {
      if (args[0] === 'raw' && args[2] === 'AES-GCM') h.controller.lock('exit');
      return original(...args);
    }) as SubtleCrypto['importKey']);
    try {
      await expect(h.controller.unlock(PIN)).resolves.toEqual({ status: 'cancelled' });
      expect(spy).toHaveBeenCalled();
      expect(h.controller.getDek()).toBeNull();
      expect(h.controller.getSnapshot().phase).toBe('locked');
    } finally {
      spy.mockRestore();
    }
  });
});
