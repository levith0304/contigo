/**
 * Repositorio de `settings` (`indexeddb-schema.md` §3.1). En la Fase 2 solo guarda el registro
 * `storage` (RF-08, AC-2.11). En claro: nunca guarda datos del caso.
 */
import type { DbSource } from './db';
import { commit } from './transaction';
import type { StorageSettings } from './types';

export interface SettingsRepository {
  readStorage(): Promise<StorageSettings | undefined>;
  /** `next` recibe el valor vigente DENTRO de la transacción; debe ser síncrona. */
  updateStorage(next: (current: StorageSettings | undefined) => StorageSettings): Promise<StorageSettings>;
}

export function createSettingsRepository(getDb: DbSource): SettingsRepository {
  return {
    async readStorage() {
      const db = await getDb();
      return db.get('settings', 'storage');
    },

    async updateStorage(next) {
      const db = await getDb();
      const transaction = db.transaction('settings', 'readwrite');
      const store = transaction.objectStore('settings');
      return commit(transaction, async () => {
        const value = next(await store.get('storage'));
        await store.put(value);
        return value;
      });
    },
  };
}
