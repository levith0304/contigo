/**
 * Puente de "Borrar mis datos" (RF-18, D-09 modo A). Une el borrado del núcleo con el estado en
 * memoria de la interfaz: sesión, hora del registro iniciado, destino recordado y apariencia.
 */
import { applyAppearance, currentAppearance } from '../appearance/apply';
import { wipeLocalData, type WipeResult } from '../core/storage';
import { resetIncidentTime } from '../features/help/incident-time';
import { rememberTarget } from '../features/privacy/access-target';
import { disablePush } from '../pwa/push';
import { notifyOtherTabs } from '../shell/other-tabs';
import { accessActions, sessionInternals } from './access';

function safeStorage(get: () => Storage): Storage | null {
  try {
    return get();
  } catch {
    return null;
  }
}

export async function wipeEverything(): Promise<WipeResult> {
  // Las demás pestañas sueltan su llave antes de que se borre la que la envuelve.
  notifyOtherTabs('lock');
  const result = await wipeLocalData({
    connection: sessionInternals.connection,
    // Bloquear dispara la limpieza de vistas y URL de objeto (`services/records.ts`).
    lock: () => accessActions.lock('manual'),
    storages: [safeStorage(() => window.localStorage), safeStorage(() => window.sessionStorage)],
    caches: typeof caches === 'undefined' ? null : caches,
    listDatabases: typeof indexedDB.databases === 'function' ? () => indexedDB.databases() : null,
  });

  // Los avisos push también se quitan (RF-17): del navegador ya; del servidor si hay red.
  void disablePush().catch(() => undefined);

  // Estado en memoria que dependía de los datos borrados.
  resetIncidentTime();
  rememberTarget('/d1');
  // La preferencia de apariencia se borró: vuelve el modo por defecto (calculadora).
  applyAppearance(currentAppearance());
  // Relee `crypto_meta` (ya no existe): la app pasa a "sin PIN" y la base se recrea vacía.
  await accessActions.refresh();
  return result;
}
