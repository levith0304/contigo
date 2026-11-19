/**
 * Instalación (RF-15, D-05; ADR-004 §3, C-15). Sin dependencias.
 *
 * - Chromium (Android, Edge, Chrome) avisa con `beforeinstallprompt` UNA vez y temprano: se guarda
 *   el evento para mostrar "Instalar ahora" en Ajustes. Safari (iPhone) no tiene este evento: allí
 *   solo hay instrucciones.
 * - El nombre y el ícono instalados son los del manifiesto enlazado AL INSTALAR, es decir, los del
 *   modo vigente. Cambiar de modo después no cambia una app ya instalada (ADR-004: reinstalar).
 */
import { useSyncExternalStore } from 'react';

/** No está en la biblioteca DOM de TypeScript: Chromium la define. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export type InstallState = 'installed' | 'can-prompt' | 'manual';

let deferred: BeforeInstallPromptEvent | null = null;
let installedNow = false;
const listeners = new Set<() => void>();
const notify = (): void => {
  for (const listener of listeners) listener();
};

function standalone(): boolean {
  try {
    return window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

let snapshot: InstallState = 'manual';
function compute(): InstallState {
  if (installedNow || standalone()) return 'installed';
  return deferred === null ? 'manual' : 'can-prompt';
}
function refresh(): void {
  const next = compute();
  if (next !== snapshot) {
    snapshot = next;
    notify();
  }
}

/** Se llama al arrancar, antes de pintar: el evento puede llegar enseguida. */
export function startInstallCapture(): void {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Sin el aviso automático del navegador: la instalación se ofrece solo desde Ajustes.
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    refresh();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installedNow = true;
    refresh();
  });
  snapshot = compute();
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => snapshot,
  );
}

/** Abre el aviso del navegador. `true` si la usuaria aceptó. Solo funciona tras un toque. */
export async function promptInstall(): Promise<boolean> {
  const event = deferred;
  if (event === null) return false;
  deferred = null;
  refresh();
  await event.prompt();
  return (await event.userChoice).outcome === 'accepted';
}
