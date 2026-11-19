/**
 * Política de intentos D-02 (`fase-1-decisiones.md`). Funciones puras: sin reloj, sin E/S.
 *
 *   Fallo #     1-4       5      6      7       8        9 o más
 *   Espera      ninguna   30 s   60 s   5 min   15 min   15 min
 *
 * Sustituye el tope de 1 h de `encrypted-record-format.md` §10.1. Sin autoborrado (SEC-07):
 * aquí no existe ningún camino hacia el borrado de datos.
 */
import type { LockoutState } from '../storage/types';

export const FREE_ATTEMPTS = 5;
export const PAUSE_SCHEDULE_MS: readonly number[] = [30_000, 60_000, 300_000, 900_000];

const DEFAULT_IDLE_MS = 120_000;
const MIN_IDLE_MS = 60_000;
const MAX_IDLE_MS = 600_000;
const DEFAULT_HIDDEN_MS = 15_000;
const MIN_HIDDEN_MS = 1_000;

/** Lo que muestra el aviso de `fase-1-pantallas.md` §11.3. La pantalla no calcula nada. */
export type LockoutNotice =
  | { kind: 'none' }
  | { kind: 'incorrect' }
  | { kind: 'attempts-left'; attempts: number }
  | { kind: 'wait'; remainingMs: number }
  | { kind: 'retry-ready' };

export interface LockoutView {
  fails: number;
  paused: boolean;
  /** 0 si no hay pausa. */
  remainingMs: number;
  /** Duración completa de la pausa que corresponde a `fails`. */
  pauseMs: number;
  notice: LockoutNotice;
}

export type AttemptDecision =
  | { allowed: true; next: LockoutState; pauseMs: number }
  | { allowed: false; next: LockoutState; remainingMs: number };

/** Espera que corresponde a `fails` fallos consecutivos. */
export function pauseForFails(fails: number): number {
  if (fails < FREE_ATTEMPTS) return 0;
  const index = Math.min(fails - FREE_ATTEMPTS, PAUSE_SCHEDULE_MS.length - 1);
  return PAUSE_SCHEDULE_MS[index] as number;
}

/** El repositorio exige enteros no negativos: un reloj absurdo no debe impedir contar. */
function toEpoch(now: number): number {
  return Number.isFinite(now) ? Math.max(0, Math.trunc(now)) : 0;
}

/**
 * Fin efectivo de la pausa. Dos reglas:
 *
 * - **Reloj retrocedido** (`now < last_attempt`): no libera. Se mantiene el `locked_until`.
 * - **Nunca más que la pausa que toca.** Sin este tope, adelantar el reloj al año 2100,
 *   fallar 5 veces y regresarlo dejaría a la usuaria fuera de su expediente durante décadas.
 *   D-02 fija 15 min como máximo, y el modelo de amenazas prohíbe que el agresor provoque
 *   la pérdida de la evidencia (T-12).
 */
function effectiveLockedUntil(state: Readonly<LockoutState>, now: number): number {
  const pause = pauseForFails(state.fails);
  if (pause === 0) return 0;
  const kept = state.locked_until - now;
  if (now < state.last_attempt) return now + (kept > 0 ? Math.min(kept, pause) : pause);
  // Tope anclado al último intento, no a `now`: así la espera termina aunque el valor
  // corregido no se haya podido guardar (si se anclara a `now`, cada lectura daría otra
  // pausa completa y la usuaria quedaría fuera indefinidamente).
  const until = Math.min(state.locked_until, state.last_attempt + pause);
  return until > now ? until : 0;
}

/**
 * Deja el estado coherente con el reloj actual: cuando el reloj retrocedió o la pausa guardada
 * excede la que toca. Devuelve el mismo objeto si no hay nada que cambiar.
 */
export function normalizeLockout(state: Readonly<LockoutState>, rawNow: number): Readonly<LockoutState> {
  const now = toEpoch(rawNow);
  const rolledBack = now < state.last_attempt;
  const until = effectiveLockedUntil(state, now);
  const overLimit = until !== 0 && until < state.locked_until;
  if (!rolledBack && !overLimit) return state;
  return {
    fails: state.fails,
    locked_until: until,
    last_attempt: rolledBack ? now : state.last_attempt,
  };
}

/**
 * Decide el intento dentro de la transacción de `updateLockout`, para que dos pestañas no
 * compartan una misma ventana. `next` se escribe ANTES de derivar (contrato §8.2.2).
 */
export function beginAttempt(state: Readonly<LockoutState>, rawNow: number): AttemptDecision {
  const now = toEpoch(rawNow);
  const current = normalizeLockout(state, now);
  const until = effectiveLockedUntil(current, now);
  if (until > now) return { allowed: false, next: { ...current }, remainingMs: until - now };

  const fails = current.fails + 1;
  const pauseMs = pauseForFails(fails);
  return {
    allowed: true,
    next: { fails, locked_until: pauseMs === 0 ? 0 : now + pauseMs, last_attempt: now },
    pauseMs,
  };
}

/** Desbloqueo correcto: se reinicia el contador (contrato §8.2.4). */
export function lockoutAfterSuccess(rawNow: number): LockoutState {
  return { fails: 0, locked_until: 0, last_attempt: toEpoch(rawNow) };
}

export function describeLockout(state: Readonly<LockoutState>, rawNow: number): LockoutView {
  const now = toEpoch(rawNow);
  const until = effectiveLockedUntil(state, now);
  const remainingMs = Math.max(0, until - now);
  const { fails } = state;
  const base = { fails, paused: remainingMs > 0, remainingMs, pauseMs: pauseForFails(fails) };
  if (remainingMs > 0) return { ...base, notice: { kind: 'wait', remainingMs } };
  if (fails >= FREE_ATTEMPTS) return { ...base, notice: { kind: 'retry-ready' } };
  if (fails >= FREE_ATTEMPTS - 2) {
    return { ...base, notice: { kind: 'attempts-left', attempts: FREE_ATTEMPTS - fails } };
  }
  return { ...base, notice: fails > 0 ? { kind: 'incorrect' } : { kind: 'none' } };
}

/** `m:ss`, redondeado hacia arriba: nunca muestra 0:00 mientras siga la pausa. */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const seconds = total % 60;
  return `${Math.floor(total / 60)}:${seconds < 10 ? '0' : ''}${seconds}`;
}

/**
 * `crypto_meta.policy` está en claro. Un valor alterado no debe apagar el autobloqueo:
 * inactividad entre 1 y 10 min (opciones del contrato §10.2) y segundo plano hasta 15 s.
 */
export function clampAutolockPolicy(policy: {
  autolock_idle_ms?: unknown;
  autolock_hidden_ms?: unknown;
} | null | undefined): { idleMs: number; hiddenMs: number } {
  const idle = policy?.autolock_idle_ms;
  const hidden = policy?.autolock_hidden_ms;
  return {
    idleMs:
      typeof idle === 'number' && idle >= MIN_IDLE_MS && idle <= MAX_IDLE_MS ? idle : DEFAULT_IDLE_MS,
    hiddenMs:
      typeof hidden === 'number' && hidden >= MIN_HIDDEN_MS && hidden <= DEFAULT_HIDDEN_MS
        ? hidden
        : DEFAULT_HIDDEN_MS,
  };
}
