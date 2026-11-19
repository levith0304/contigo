/**
 * Autobloqueo: inactividad y segundo plano (contrato §10.2).
 *
 * Los temporizadores se congelan en segundo plano, así que también se compara el tiempo al
 * volver. Vence si la hora de pared O el tiempo monótono alcanzan el límite: la primera
 * cuenta el teléfono suspendido y la segunda no se engaña cambiando la hora. Una hora de
 * pared que retrocede también vence: falla hacia bloquear.
 *
 * Ventana para el selector de archivos y la cámara (RF-06, §10.2): `allowBackground(ms)` permite
 * hasta 120 s en segundo plano sin bloquear. Es una bandera con caducidad: vale para el PRÓXIMO
 * paso a segundo plano que empiece antes de que caduque, y se consume al volver.
 */
import type { LockClock, TimerHandle } from './clock';

/** Tope de la ventana de segundo plano (contrato §10.2). */
export const MAX_BACKGROUND_GRACE_MS = 120_000;

export type AutoLockReason = 'idle' | 'hidden';

export interface AutoLockOptions {
  clock: LockClock;
  idleMs: number;
  hiddenMs: number;
  onExpire: (reason: AutoLockReason) => void;
}

export interface AutoLock {
  start(hidden: boolean): void;
  stop(): void;
  activity(): void;
  hidden(): void;
  /** Devuelve `true` si venció. `onExpire` ya corrió, de forma síncrona. */
  visible(): boolean;
  /** Permite un segundo plano de hasta `ms` (tope 120 s) si empieza antes de que caduque. */
  allowBackground(ms: number): void;
}

interface Mark {
  wall: number;
  mono: number;
}

export function createAutoLock({ clock, idleMs, hiddenMs, onExpire }: AutoLockOptions): AutoLock {
  let running = false;
  let lastActivity: Mark = { wall: 0, mono: 0 };
  let hiddenAt: Mark | null = null;
  /** Límite del segundo plano en curso: `hiddenMs`, o la ventana si había una vigente. */
  let hiddenLimit = hiddenMs;
  let grace: { at: Mark; ms: number } | null = null;
  let timer: TimerHandle | undefined;

  const mark = (): Mark => ({ wall: clock.now(), mono: clock.monotonic() });

  function reached(since: Mark, limit: number): boolean {
    const wall = clock.now() - since.wall;
    return wall < 0 || wall >= limit || clock.monotonic() - since.mono >= limit;
  }

  function disarm(): void {
    if (timer !== undefined) clock.clearTimer(timer);
    timer = undefined;
  }

  function expire(reason: AutoLockReason): void {
    running = false;
    hiddenAt = null;
    disarm();
    onExpire(reason);
  }

  function armIdle(): void {
    disarm();
    const remaining = Math.max(0, idleMs - (clock.monotonic() - lastActivity.mono));
    timer = clock.setTimer(() => {
      timer = undefined;
      if (!running || hiddenAt !== null) return;
      if (reached(lastActivity, idleMs)) expire('idle');
      else armIdle();
    }, remaining);
  }

  function enterHidden(): void {
    hiddenAt = mark();
    hiddenLimit = grace !== null && !reached(grace.at, grace.ms) ? Math.max(hiddenMs, grace.ms) : hiddenMs;
    grace = null;
    disarm();
    timer = clock.setTimer(() => {
      timer = undefined;
      if (running && hiddenAt !== null) expire('hidden');
    }, hiddenLimit);
  }

  return {
    start(hidden) {
      running = true;
      lastActivity = mark();
      hiddenAt = null;
      if (hidden) enterHidden();
      else armIdle();
    },

    stop() {
      running = false;
      hiddenAt = null;
      grace = null;
      disarm();
    },

    allowBackground(ms) {
      if (!running || hiddenAt !== null) return;
      grace = { at: mark(), ms: Math.min(Math.max(0, ms), MAX_BACKGROUND_GRACE_MS) };
    },

    activity() {
      if (!running || hiddenAt !== null) return;
      if (reached(lastActivity, idleMs)) {
        expire('idle');
        return;
      }
      lastActivity = mark();
    },

    hidden() {
      if (running && hiddenAt === null) enterHidden();
    },

    visible() {
      if (!running || hiddenAt === null) return false;
      if (reached(hiddenAt, hiddenLimit)) {
        expire('hidden');
        return true;
      }
      hiddenAt = null;
      lastActivity = mark();
      armIdle();
      return false;
    },
  };
}
