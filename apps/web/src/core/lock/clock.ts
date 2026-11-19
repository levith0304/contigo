/** Reloj inyectable. Las pruebas de D-02 y del autobloqueo usan uno simulado. */
export type TimerHandle = unknown;

export interface LockClock {
  /** Hora de pared en ms epoch. Se puede manipular desde los ajustes del teléfono. */
  now(): number;
  /** Tiempo monótono en ms. Puede detenerse con el teléfono suspendido. */
  monotonic(): number;
  setTimer(callback: () => void, ms: number): TimerHandle;
  clearTimer(handle: TimerHandle): void;
}

export const systemClock: LockClock = {
  now: () => Date.now(),
  monotonic: () => performance.now(),
  setTimer: (callback, ms) => setTimeout(callback, ms),
  clearTimer: (handle) => {
    clearTimeout(handle as ReturnType<typeof setTimeout>);
  },
};
