/** API pública de `core/lock`: lo que consume la interfaz, sin dependencia de React. */
export {
  createAccessController,
  type AccessController,
  type AccessControllerOptions,
  type AccessPhase,
  type AccessSnapshot,
  type CreateResult,
  type LockReason,
  type UnavailableReason,
  type UnlockResult,
} from './access-controller';
export { bindAccessToBrowser, type BrowserEventSources } from './browser-binding';
export { systemClock, type LockClock, type TimerHandle } from './clock';
export {
  formatRemaining,
  pauseForFails,
  type LockoutNotice,
  type LockoutView,
} from './policy';
