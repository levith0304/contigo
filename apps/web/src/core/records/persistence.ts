/**
 * Almacenamiento persistente (RF-08, C-15, AC-2.11; `indexeddb-schema.md` §5).
 *
 * - Se pide al PRIMER guardado de un dato del expediente, no al abrir la app: así no aparece un
 *   permiso inesperado a quien solo busca ayuda.
 * - Se pide UNA sola vez. Algunos navegadores (Firefox) muestran un diálogo en cada `persist()`.
 *   Después solo se consulta `persisted()`, porque Chrome puede concederlo más tarde.
 * - Nunca bloquea ni hace fallar el guardado: si algo falla, el resultado es `unknown` y la
 *   interfaz muestra el aviso reforzado ("limpiar los datos del navegador borra el registro").
 */
import type { SettingsRepository } from '../storage/settings-repository';
import type { StorageSettings } from '../storage/types';

/** Subconjunto de `StorageManager` que se usa. Inyectable en pruebas. */
export interface PersistApi {
  persist?: () => Promise<boolean>;
  persisted?: () => Promise<boolean>;
}

export type PersistenceStatus = 'granted' | 'denied' | 'unsupported' | 'unknown';

export function browserPersistApi(): PersistApi | null {
  try {
    return typeof navigator !== 'undefined' && navigator.storage !== undefined ? navigator.storage : null;
  } catch {
    return null;
  }
}

function statusOf(granted: StorageSettings['persistGranted']): PersistenceStatus {
  if (granted === true) return 'granted';
  if (granted === false) return 'denied';
  if (granted === 'unsupported') return 'unsupported';
  return 'unknown';
}

export async function ensurePersistence(
  settings: SettingsRepository,
  api: PersistApi | null,
): Promise<PersistenceStatus> {
  try {
    const current = await settings.readStorage();
    if (current?.persistGranted === true) return 'granted';

    let granted: boolean | 'unsupported';
    if (api === null || typeof api.persist !== 'function') {
      granted = 'unsupported';
    } else if (current?.persistRequested !== true) {
      granted = await api.persist();
    } else if (typeof api.persisted === 'function') {
      granted = await api.persisted();
    } else {
      granted = current.persistGranted ?? false;
    }

    // Sin fechas: solo indicadores (ver `StorageSettings`).
    const saved = await settings.updateStorage((latest) => ({
      key: 'storage',
      ...(latest?.persistRequested === true || granted !== 'unsupported' ? { persistRequested: true } : {}),
      persistGranted: granted,
    }));
    return statusOf(saved.persistGranted);
  } catch {
    return 'unknown';
  }
}

/** Estado guardado, sin pedir nada. Para que Ajustes o el formulario decidan qué aviso mostrar. */
export async function readPersistence(settings: SettingsRepository): Promise<PersistenceStatus> {
  try {
    return statusOf((await settings.readStorage())?.persistGranted);
  } catch {
    return 'unknown';
  }
}
