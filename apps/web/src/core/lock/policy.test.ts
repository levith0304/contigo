import { describe, expect, it } from 'vitest';
import type { LockoutState } from '../storage/types';
import {
  beginAttempt,
  clampAutolockPolicy,
  describeLockout,
  formatRemaining,
  lockoutAfterSuccess,
  normalizeLockout,
  pauseForFails,
} from './policy';

const T = 1_800_000_000_000;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const zero: LockoutState = { fails: 0, locked_until: 0, last_attempt: 0 };

describe('tabla D-02 (AC-1.6)', () => {
  it.each([
    [1, 0],
    [2, 0],
    [3, 0],
    [4, 0],
    [5, 30 * SECOND],
    [6, 60 * SECOND],
    [7, 5 * MINUTE],
    [8, 15 * MINUTE],
    [9, 15 * MINUTE],
    [10, 15 * MINUTE],
    [100, 15 * MINUTE],
    [1_000_000, 15 * MINUTE],
  ])('fallo %i: espera %i ms', (fails, expected) => {
    expect(pauseForFails(fails)).toBe(expected);
  });

  it('nunca aparece el tope de 1 h', () => {
    for (let fails = 0; fails < 500; fails += 1) expect(pauseForFails(fails)).toBeLessThanOrEqual(15 * MINUTE);
  });
});

describe('beginAttempt', () => {
  it('cuenta antes de derivar y programa la pausa', () => {
    const decision = beginAttempt({ fails: 4, locked_until: 0, last_attempt: T - 1 }, T);
    expect(decision).toEqual({
      allowed: true,
      pauseMs: 30 * SECOND,
      next: { fails: 5, locked_until: T + 30 * SECOND, last_attempt: T },
    });
  });

  it('durante la pausa no permite ni cuenta', () => {
    const state = { fails: 5, locked_until: T + 30 * SECOND, last_attempt: T };
    const decision = beginAttempt(state, T + 10 * SECOND);
    expect(decision).toEqual({ allowed: false, next: state, remainingMs: 20 * SECOND });
  });

  it('justo al vencer la pausa, permite', () => {
    const decision = beginAttempt({ fails: 5, locked_until: T, last_attempt: T - 1 }, T);
    expect(decision.allowed).toBe(true);
    expect(decision.next.fails).toBe(6);
  });

  it('un reloj negativo o inválido no rompe la escritura', () => {
    for (const now of [-5, Number.NaN, Number.NEGATIVE_INFINITY]) {
      const { next } = beginAttempt(zero, now);
      expect(next.last_attempt).toBeGreaterThanOrEqual(0);
      expect(Number.isSafeInteger(next.last_attempt)).toBe(true);
    }
  });

  it('una hora con decimales se trunca a entero', () => {
    expect(beginAttempt(zero, T + 0.5).next.last_attempt).toBe(T);
  });
});

describe('reloj retrocedido (SEC-05)', () => {
  const paused = { fails: 8, locked_until: T + 15 * MINUTE, last_attempt: T };

  it('no libera: la pausa restante se mantiene', () => {
    const now = T - 2 * SECOND;
    const decision = beginAttempt({ ...paused, locked_until: T + 10 * MINUTE }, now);
    expect(decision.allowed).toBe(false);
    if (!decision.allowed) expect(decision.remainingMs).toBe(10 * MINUTE + 2 * SECOND);
  });

  it('retroceder mucho tampoco libera', () => {
    expect(beginAttempt(paused, T - 365 * 24 * 60 * MINUTE).allowed).toBe(false);
  });

  it('pero nunca espera más que la pausa que toca: un reloj regresado no encierra', () => {
    expect(describeLockout(paused, T - 365 * 24 * 60 * MINUTE).remainingMs).toBe(15 * MINUTE);
  });

  it('adelantar al año 2100, fallar y regresar el reloj no deja fuera a la usuaria', () => {
    const year2100 = 4_102_444_800_000;
    const attack = { fails: 8, locked_until: year2100 + 15 * MINUTE, last_attempt: year2100 };
    const view = describeLockout(attack, T);
    expect(view.paused).toBe(true);
    expect(view.remainingMs).toBe(15 * MINUTE);

    const normalized = normalizeLockout(attack, T);
    expect(normalized).toEqual({ fails: 8, locked_until: T + 15 * MINUTE, last_attempt: T });
    expect(beginAttempt(normalized, T + 15 * MINUTE).allowed).toBe(true);
  });

  it('una pausa cuyo fin ya pasó, con el reloj retrocedido, vuelve a exigir la pausa', () => {
    const elapsed = { fails: 5, locked_until: 0, last_attempt: T };
    expect(describeLockout(elapsed, T - MINUTE).remainingMs).toBe(30 * SECOND);
  });

  it('sin pausa pendiente, el intento se permite y corrige last_attempt', () => {
    const decision = beginAttempt({ fails: 2, locked_until: 0, last_attempt: T }, T - MINUTE);
    expect(decision.allowed).toBe(true);
    expect(decision.next).toEqual({ fails: 3, locked_until: 0, last_attempt: T - MINUTE });
  });

  it('normalizar es idempotente y no toca un estado sano', () => {
    const healthy = { fails: 5, locked_until: T + 30 * SECOND, last_attempt: T };
    expect(normalizeLockout(healthy, T + SECOND)).toBe(healthy);
    const once = normalizeLockout(paused, T - MINUTE);
    expect(normalizeLockout(once, T - MINUTE)).toBe(once);
  });
});

describe('describeLockout: lo que pinta la pantalla (fase-1-pantallas §11.3)', () => {
  it.each([
    [0, { kind: 'none' }],
    [1, { kind: 'incorrect' }],
    [2, { kind: 'incorrect' }],
    [3, { kind: 'attempts-left', attempts: 2 }],
    [4, { kind: 'attempts-left', attempts: 1 }],
  ])('%i fallos', (fails, notice) => {
    expect(describeLockout({ fails, locked_until: 0, last_attempt: T }, T).notice).toEqual(notice);
  });

  it('en pausa y al terminarla', () => {
    const state = { fails: 5, locked_until: T + 30 * SECOND, last_attempt: T };
    expect(describeLockout(state, T).notice).toEqual({ kind: 'wait', remainingMs: 30 * SECOND });
    expect(describeLockout(state, T + 30 * SECOND).notice).toEqual({ kind: 'retry-ready' });
  });
});

describe('formatRemaining', () => {
  it.each([
    [30_000, '0:30'],
    [60_000, '1:00'],
    [300_000, '5:00'],
    [900_000, '15:00'],
    [29_001, '0:30'],
    [1, '0:01'],
    [0, '0:00'],
    [-5, '0:00'],
    [65_000, '1:05'],
  ])('%i ms', (ms, text) => {
    expect(formatRemaining(ms)).toBe(text);
  });
});

describe('éxito y política de autobloqueo', () => {
  it('el éxito reinicia', () => {
    expect(lockoutAfterSuccess(T)).toEqual({ fails: 0, locked_until: 0, last_attempt: T });
  });

  it('valores por defecto: 2 min y 15 s', () => {
    expect(clampAutolockPolicy(null)).toEqual({ idleMs: 120_000, hiddenMs: 15_000 });
  });

  it('un valor alterado no apaga el autobloqueo', () => {
    const expected = { idleMs: 120_000, hiddenMs: 15_000 };
    expect(clampAutolockPolicy({ autolock_idle_ms: 1e12, autolock_hidden_ms: 1e12 })).toEqual(expected);
    expect(clampAutolockPolicy({ autolock_idle_ms: 'x', autolock_hidden_ms: -1 })).toEqual(expected);
  });

  it('respeta las opciones del contrato', () => {
    expect(clampAutolockPolicy({ autolock_idle_ms: 300_000, autolock_hidden_ms: 15_000 }).idleMs).toBe(300_000);
  });
});

describe('regresión: tope de pausa con el reloj normal (mutación "sin tope de pausa")', () => {
  // Reloj que avanza bien, pero la base guarda un fin de pausa absurdo (reloj adelantado
  // al fallar, o datos manipulados). Nunca debe esperarse más que la pausa que toca (D-02).
  const farFuture: LockoutState = { fails: 5, locked_until: T + 365 * 24 * 60 * MINUTE, last_attempt: T };

  it('describeLockout limita la espera a 30 s', () => {
    expect(describeLockout(farFuture, T).remainingMs).toBe(30 * SECOND);
  });

  it('beginAttempt deja intentar al vencer los 30 s', () => {
    expect(beginAttempt(farFuture, T + 30 * SECOND).allowed).toBe(true);
  });

  it('normalizeLockout reescribe el fin de pausa al tope', () => {
    expect(normalizeLockout(farFuture, T).locked_until).toBe(T + 30 * SECOND);
  });
});
