/**
 * Registro del service worker (RF-36, ADR-003). Propio, para pasar la URL por Trusted Types.
 * Solo en producción: en desarrollo no hay SW. `updateViaCache: 'none'` pide sw.js sin caché.
 * La versión nueva espera a que se cierren todas las pestañas: nunca recarga a mitad de un flujo.
 */
import { trustedScriptUrl } from '../security/trusted-types';

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(trustedScriptUrl('/sw.js'), { scope: '/', updateViaCache: 'none' })
      .catch(() => {
        // Sin SW la ayuda sigue funcionando en línea. No se registra el detalle (T-20).
      });
  });
}
