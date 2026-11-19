/**
 * Estado de acceso al expediente (RF-16, SEC-05, SEC-06, SEC-07, SEC-27). Sin React.
 *
 * `getSnapshot` y `subscribe` encajan con `useSyncExternalStore`. La interfaz pinta el
 * estado; no calcula la política ni guarda llaves.
 *
 * Invariantes:
 * - La DEK solo vive en una variable de este cierre. Nunca aparece en el estado publicado.
 * - Sin intento confirmado no hay derivación. Si `updateLockout` rechaza, se falla cerrado.
 * - `lock()` es síncrono, para Salir (≤100 ms). Una derivación en curso queda invalidada:
 *   si termina después, su llave se descarta.
 * - Ningún camino borra datos: el repositorio ni siquiera tiene esa operación.
 */
import { wipe, type RandomSource } from '../crypto/bytes';
import {
  createCredential as createStoredCredential,
  isUsableCredential,
  needsKdfUpgrade,
  openCredential,
  upgradeKdf,
  type ActiveDek,
  type CreateCredentialResult,
} from '../crypto/credential';
import { encodeSecret, type SecretInput, type SecretMode } from '../crypto/secret';
import { importDek } from '../crypto/wrap';
import type { CryptoMetaRepository } from '../storage/crypto-meta-repository';
import { StorageError } from '../storage/errors';
import type { CryptoMetaV1, LockoutState } from '../storage/types';
import { createAutoLock, type AutoLock, type AutoLockReason } from './auto-lock';
import { systemClock, type LockClock, type TimerHandle } from './clock';
import {
  beginAttempt,
  clampAutolockPolicy,
  describeLockout,
  lockoutAfterSuccess,
  normalizeLockout,
  type AttemptDecision,
  type LockoutView,
} from './policy';

export type AccessPhase =
  | 'loading'
  /** Sin `crypto_meta`: el alta está disponible. */
  | 'no-credential'
  | 'locked'
  /** Derivando la llave ("Revisando…"). */
  | 'checking'
  /** Alta en curso ("Preparando…"). */
  | 'creating'
  | 'unlocked'
  /** No se pudo leer `crypto_meta` (avisos E-09 y E-10). Nunca equivale a "sin PIN". */
  | 'unavailable';

export type LockReason = 'manual' | 'exit' | 'idle' | 'hidden' | 'pagehide';
export type UnavailableReason = 'read-failed' | 'needs-update';

export interface AccessSnapshot {
  readonly phase: AccessPhase;
  readonly mode: SecretMode | null;
  /** Solo en `locked` y `checking`. */
  readonly lockout: LockoutView | null;
  /** Cubrir el contenido: la página está oculta (SEC-27). También aplica a rutas públicas. */
  readonly covered: boolean;
  /** Por qué se bloqueó la última sesión. `idle` y `hidden` muestran "Volvimos a pedir tu PIN…". */
  readonly lockReason: LockReason | null;
  readonly unavailableReason: UnavailableReason | null;
}

export type UnlockResult =
  | { status: 'unlocked'; kdfUpgraded: boolean }
  /** Vacío o con formato imposible. No cuenta como intento. */
  | { status: 'invalid-format' }
  | { status: 'incorrect' }
  | { status: 'paused'; remainingMs: number }
  | { status: 'no-credential' }
  /** No se pudo leer o contar el intento. No se derivó nada. */
  | { status: 'unavailable'; reason: UnavailableReason }
  /** Se bloqueó (Salir, por ejemplo) mientras se derivaba. Sin sesión. */
  | { status: 'cancelled' }
  /** Ya hay un intento en curso. */
  | { status: 'busy' };

export type CreateResult =
  | { status: 'created'; layers: 1 | 2 }
  | Exclude<CreateCredentialResult, { status: 'created' }>
  | { status: 'busy' };

export interface AccessController {
  getSnapshot(): AccessSnapshot;
  subscribe(listener: () => void): () => void;
  /** Lee `crypto_meta` y publica el estado. Llamar al arrancar y al entrar a `/#/p2`. */
  refresh(): Promise<AccessSnapshot>;
  createCredential(request: { secret: SecretInput; confirmation: string }): Promise<CreateResult>;
  unlock(value: string): Promise<UnlockResult>;
  /** Síncrono. Suelta llaves y avisa a `onLock` antes de volver. */
  lock(reason?: LockReason): void;
  /** La DEK de la sesión, o `null` si está bloqueado. No se debe guardar en otro lado. */
  getDek(): ActiveDek | null;
  /** Limpieza de la interfaz al bloquear: vistas, listas, `URL.revokeObjectURL` (contrato §8.3). */
  onLock(listener: (reason: LockReason) => void): () => void;
  notifyActivity(): void;
  notifyHidden(): void;
  notifyVisible(): void;
  /** Antes de abrir el selector de archivos o la cámara (RF-06): hasta 120 s sin bloquear. */
  allowBackground(ms: number): void;
  dispose(): void;
}

export interface AccessControllerOptions {
  repository: CryptoMetaRepository;
  clock?: LockClock;
  /** Solo pruebas: evita calibrar en cada alta. */
  calibrate?: () => Promise<number>;
  random?: RandomSource;
}

const TICK_MS = 1_000;

function reasonFromError(error: unknown): UnavailableReason {
  return error instanceof StorageError &&
    (error.code === 'crypto-meta-unsupported' || error.code === 'version-too-new')
    ? 'needs-update'
    : 'read-failed';
}

export function createAccessController(options: AccessControllerOptions): AccessController {
  const { repository, clock = systemClock, calibrate, random } = options;
  const kdfDeps = {
    repository,
    ...(calibrate === undefined ? {} : { calibrate }),
    ...(random === undefined ? {} : { random }),
  };
  const listeners = new Set<() => void>();
  const lockListeners = new Set<(reason: LockReason) => void>();

  let snapshot: AccessSnapshot = Object.freeze({
    phase: 'loading',
    mode: null,
    lockout: null,
    covered: false,
    lockReason: null,
    unavailableReason: null,
  });
  let dek: ActiveDek | null = null;
  let lockout: LockoutState | null = null;
  let autoLock: AutoLock | null = null;
  let tickTimer: TimerHandle | undefined;
  let creation: AbortController | null = null;
  let busy = false;
  let hidden = false;
  /** Cada bloqueo la incrementa: lo que empezó antes ya no puede abrir una sesión. */
  let epoch = 0;

  function publish(changes: Partial<AccessSnapshot>): void {
    snapshot = Object.freeze({ ...snapshot, ...changes });
    for (const listener of [...listeners]) listener();
  }

  function clearTick(): void {
    if (tickTimer !== undefined) clock.clearTimer(tickTimer);
    tickTimer = undefined;
  }

  function currentView(): LockoutView | null {
    return lockout === null ? null : describeLockout(lockout, clock.now());
  }

  /** Persiste un reloj retrocedido. Si falla, el intento también fallará: sigue cerrado. */
  async function persistNormalized(): Promise<void> {
    if (lockout === null || normalizeLockout(lockout, clock.now()) === lockout) return;
    try {
      lockout = await repository.updateLockout((current) => ({ ...normalizeLockout(current, clock.now()) }));
    } catch {
      // `describeLockout` sigue aplicando el tope sobre el valor local.
    }
  }

  function scheduleTick(): void {
    clearTick();
    const view = currentView();
    if (snapshot.phase !== 'locked' || view === null || !view.paused) return;
    tickTimer = clock.setTimer(() => {
      tickTimer = undefined;
      void persistNormalized().then(() => {
        if (snapshot.phase === 'locked') {
          publish({ lockout: currentView() });
          scheduleTick();
        }
      });
    }, Math.min(TICK_MS, view.remainingMs));
  }

  function showLocked(): void {
    publish({ phase: 'locked', lockout: currentView(), unavailableReason: null });
    scheduleTick();
  }

  function lock(reason: LockReason = 'manual'): void {
    const wasUnlocked = dek !== null;
    epoch += 1;
    creation?.abort();
    dek = null;
    autoLock?.stop();
    autoLock = null;
    for (const listener of [...lockListeners]) {
      try {
        listener(reason);
      } catch {
        // La limpieza de una vista no debe impedir la de las demás.
      }
    }
    if (wasUnlocked) {
      lockout = lockoutAfterSuccess(clock.now());
      publish({ lockReason: reason });
      showLocked();
    } else if (snapshot.phase === 'checking') {
      showLocked();
    }
  }

  function startSession(session: ActiveDek, policy: CryptoMetaV1['policy'] | null): void {
    const { idleMs, hiddenMs } = clampAutolockPolicy(policy);
    clearTick();
    dek = session;
    autoLock = createAutoLock({
      clock,
      idleMs,
      hiddenMs,
      onExpire: (reason: AutoLockReason) => {
        lock(reason);
      },
    });
    autoLock.start(hidden);
    publish({ phase: 'unlocked', lockout: null, lockReason: null, unavailableReason: null });
  }

  /** Lee y valida. Publica el estado de los casos en los que no se puede seguir. */
  async function readUsable(): Promise<
    CryptoMetaV1 | Extract<UnlockResult, { status: 'unavailable' | 'no-credential' }>
  > {
    let meta: CryptoMetaV1 | undefined;
    try {
      meta = await repository.read();
    } catch (error) {
      const reason = reasonFromError(error);
      publish({ phase: 'unavailable', unavailableReason: reason, lockout: null });
      return { status: 'unavailable', reason };
    }
    if (meta === undefined) {
      lockout = null;
      publish({ phase: 'no-credential', mode: null, lockout: null, unavailableReason: null });
      return { status: 'no-credential' };
    }
    if (!isUsableCredential(meta)) {
      publish({ phase: 'unavailable', unavailableReason: 'read-failed', lockout: null });
      return { status: 'unavailable', reason: 'read-failed' };
    }
    return meta;
  }

  async function refresh(): Promise<AccessSnapshot> {
    if (busy || dek !== null) return snapshot;
    const meta = await readUsable();
    if ('status' in meta || busy || dek !== null) return snapshot;
    lockout = meta.lockout;
    await persistNormalized();
    if (busy || dek !== null) return snapshot;
    publish({ mode: meta.auth.mode });
    showLocked();
    return snapshot;
  }

  async function runUnlock(value: string): Promise<UnlockResult> {
    const startedAt = epoch;
    const meta = await readUsable();
    if ('status' in meta) return meta;

    lockout = meta.lockout;
    publish({ mode: meta.auth.mode });
    const secret = encodeSecret({ mode: meta.auth.mode, value });
    if (secret === null) {
      showLocked();
      return { status: 'invalid-format' };
    }

    try {
      // Escritura previa. La decisión se toma dentro de la transacción.
      let decision: AttemptDecision | undefined;
      try {
        lockout = await repository.updateLockout((current) => {
          decision = beginAttempt(current, clock.now());
          return decision.next;
        });
      } catch {
        // FALLA CERRADO: el intento no quedó contado, así que no se deriva.
        showLocked();
        return { status: 'unavailable', reason: 'read-failed' };
      }
      if (decision === undefined) {
        showLocked();
        return { status: 'unavailable', reason: 'read-failed' };
      }
      if (!decision.allowed) {
        showLocked();
        return { status: 'paused', remainingMs: decision.remainingMs };
      }
      if (epoch !== startedAt) return { status: 'cancelled' };

      publish({ phase: 'checking', lockout: currentView() });
      const dekRaw = await openCredential(meta, secret);
      if (dekRaw === null) {
        if (epoch !== startedAt) return { status: 'cancelled' };
        showLocked();
        return { status: 'incorrect' };
      }

      try {
        // El secreto ya quedó probado: reiniciar el contador no da ventaja a nadie.
        lockout = await repository.updateLockout(() => lockoutAfterSuccess(clock.now()));
      } catch {
        // Se desbloquea igual. El intento queda contado y el siguiente éxito lo reinicia.
      }

      if (epoch !== startedAt) {
        wipe(dekRaw);
        return { status: 'cancelled' };
      }

      const kdfUpgraded = needsKdfUpgrade(meta) ? await upgradeKdf(meta, secret, dekRaw, kdfDeps) : false;
      const kid = meta.deks.find((entry) => entry.state === 'active')?.kid as number;
      const key = await importDek(dekRaw);
      if (epoch !== startedAt) return { status: 'cancelled' };
      startSession({ kid, key }, meta.policy);
      return { status: 'unlocked', kdfUpgraded };
    } finally {
      wipe(secret);
    }
  }

  return {
    getSnapshot: () => snapshot,

    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },

    refresh,

    async createCredential(request) {
      if (busy || dek !== null) return { status: 'busy' };
      busy = true;
      const startedAt = epoch;
      const previous = snapshot.phase;
      creation = new AbortController();
      publish({ phase: 'creating', lockout: null, unavailableReason: null });
      try {
        const result = await createStoredCredential(request, { ...kdfDeps, signal: creation.signal });
        if (result.status !== 'created') {
          publish({ phase: previous });
          return result;
        }
        lockout = { fails: 0, locked_until: 0, last_attempt: 0 };
        publish({ mode: request.secret.mode });
        if (epoch !== startedAt) {
          // Salir llegó después de escribir: la credencial existe, pero no se abre sesión.
          showLocked();
          return { status: 'cancelled' };
        }
        startSession(result.dek, null);
        return { status: 'created', layers: result.layers };
      } finally {
        creation = null;
        busy = false;
      }
    },

    async unlock(value) {
      if (busy) return { status: 'busy' };
      if (dek !== null) return { status: 'unlocked', kdfUpgraded: false };
      busy = true;
      clearTick();
      try {
        return await runUnlock(value);
      } finally {
        busy = false;
      }
    },

    lock,

    getDek: () => dek,

    onLock(listener) {
      lockListeners.add(listener);
      return () => {
        lockListeners.delete(listener);
      };
    },

    notifyActivity() {
      autoLock?.activity();
    },

    allowBackground(ms) {
      autoLock?.allowBackground(ms);
    },

    notifyHidden() {
      hidden = true;
      autoLock?.hidden();
      if (!snapshot.covered) publish({ covered: true });
    },

    notifyVisible() {
      hidden = false;
      // Primero bloquear: la cobertura cae después, y así no se pinta contenido vencido.
      autoLock?.visible();
      if (snapshot.covered) publish({ covered: false });
    },

    dispose() {
      lock('manual');
      clearTick();
      listeners.clear();
      lockListeners.clear();
    },
  };
}
