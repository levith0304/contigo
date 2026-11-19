/**
 * Apertura de la base de datos local.
 *
 * Nada de la ayuda pública debe esperar a esta apertura: `openDataDb` puede fallar
 * (modo privado, cuota) o quedar pendiente mientras otra pestaña la bloquea.
 * La interfaz pinta primero la línea base del build (RNF-7, ADR-003).
 */
import { openDB, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb';
import { isVersionError, StorageError } from './errors';
import { runMigrations } from './migrations';
import type { DataDbSchema } from './types';

/** Nombre neutro a propósito: es visible en las herramientas del navegador. */
export const DB_NAME = 'pwa-data';

/**
 * Versión de IndexedDB. Independiente de `crypto_meta.schema`.
 * 1: Fase 1 (`crypto_meta`, `content`). 2: Fase 2 (`secure_records`, `settings`).
 * 3: Fase 4 (`academy_progress`, `quiz_results`). 4: Fase 5 (`coin_ledger`, `unlocked_formats`).
 */
export const DB_VERSION = 4;

export type DataDb = IDBPDatabase<DataDbSchema>;

/** Paso de actualización. Corre dentro de la transacción de cambio de versión. */
export type UpgradeStep = (
  db: DataDb,
  oldVersion: number,
  transaction: IDBPTransaction<DataDbSchema, StoreNames<DataDbSchema>[], 'versionchange'>,
) => void;

export interface DataDbHooks {
  /**
   * Otra pestaña con la versión anterior impide actualizar. La apertura sigue pendiente
   * hasta que esa pestaña cierre. Sirve para avisar "cierra las otras ventanas".
   */
  onBlocked?: () => void;
  /**
   * Otra pestaña quiere actualizar o borrar la BD. Esta conexión ya se cerró al
   * llamar a este aviso. Sirve para pedir una recarga; no recarga por sí mismo,
   * para no interrumpir un flujo de ayuda (ADR-003 §2).
   */
  onVersionChange?: () => void;
  /** El navegador cerró la conexión de forma anormal (por ejemplo, al borrar datos del sitio). */
  onTerminated?: () => void;
}

/**
 * Abre `name` en `version` con el paso indicado. Traduce los errores a `StorageError`.
 * Es la única llamada a `openDB`. Se exporta para probar versiones futuras con
 * las mismas reglas; la aplicación usa `openDataDb`.
 */
export async function openWithUpgrade(
  name: string,
  version: number,
  step: UpgradeStep,
  hooks: DataDbHooks = {},
): Promise<DataDb> {
  let migrationError: unknown;
  let migrationFailed = false;

  try {
    const db = await openDB<DataDbSchema>(name, version, {
      upgrade(upgradeDb, oldVersion, _newVersion, transaction) {
        // El resultado llega por la apertura. Sin esto, abortar deja un rechazo sin atender.
        transaction.done.catch(() => undefined);
        try {
          step(upgradeDb, oldVersion, transaction);
        } catch (error) {
          // Sin relanzar: lanzar dentro del evento lo reportaría como error global.
          // Abortar deja la BD en la versión anterior, sin cambios parciales.
          migrationFailed = true;
          migrationError = error;
          transaction.abort();
        }
      },
      blocked() {
        hooks.onBlocked?.();
      },
      blocking(_currentVersion, _blockedVersion, event) {
        // Sin este cierre, esta pestaña impediría actualizar a las demás.
        // Las transacciones en curso terminan antes de que la conexión se cierre.
        (event.target as IDBDatabase).close();
        hooks.onVersionChange?.();
      },
      terminated() {
        hooks.onTerminated?.();
      },
    });
    return db;
  } catch (error) {
    if (migrationFailed) throw new StorageError('migration-failed', { cause: migrationError });
    // Sin downgrade: la BD se queda intacta en su versión.
    if (isVersionError(error)) throw new StorageError('version-too-new', { cause: error });
    throw new StorageError('open-failed', { cause: error });
  }
}

export function openDataDb(hooks: DataDbHooks = {}): Promise<DataDb> {
  return openWithUpgrade(DB_NAME, DB_VERSION, (db, oldVersion) => runMigrations(db, oldVersion, DB_VERSION), hooks);
}

/** Función que entrega la conexión vigente. Es lo único que reciben los repositorios. */
export type DbSource = () => Promise<DataDb>;

export interface DataDbConnection {
  get: DbSource;
  close: () => Promise<void>;
}

/**
 * Conexión perezosa y compartida.
 * Una apertura fallida no se recuerda, y una conexión cerrada por otra pestaña o por el
 * navegador se descarta: el siguiente `get` vuelve a abrir (o informa `version-too-new`).
 */
export function createDataDbConnection(
  hooks: DataDbHooks = {},
  open: (hooks: DataDbHooks) => Promise<DataDb> = openDataDb,
): DataDbConnection {
  let current: Promise<DataDb> | null = null;

  const get: DbSource = () => {
    if (current !== null) return current;
    const opening: Promise<DataDb> = open({
      ...hooks,
      onVersionChange: () => {
        current = null;
        hooks.onVersionChange?.();
      },
      onTerminated: () => {
        current = null;
        hooks.onTerminated?.();
      },
    }).catch((error: unknown) => {
      if (current === opening) current = null;
      throw error;
    });
    current = opening;
    return opening;
  };

  return {
    get,
    close: async () => {
      const closing = current;
      current = null;
      if (closing !== null) {
        const db = await closing.catch(() => null);
        db?.close();
      }
    },
  };
}
