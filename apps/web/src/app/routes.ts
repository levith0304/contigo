/**
 * Rutas (fase-1-pantallas.md §2; Academia y verificador de perfiles en la Fase 4). Nombres opacos: ni la ruta ni el <title>
 * revelan el tema (SEC-16). El tipo de guía no aparece en el título.
 */
export type RouteId =
  | '/'
  | '/a1'
  | '/a2'
  | '/a2/1'
  | '/a2/2'
  | '/a2/3'
  | '/a2/4'
  | '/a4'
  | '/a5'
  | '/a6'
  | '/a6/1'
  | '/a6/2'
  | '/a6/3'
  | '/a6/4'
  | '/a6/5'
  | '/a6/6'
  | '/a7'
  | '/a8'
  | '/e1'
  | '/e2'
  | '/e1/1'
  | '/e1/1/1'
  | '/e1/1/2'
  | '/e1/1/q'
  | '/e1/2'
  | '/e1/2/1'
  | '/e1/2/2'
  | '/e1/2/q'
  | '/e1/3'
  | '/e1/3/1'
  | '/e1/3/2'
  | '/e1/3/q'
  | '/e1/4'
  | '/e1/4/1'
  | '/e1/4/2'
  | '/e1/4/q'
  | '/e1/5'
  | '/e1/5/1'
  | '/e1/5/2'
  | '/e1/5/q'
  | '/p1'
  | '/p2'
  | '/p3'
  | '/d1'
  | '/d2'
  | '/d3'
  | '/d4'
  | '/d5'
  | '/d6'
  | '/c1'
  | '/c2'
  | '/h1'
  | '/i1';

export interface RouteInfo {
  readonly title: string;
  /** Atrás lógico cuando no hay historial en memoria (§3.3). `null` solo en Inicio. */
  readonly parent: RouteId | null;
  /** Requiere el PIN desbloqueado (RF-16, D-01). */
  readonly protected: boolean;
}

export const ROUTES: Readonly<Record<RouteId, RouteInfo>> = {
  '/': { title: 'Inicio', parent: null, protected: false },
  '/a1': { title: 'Guía', parent: '/', protected: false },
  '/a2': { title: 'Guía', parent: '/', protected: false },
  '/a2/1': { title: 'Guía', parent: '/a2', protected: false },
  '/a2/2': { title: 'Guía', parent: '/a2', protected: false },
  '/a2/3': { title: 'Guía', parent: '/a2', protected: false },
  '/a2/4': { title: 'Guía', parent: '/a2', protected: false },
  '/a4': { title: 'Teléfonos', parent: '/', protected: false },
  '/a5': { title: 'Nota', parent: '/a1', protected: false },
  /** Cómo denunciar (RF-11, Fase 3). */
  '/a6': { title: 'Guía', parent: '/', protected: false },
  '/a6/1': { title: 'Guía', parent: '/a6', protected: false },
  '/a6/2': { title: 'Guía', parent: '/a6', protected: false },
  '/a6/3': { title: 'Guía', parent: '/a6', protected: false },
  '/a6/4': { title: 'Guía', parent: '/a6', protected: false },
  '/a6/5': { title: 'Guía', parent: '/a6', protected: false },
  '/a6/6': { title: 'Guía', parent: '/a6', protected: false },
  /** Revisar un perfil sospechoso (RF-23, Fase 4). No guarda nada. */
  '/a7': { title: 'Guía', parent: '/', protected: false },
  /** Revisar un enlace (RF-24, Fase 4). Necesita internet; el enlace no se guarda. */
  '/a8': { title: 'Guía', parent: '/', protected: false },
  /**
   * Academia (RF-20 a RF-22, Fase 4). `/e1/N` = módulo N; `/e1/N/L` = lección L; `/e1/N/q` = evaluación.
   * Números, no temas: la ruta no revela de qué trata (SEC-16).
   */
  '/e1': { title: 'Aprender', parent: '/', protected: false },
  /** Mis monedas: saldo, tienda de formatos e historial (RF-25 a RF-27, Fase 5). Sin PIN. */
  '/e2': { title: 'Aprender', parent: '/e1', protected: false },
  '/e1/1': { title: 'Aprender', parent: '/e1', protected: false },
  '/e1/1/1': { title: 'Aprender', parent: '/e1/1', protected: false },
  '/e1/1/2': { title: 'Aprender', parent: '/e1/1', protected: false },
  '/e1/1/q': { title: 'Aprender', parent: '/e1/1', protected: false },
  '/e1/2': { title: 'Aprender', parent: '/e1', protected: false },
  '/e1/2/1': { title: 'Aprender', parent: '/e1/2', protected: false },
  '/e1/2/2': { title: 'Aprender', parent: '/e1/2', protected: false },
  '/e1/2/q': { title: 'Aprender', parent: '/e1/2', protected: false },
  '/e1/3': { title: 'Aprender', parent: '/e1', protected: false },
  '/e1/3/1': { title: 'Aprender', parent: '/e1/3', protected: false },
  '/e1/3/2': { title: 'Aprender', parent: '/e1/3', protected: false },
  '/e1/3/q': { title: 'Aprender', parent: '/e1/3', protected: false },
  '/e1/4': { title: 'Aprender', parent: '/e1', protected: false },
  '/e1/4/1': { title: 'Aprender', parent: '/e1/4', protected: false },
  '/e1/4/2': { title: 'Aprender', parent: '/e1/4', protected: false },
  '/e1/4/q': { title: 'Aprender', parent: '/e1/4', protected: false },
  '/e1/5': { title: 'Aprender', parent: '/e1', protected: false },
  '/e1/5/1': { title: 'Aprender', parent: '/e1/5', protected: false },
  '/e1/5/2': { title: 'Aprender', parent: '/e1/5', protected: false },
  '/e1/5/q': { title: 'Aprender', parent: '/e1/5', protected: false },
  '/p1': { title: 'Acceso', parent: '/', protected: false },
  '/p2': { title: 'Acceso', parent: '/', protected: false },
  '/p3': { title: 'Acceso', parent: '/p2', protected: false },
  '/d1': { title: 'Mis datos', parent: '/', protected: true },
  '/d2': { title: 'Contactos', parent: '/', protected: true },
  /** Detalle de un registro (Fase 2). El registro elegido vive en memoria, nunca en la URL. */
  '/d3': { title: 'Mis datos', parent: '/d1', protected: true },
  /**
   * Borrar mis datos (RF-18). PÚBLICA a propósito: también se llega desde "Olvidé mi PIN"
   * (decisión del responsable, Fase 2). Doble confirmación en la pantalla.
   */
  '/d4': { title: 'Mis datos', parent: '/', protected: false },
  /** Exportar PDF (RF-09). */
  '/d5': { title: 'Mis datos', parent: '/d1', protected: true },
  /** Preparar denuncia (RF-10, RF-12, Fase 3). */
  '/d6': { title: 'Mis datos', parent: '/d1', protected: true },
  /** Ajustes: modo de la app e instalación (RF-15, D-05). Sin PIN. */
  '/c1': { title: 'Ajustes', parent: '/', protected: false },
  /** Cuenta opcional (RF-29 a RF-32, Fase 6): respaldo y eliminar cuenta. Sin PIN: no guarda incidentes. */
  '/c2': { title: 'Cuenta', parent: '/c1', protected: false },
  /** Preguntas frecuentes (RF-34, Fase 7). Sin PIN, sin conexión. */
  '/h1': { title: 'Ayuda', parent: '/c1', protected: false },
  '/i1': { title: 'Privacidad', parent: '/', protected: false },
};

export const NOT_FOUND_TITLE = 'Inicio';

export function isRouteId(value: string): value is RouteId {
  return Object.hasOwn(ROUTES, value);
}

/** `#/a2/1` → `/a2/1`. Cualquier otra cosa devuelve la ruta tal cual para "no encontrada". */
export function routeFromHash(hash: string): string {
  const path = hash.replace(/^#/, '');
  return path === '' ? '/' : path;
}

/**
 * URL ABSOLUTA de la entrada T. Debe empezar con `/`: tras crear la guarda, la URL base del
 * documento es `/s/`, y un `#/…` relativo quedaría en `/s/#/…`.
 */
export function hashFor(route: string): string {
  return `/#${route}`;
}
