/**
 * Navegación con historial controlado (fase-1-pantallas.md §3, AC-1.4).
 *
 * Invariantes:
 * - H-1: navegar dentro de la app NUNCA agrega entradas: `replaceState` sobre una sola entrada
 *   superior (T) y una pila en memoria.
 * - H-2: debajo de T hay una guarda (G) con la URL de la pantalla de salida (`/s/`), que solo
 *   recibe el Atrás. Si se carga como documento, muestra la pantalla de salida.
 * - H-3: la única entrada con URL de la app es T, y Salir la reemplaza. No queda ninguna
 *   pantalla de la app a la cual volver, sin importar cuántas rutas se recorrieron.
 *
 * Sin dependencias de React ni del DOM real: recibe `history` y `location` para probarlo.
 */
import { EXIT_URL } from '../exit/view';
import { hashFor, isRouteId, ROUTES, routeFromHash } from './routes';

export const GUARD_URL = EXIT_URL;
/** Marcas sin significado (§3.2): nunca llevan datos. */
const GUARD_STATE = { n: 0 } as const;
const TOP_STATE = { n: 1 } as const;
export const DOUBLE_BACK_MS = 4_000;

export interface NavHistory {
  readonly state: unknown;
  pushState(data: unknown, unused: string, url?: string | URL | null): void;
  replaceState(data: unknown, unused: string, url?: string | URL | null): void;
}

export interface NavLocation {
  readonly hash: string;
}

export interface NavigatorOptions {
  history: NavHistory;
  location: NavLocation;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface NavSnapshot {
  readonly route: string;
  /** Primer Atrás en Inicio: "Toca atrás otra vez para cerrar." (§3.4). */
  readonly exitArmed: boolean;
}

export interface Navigator {
  getSnapshot(): NavSnapshot;
  subscribe(listener: () => void): () => void;
  /** Ir a otra pantalla. `replace` no apila (redirecciones por estado, §2). */
  go(route: string, options?: { replace?: boolean }): void;
  /** Flecha "Atrás" de la barra. Mismo resultado que el Atrás del sistema (§3.3). */
  back(): void;
  /** Atender `popstate`. Devuelve `true` si lo manejó. */
  handlePopState(state: unknown): boolean;
  /** Atender `hashchange` (URL escrita a mano): se normaliza sin agregar entradas. */
  handleHashChange(hash: string): void;
}

function hasMark(state: unknown, n: number): boolean {
  return typeof state === 'object' && state !== null && (state as { n?: unknown }).n === n;
}

function logicalParent(route: string): string {
  return isRouteId(route) ? (ROUTES[route].parent ?? '/') : '/';
}

export function createNavigator(options: NavigatorOptions): Navigator {
  const { history, location } = options;
  const setTimer = options.setTimer ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  const clearTimer = options.clearTimer ?? ((handle: unknown) => clearTimeout(handle as number));
  const listeners = new Set<() => void>();
  const stack: string[] = [];
  let snapshot: NavSnapshot = { route: routeFromHash(location.hash), exitArmed: false };
  let exitTimer: unknown = null;

  const publish = (next: Partial<NavSnapshot>): void => {
    snapshot = { ...snapshot, ...next };
    for (const listener of listeners) listener();
  };

  const writeTop = (route: string): void => {
    history.replaceState(TOP_STATE, '', hashFor(route));
  };

  const disarm = (): void => {
    if (exitTimer !== null) clearTimer(exitTimer);
    exitTimer = null;
  };

  // Arranque (§3.2). Una recarga estando en T no crea otra guarda.
  if (!hasMark(history.state, TOP_STATE.n)) {
    const start = snapshot.route;
    history.replaceState(GUARD_STATE, '', GUARD_URL);
    history.pushState(TOP_STATE, '', hashFor(start));
  }

  const previous = (): string => stack.pop() ?? logicalParent(snapshot.route);

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    go(route, opts = {}) {
      if (route === snapshot.route) return;
      if (snapshot.exitArmed) {
        disarm();
        history.pushState(TOP_STATE, '', hashFor(route));
      } else {
        if (opts.replace !== true) stack.push(snapshot.route);
        writeTop(route);
      }
      publish({ route, exitArmed: false });
    },
    back() {
      if (snapshot.route === '/') return;
      const route = previous();
      writeTop(route);
      publish({ route });
    },
    handlePopState(state) {
      if (!hasMark(state, GUARD_STATE.n)) return false;
      // Llegamos a G con el Atrás del sistema.
      if (snapshot.route === '/' && stack.length === 0) {
        // §3.4: primer toque en Inicio. Se queda en G; un segundo Atrás sale del todo.
        publish({ exitArmed: true });
        exitTimer = setTimer(() => {
          exitTimer = null;
          history.pushState(TOP_STATE, '', hashFor('/'));
          publish({ exitArmed: false });
        }, DOUBLE_BACK_MS);
        return true;
      }
      const route = snapshot.route === '/' ? '/' : previous();
      history.pushState(TOP_STATE, '', hashFor(route));
      publish({ route, exitArmed: false });
      return true;
    },
    handleHashChange(hash) {
      const route = routeFromHash(hash);
      if (route === snapshot.route) return;
      stack.push(snapshot.route);
      writeTop(route);
      publish({ route });
    },
  };
}
