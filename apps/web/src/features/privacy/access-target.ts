/**
 * Sección protegida a la que se quería entrar antes de pedir el PIN (fase-1-pantallas §12).
 * Solo en memoria: se pierde al cerrar o recargar, y entonces se usa el expediente.
 */
import type { RouteId } from '../../app/routes';

const DEFAULT_TARGET: RouteId = '/d1';
let target: RouteId = DEFAULT_TARGET;

export function rememberTarget(route: RouteId): void {
  target = route;
}

export function accessTarget(): RouteId {
  return target;
}
