/**
 * Aviso entre pestañas de la app (revisión de seguridad de la Fase 2, hallazgo 1;
 * `indexeddb-schema.md` §6, paso 2).
 *
 * Cada pestaña tiene su propia sesión y su propia llave en memoria. Sin este aviso, tocar Salir o
 * "Borrar mis datos" en una pestaña dejaba otra desbloqueada mostrando el expediente.
 * - `exit`: las demás pestañas también salen (bloquean y muestran la pantalla de salida).
 * - `lock`: las demás pestañas sueltan la llave (antes de borrar todo).
 *
 * Nombre del canal neutro y mensajes sin datos. Si el navegador no tiene `BroadcastChannel`, no
 * hace nada: cada pestaña sigue protegida por su propio autobloqueo.
 */
export type TabSignal = 'exit' | 'lock';

const CHANNEL_NAME = 'p.s';

let channel: BroadcastChannel | null = null;

function open(): BroadcastChannel | null {
  if (channel !== null) return channel;
  try {
    channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL_NAME);
  } catch {
    channel = null;
  }
  return channel;
}

/** Avisa a las demás pestañas. Síncrono: se llama ANTES de salir o de borrar. */
export function notifyOtherTabs(signal: TabSignal): void {
  try {
    open()?.postMessage(signal);
  } catch {
    // Sin canal no hay nada que hacer: cada pestaña tiene su propio autobloqueo.
  }
}

/** Se llama una vez al arrancar. Ignora cualquier mensaje que no sea una señal conocida. */
export function listenToOtherTabs(handlers: Readonly<Record<TabSignal, () => void>>): void {
  const current = open();
  if (current === null) return;
  current.onmessage = (event: MessageEvent<unknown>) => {
    if (event.data === 'exit') handlers.exit();
    else if (event.data === 'lock') handlers.lock();
  };
}
