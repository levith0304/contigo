/// <reference lib="webworker" />
/**
 * Service worker propio (injectManifest). Hace lo mismo que el generado antes (RF-36, ADR-003) y suma
 * los avisos push neutros (RF-17, D-08).
 *
 * - Precarga el App Shell (lista que inyecta Vite PWA en `self.__WB_MANIFEST`) y borra precachés viejas.
 * - Navegación → `index.html` de la caché, salvo `/s/` (salida), `/admin` y `/v1/` (van a la red).
 * - Sin `skipWaiting` ni `clientsClaim`: la versión nueva entra en el siguiente arranque, nunca a mitad
 *   de un flujo.
 * - `push`: los avisos no traen contenido; se muestra SIEMPRE el mismo texto neutro, con el ícono de la
 *   calculadora, sin la marca ni el tema (RF-15, RF-17). Lo que llegue en el mensaje se ignora.
 * - Todo va en este archivo (sin `importScripts`), compatible con Trusted Types.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (PrecacheEntry | string)[] };

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [/^\/s(\/|$)/, /^\/admin(\/|$)/, /^\/v1\//],
  }),
);

/** Texto neutro fijo (RF-17). */
const NEUTRAL_NOTICE = {
  title: 'Aviso',
  options: { body: 'Hay una novedad.', icon: '/icons/calc-192.png', tag: 'aviso', lang: 'es-MX' },
} as const;

self.addEventListener('push', (event) => {
  event.waitUntil(self.registration.showNotification(NEUTRAL_NOTICE.title, { ...NEUTRAL_NOTICE.options }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows[0];
      if (open !== undefined) {
        await open.focus();
        return;
      }
      await self.clients.openWindow('/');
    })(),
  );
});
