/**
 * Pantalla de salida (RF-04). Destino único de Salir, del Atrás desde otro sitio y de la
 * restauración desde bfcache. No tiene controles: la única salida es cerrar la app desde el
 * sistema. Descripción pura para poder probarla sin DOM.
 */
import type { Appearance } from '../appearance/appearance';

export const EXIT_URL = '/s/';

export interface ExitView {
  readonly title: string;
  readonly themeColor: string;
  readonly className: string;
  readonly image: string;
  /** Texto visible. `null` en camuflado: ni texto ni botones ("app congelada"). */
  readonly message: string | null;
}

export const EXIT_VIEWS: Readonly<Record<Appearance, ExitView>> = {
  camouflaged: {
    title: 'Calculadora',
    themeColor: '#20262B',
    className: 'exit exit--camouflaged',
    image: '/icons/calc.svg',
    message: null,
  },
  transparent: {
    title: 'Sesión cerrada',
    themeColor: '#1D5C70',
    className: 'exit exit--transparent',
    image: '/icons/contigo.svg',
    message: 'Sesión cerrada por seguridad',
  },
};

export function exitView(mode: Appearance): ExitView {
  return EXIT_VIEWS[mode];
}
