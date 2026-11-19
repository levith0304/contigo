/** Reloj simulado. Solo lo importan los archivos `*.test.ts`. */
import type { LockClock, TimerHandle } from './clock';

export interface TestClock extends LockClock {
  /** Avanza pared y monótono, y dispara los temporizadores vencidos. */
  advance(ms: number): void;
  /** Cambia solo la hora de pared, como los ajustes del teléfono. */
  setWall(value: number): void;
  /** Avanza solo la pared: teléfono suspendido, con los temporizadores congelados. */
  sleep(ms: number): void;
  pendingTimers(): number;
}

interface Pending {
  at: number;
  callback: () => void;
}

export const START = 1_800_000_000_000;

export function createTestClock(start = START): TestClock {
  let wall = start;
  let mono = 0;
  const timers = new Set<Pending>();

  return {
    now: () => wall,
    monotonic: () => mono,
    setTimer(callback, ms): TimerHandle {
      const timer = { at: mono + ms, callback };
      timers.add(timer);
      return timer;
    },
    clearTimer(handle) {
      timers.delete(handle as Pending);
    },
    advance(ms) {
      const target = mono + ms;
      for (;;) {
        const next = [...timers]
          .filter((timer) => timer.at <= target)
          .sort((a, b) => a.at - b.at)[0];
        if (next === undefined) break;
        timers.delete(next);
        wall += Math.max(0, next.at - mono);
        mono = Math.max(mono, next.at);
        next.callback();
      }
      wall += target - mono;
      mono = target;
    },
    setWall(value) {
      wall = value;
    },
    sleep(ms) {
      wall += ms;
    },
    pendingTimers: () => timers.size,
  };
}
