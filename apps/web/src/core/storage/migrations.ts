/**
 * Migraciones de IndexedDB.
 *
 * Reglas (`indexeddb-schema.md` §4 y sección "Fase 1"):
 * - Un paso por versión, en orden creciente, con la forma `if (oldVersion < k)`.
 * - Un paso publicado o ejecutado ya en algún navegador no se edita: se agrega otro.
 * - Los pasos solo tocan estructura o registros en claro. Nunca registros cifrados.
 * - Dentro de un paso no se usa `await` con nada ajeno a IndexedDB.
 *
 * Agregar un almacén nuevo (por ejemplo `sealed_drafts`, si se aprueba la opción C):
 *   1. Subir `DB_VERSION` en `db.ts` a k.
 *   2. Agregar el almacén a `DataDbSchema` en `types.ts`.
 *   3. Agregar aquí, después del último paso:
 *        if (oldVersion < k) {
 *          ensureStore(db, 'sealed_drafts', { keyPath: 'id' });
 *        }
 *   4. Registrar k en la tabla de versiones del contrato.
 * Un almacén nuevo no toca a los demás ni migra datos. `migrations.test.ts` lo comprueba.
 */
import type { IDBPDatabase, StoreNames } from 'idb';
import type { DataDbSchema } from './types';

export type UpgradeDb = IDBPDatabase<DataDbSchema>;

/** Crea el almacén solo si no existe, para que cada paso sea idempotente (§4.1). */
function ensureStore<Name extends StoreNames<DataDbSchema>>(
  db: UpgradeDb,
  name: Name,
  options: IDBObjectStoreParameters,
): void {
  if (!db.objectStoreNames.contains(name)) {
    db.createObjectStore(name, options);
  }
}

/**
 * Corre los pasos `k` con `oldVersion < k <= targetVersion`. `targetVersion` existe para que las
 * pruebas puedan crear una base exactamente como la dejó una versión anterior del código.
 */
export function runMigrations(db: UpgradeDb, oldVersion: number, targetVersion: number): void {
  const step = (k: number): boolean => oldVersion < k && k <= targetVersion;

  if (step(1)) {
    // Fase 1. RF-16: PIN y bloqueo. Registro único 'main', sin índices.
    ensureStore(db, 'crypto_meta', { keyPath: 'id' });
    // RF-02, RF-03, RF-36, RNF-7: registros 'active' y 'pending', sin índices.
    ensureStore(db, 'content', { keyPath: 'key' });
  }

  if (step(2)) {
    // Fase 2. RF-05, RF-06, RF-08: sobres cifrados. ÚNICO índice permitido: `kind` (contrato §4).
    if (!db.objectStoreNames.contains('secure_records')) {
      const records = db.createObjectStore('secure_records', { keyPath: 'id' });
      records.createIndex('kind', 'kind', { unique: false });
    }
    // RF-08, AC-2.11: estado del almacenamiento persistente. En claro, sin datos del caso.
    ensureStore(db, 'settings', { keyPath: 'key' });
  }

  if (step(3)) {
    // Fase 4. RF-22: progreso por lección, con índice por módulo para el avance (§3.2).
    if (!db.objectStoreNames.contains('academy_progress')) {
      const progress = db.createObjectStore('academy_progress', { keyPath: 'lessonKey' });
      progress.createIndex('moduleKey', 'moduleKey', { unique: false });
    }
    // RF-21: mejor resultado por módulo (§3.3).
    ensureStore(db, 'quiz_results', { keyPath: 'moduleKey' });
  }

  if (step(4)) {
    // Fase 5. RF-25, RF-27, RNF-4: libro de solo agregar. `seq` único ordena la cadena de hashes;
    // `uniq` único (y parcial: sin la propiedad no entra) garantiza un solo "primera vez" por
    // lección o módulo y un solo gasto por formato (§3.4).
    if (!db.objectStoreNames.contains('coin_ledger')) {
      const ledger = db.createObjectStore('coin_ledger', { keyPath: 'entryId' });
      ledger.createIndex('seq', 'seq', { unique: true });
      ledger.createIndex('uniq', 'uniq', { unique: true });
    }
    // RF-26, RF-27: formatos desbloqueados (§3.5).
    ensureStore(db, 'unlocked_formats', { keyPath: 'formatKey' });
  }
}
