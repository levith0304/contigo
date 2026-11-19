/**
 * "Borrar mis datos" (RF-18, D-09 modo A, AC-2.9; `encrypted-record-format.md` §8.6 e
 * `indexeddb-schema.md` §6). Sin React.
 *
 * Orden obligatorio, lo más sensible primero:
 *   1. Soltar la DEK de la memoria (bloquear).
 *   2. Borrado criptográfico: eliminar `crypto_meta` (DEK envuelta y DK) en su propia
 *      transacción confirmada. Desde aquí, cualquier resto de `secure_records` es ilegible.
 *   3. Vaciar los demás almacenes.
 *   4. Cerrar la conexión y eliminar la base `pwa-data` completa.
 *   5. Vaciar `localStorage` y `sessionStorage` (preferencias locales, D-09).
 *   6. Cache Storage, modo A: se CONSERVA el precaché del shell y de la ayuda, para que la app
 *      siga funcionando sin internet (RNF-7). Se borra cualquier otra caché. El service worker
 *      sigue registrado.
 *   7. Verificar.
 *
 * Límite honesto (§8.6.5): es un borrado lógico y criptográfico. El navegador no garantiza
 * sobrescribir el disco.
 */
import { deleteDB } from 'idb';
import { DB_NAME, type DataDbConnection } from './db';
import { commit } from './transaction';

export interface WipeDeps {
  connection: DataDbConnection;
  /** Suelta la DEK de forma síncrona (`AccessController.lock`). */
  lock: () => void;
  /** `localStorage` y `sessionStorage`. `null` si el navegador los bloquea. */
  storages: ReadonlyArray<Pick<Storage, 'clear'> | null>;
  /** `caches`, o `null` si no existe (contexto inseguro o navegador sin la API). */
  caches: Pick<CacheStorage, 'keys' | 'delete'> | null;
  /** `indexedDB.databases`, si existe, para verificar. */
  listDatabases?: (() => Promise<Array<{ name?: string }>>) | null;
  /** Tope de espera si otra pestaña no suelta la base. */
  blockedTimeoutMs?: number;
}

export interface WipeResult {
  /** `crypto_meta` quedó eliminado: lo guardado ya no se puede descifrar. */
  readonly cryptoErased: boolean;
  /** La base completa se eliminó. `false` si otra pestaña la mantuvo abierta. */
  readonly databaseDeleted: boolean;
  readonly storageCleared: boolean;
  /** Cachés eliminadas (todas menos el precaché). */
  readonly cachesDeleted: readonly string[];
  /** Todo lo anterior se cumplió y la verificación no encontró la base. */
  readonly complete: boolean;
}

/** El precaché de Workbox: el shell y la ayuda, sin datos de la usuaria. Se conserva (modo A). */
export const isPrecache = (name: string): boolean => name.includes('precache');

async function eraseKeys(deps: WipeDeps): Promise<boolean> {
  try {
    const db = await deps.connection.get();
    const names = Array.from(db.objectStoreNames);
    if (names.includes('crypto_meta')) {
      const transaction = db.transaction('crypto_meta', 'readwrite', { durability: 'strict' });
      await commit(transaction, () => transaction.objectStore('crypto_meta').delete('main'));
    }
    const others = names.filter((name) => name !== 'crypto_meta');
    if (others.length > 0) {
      const transaction = db.transaction(others, 'readwrite', { durability: 'strict' });
      await commit(transaction, async () => {
        for (const name of others) await transaction.objectStore(name).clear();
      });
    }
    return true;
  } catch {
    return false;
  }
}

async function deleteDatabase(timeoutMs: number): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      deleteDB(DB_NAME).then(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
  } catch {
    return false;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export async function wipeLocalData(deps: WipeDeps): Promise<WipeResult> {
  deps.lock();

  const cryptoErased = await eraseKeys(deps);
  await deps.connection.close();
  const databaseDeleted = await deleteDatabase(deps.blockedTimeoutMs ?? 5_000);

  let storageCleared = true;
  for (const storage of deps.storages) {
    try {
      storage?.clear();
    } catch {
      storageCleared = false;
    }
  }

  const cachesDeleted: string[] = [];
  if (deps.caches !== null) {
    try {
      for (const name of await deps.caches.keys()) {
        if (!isPrecache(name) && (await deps.caches.delete(name))) cachesDeleted.push(name);
      }
    } catch {
      // Sin cachés de datos de la usuaria en esta versión (`runtimeCaching: []`): no es crítico.
    }
  }

  let verified = databaseDeleted;
  if (verified && typeof deps.listDatabases === 'function') {
    try {
      verified = !(await deps.listDatabases()).some((database) => database.name === DB_NAME);
    } catch {
      // `databases()` no existe en todos los navegadores: se confía en `deleteDatabase`.
    }
  }

  return {
    cryptoErased,
    databaseDeleted,
    storageCleared,
    cachesDeleted,
    complete: cryptoErased && verified && storageCleared,
  };
}
