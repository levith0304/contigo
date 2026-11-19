/**
 * Navegador de historial y su enlace con React. Se crea en `startNavigation`, nunca al importar:
 * crearlo reescribe el historial y debe ocurrir después de `leaveIfReturningFromHistory`.
 */
import { useSyncExternalStore } from 'react';
import { createNavigator, type Navigator, type NavSnapshot } from '../app/navigator';

let instance: Navigator | null = null;

function current(): Navigator {
  if (instance === null) throw new Error('La navegación no se ha iniciado');
  return instance;
}

export function startNavigation(): void {
  if (instance !== null) return;
  instance = createNavigator({ history: window.history, location: window.location });
  window.addEventListener('popstate', (event) => {
    current().handlePopState(event.state);
  });
  window.addEventListener('hashchange', () => {
    current().handleHashChange(window.location.hash);
  });
}

/** Acciones para los componentes. */
export const navigator: Pick<Navigator, 'go' | 'back'> = {
  go: (route, options) => current().go(route, options),
  back: () => current().back(),
};

const subscribe = (listener: () => void): (() => void) => current().subscribe(listener);
const getSnapshot = (): NavSnapshot => current().getSnapshot();

export function useNavigation(): NavSnapshot {
  return useSyncExternalStore(subscribe, getSnapshot);
}
