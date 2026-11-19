/**
 * Salida rápida (RF-04). Un toque, sin confirmación ni animación.
 * Orden: bloquear y soltar llaves → ocultar y vaciar la app, mostrar la cobertura → reemplazar la
 * entrada T por la pantalla de salida `/s/`. Marcas m1 y m2 para medir AC-1.4 (≤100 ms).
 *
 * Regla aprobada: todo regreso por el historial (Atrás tras Salir, desde otro sitio o desde
 * bfcache) muestra la pantalla de salida, nunca la app. La pantalla de salida no tiene controles:
 * la única forma de volver es cerrar la app y abrirla otra vez.
 */
import { currentAppearance } from '../appearance/apply';
import { EXIT_URL, exitView } from '../exit/view';

function coverAndLeave(): void {
  const view = exitView(currentAppearance());
  document.getElementById('exit-cover')?.removeAttribute('hidden');
  const root = document.getElementById('root');
  if (root !== null) {
    root.hidden = true;
    root.replaceChildren();
  }
  document.title = view.title;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', view.themeColor);
  location.replace(EXIT_URL);
}

export function quickExit(lock: (reason: 'exit') => void): void {
  performance.mark('exit-start');
  try {
    lock('exit');
  } finally {
    coverAndLeave();
    performance.mark('exit-hidden');
  }
}

/**
 * Entradas de la app que quedaron de cargas ANTERIORES del documento no las controla el
 * protocolo de historial. Si el documento de la app se carga desde el historial (Atrás o
 * Adelante), nunca se muestra la app. Devuelve `true` si ya redirigió.
 */
export function leaveIfReturningFromHistory(): boolean {
  const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  if (entry?.type !== 'back_forward') return false;
  location.replace(EXIT_URL);
  return true;
}

/**
 * Una restauración desde bfcache también es un regreso por el historial, y el script no vuelve
 * a ejecutarse: se trata igual. Las llaves ya se soltaron en `pagehide`.
 */
export function guardBackForwardCache(): void {
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) coverAndLeave();
  });
}
