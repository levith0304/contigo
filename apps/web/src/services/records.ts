/**
 * Puente entre `core/records` y la interfaz (RF-05 a RF-08). Los componentes reciben el
 * expediente ya descifrado y SOLO mientras la sesión está abierta.
 *
 * Limpieza al bloquear (contrato §8.3): se revocan todas las URL de objeto creadas para vistas
 * previas y se olvida el incidente seleccionado. Las vistas además se desmontan, porque
 * `ProtectedGate` deja de pintarlas y `/a5` vuelve a la orientación.
 */
import {
  createContactsBook,
  createRecordsVault,
  readPersistence,
  type ContactsBook,
  type PersistenceStatus,
  type RecordsVault,
} from '../core/records';
import { createSecureRecordsRepository, createSettingsRepository } from '../core/storage';
import { sessionInternals } from './access';

const settings = createSettingsRepository(sessionInternals.db);
const secureRecords = createSecureRecordsRepository(sessionInternals.db);

export const vault: RecordsVault = createRecordsVault({
  records: secureRecords,
  settings,
  getDek: sessionInternals.getDek,
});

/** Contactos de confianza (RF-13). Misma llave y mismo almacén cifrado que el expediente. */
export const contactsBook: ContactsBook = createContactsBook({
  records: secureRecords,
  getDek: sessionInternals.getDek,
});

export function storageStatus(): Promise<PersistenceStatus> {
  return readPersistence(settings);
}

// ---------- Incidente seleccionado (solo memoria, nunca en la URL) ----------

let selected: string | null = null;

export function selectIncident(id: string): void {
  selected = id;
}

export function selectedIncident(): string | null {
  return selected;
}

// ---------- URL de objeto de las vistas previas ----------

const objectUrls = new Set<string>();

/** Crea la URL de una imagen descifrada. Se revoca con `releaseObjectUrl` o al bloquear. */
export function createObjectUrl(bytes: Uint8Array, type: string): string {
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type }));
  objectUrls.add(url);
  return url;
}

/** URL de un archivo generado (el PDF). Se revoca con `releaseObjectUrl` o al bloquear. */
export function createBlobUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  objectUrls.add(url);
  return url;
}

export function releaseObjectUrl(url: string): void {
  if (objectUrls.delete(url)) URL.revokeObjectURL(url);
}

sessionInternals.onLock(() => {
  for (const url of objectUrls) URL.revokeObjectURL(url);
  objectUrls.clear();
  selected = null;
});
