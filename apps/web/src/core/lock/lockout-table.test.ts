/** AC-1.6: tabla D-02 con reloj simulado y cripto real. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LockoutState } from '../storage/types';
import { START } from './test-clock';
import { createHarness, MINUTE, PIN, SECOND, WRONG, type Harness } from './test-harness';

let h: Harness;

beforeEach(async () => {
  h = await createHarness();
});
afterEach(() => {
  vi.restoreAllMocks();
  h.dispose();
});

describe('tabla de 11.3, fallos 1 a 10', () => {
  it('cada fallo tiene su espera exacta, escrita y mostrada', async () => {
    await h.setUpLocked();
    const table: Array<[number, number, object]> = [
      [1, 0, { kind: 'incorrect' }],
      [2, 0, { kind: 'incorrect' }],
      [3, 0, { kind: 'attempts-left', attempts: 2 }],
      [4, 0, { kind: 'attempts-left', attempts: 1 }],
      [5, 30 * SECOND, { kind: 'wait', remainingMs: 30 * SECOND }],
      [6, 60 * SECOND, { kind: 'wait', remainingMs: 60 * SECOND }],
      [7, 5 * MINUTE, { kind: 'wait', remainingMs: 5 * MINUTE }],
      [8, 15 * MINUTE, { kind: 'wait', remainingMs: 15 * MINUTE }],
      [9, 15 * MINUTE, { kind: 'wait', remainingMs: 15 * MINUTE }],
      [10, 15 * MINUTE, { kind: 'wait', remainingMs: 15 * MINUTE }],
    ];

    for (const [fail, wait, notice] of table) {
      const now = h.clock.now();
      await expect(h.controller.unlock(WRONG)).resolves.toEqual({ status: 'incorrect' });

      expect((await h.stored()).lockout).toEqual({
        fails: fail,
        locked_until: wait === 0 ? 0 : now + wait,
        last_attempt: now,
      });
      const view = h.controller.getSnapshot().lockout;
      expect(view?.fails).toBe(fail);
      expect(view?.remainingMs).toBe(wait);
      expect(view?.notice).toEqual(notice);

      if (wait > 0) {
        // Durante la pausa no se deriva ni se cuenta, ni siquiera con el PIN correcto.
        const derive = vi.spyOn(crypto.subtle, 'deriveBits');
        h.clock.advance(wait - 1);
        await expect(h.controller.unlock(PIN)).resolves.toMatchObject({ status: 'paused', remainingMs: 1 });
        expect(derive).not.toHaveBeenCalled();
        derive.mockRestore();
        expect((await h.stored()).lockout.fails).toBe(fail);
        h.clock.advance(1);
      }
    }
  });

  it('el PIN correcto al terminar la pausa abre y reinicia', async () => {
    await h.setUpLocked();
    for (let fail = 1; fail <= 5; fail += 1) await h.controller.unlock(WRONG);
    h.clock.advance(30 * SECOND);
    await expect(h.controller.unlock(PIN)).resolves.toEqual({ status: 'unlocked', kdfUpgraded: false });
    expect((await h.stored()).lockout).toEqual({ fails: 0, locked_until: 0, last_attempt: h.clock.now() });
  });

  it('recargar conserva la pausa y su cuenta', async () => {
    await h.setUpLocked();
    for (let fail = 1; fail <= 6; fail += 1) {
      await h.controller.unlock(WRONG);
      h.clock.advance(30 * SECOND);
    }
    h.controller.dispose();
    h.controller = h.make();
    const snapshot = await h.controller.refresh();
    expect(snapshot.phase).toBe('locked');
    expect(snapshot.lockout?.fails).toBe(6);
    expect(snapshot.lockout?.remainingMs).toBe(30 * SECOND);
    await expect(h.controller.unlock(PIN)).resolves.toMatchObject({ status: 'paused' });
  });

  it('la cuenta regresiva se actualiza sola y avisa al terminar', async () => {
    await h.setUpLocked();
    for (let fail = 1; fail <= 5; fail += 1) await h.controller.unlock(WRONG);
    for (let second = 1; second <= 30; second += 1) {
      h.clock.advance(SECOND);
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (second === 1) expect(h.controller.getSnapshot().lockout?.remainingMs).toBe(29 * SECOND);
    }
    expect(h.controller.getSnapshot().lockout?.notice).toEqual({ kind: 'retry-ready' });
    expect(h.clock.pendingTimers()).toBe(0);
  });
});

describe('reloj retrocedido a través del controlador', () => {
  it('no libera, y queda persistido para que la espera termine', async () => {
    await h.setUpLocked();
    for (let fail = 1; fail <= 9; fail += 1) {
      await h.controller.unlock(WRONG);
      if (fail < 9) h.clock.advance(h.controller.getSnapshot().lockout?.remainingMs ?? 0);
    }
    h.clock.setWall(START - 3_600_000);
    await expect(h.controller.unlock(PIN)).resolves.toMatchObject({ status: 'paused', remainingMs: 15 * MINUTE });
    expect((await h.stored()).lockout.locked_until).toBe(h.clock.now() + 15 * MINUTE);
    h.clock.advance(15 * MINUTE);
    await expect(h.controller.unlock(PIN)).resolves.toMatchObject({ status: 'unlocked' });
  });

  it('refresh corrige un fin de pausa en el año 2100', async () => {
    await h.setUpLocked();
    const far = 4_102_444_800_000;
    const attack = (): LockoutState => ({ fails: 8, locked_until: far + 15 * MINUTE, last_attempt: far });
    await h.repository.updateLockout(attack);
    const snapshot = await h.controller.refresh();
    expect(snapshot.lockout?.remainingMs).toBe(15 * MINUTE);
    expect((await h.stored()).lockout.locked_until).toBe(h.clock.now() + 15 * MINUTE);
  });
});
