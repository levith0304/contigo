/** RF-18 / AC-2.9: "Borrar mis datos", modo A (D-09). Contrato §8.6. */
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createCredential } from '../crypto/credential';
import { createRecordsVault } from '../records/vault';
import { createContentRepository } from './content-repository';
import { createCryptoMetaRepository } from './crypto-meta-repository';
import { createDataDbConnection, DB_NAME, openDataDb } from './db';
import { createSecureRecordsRepository } from './secure-records-repository';
import { createSettingsRepository } from './settings-repository';
import { makeManifest, resetIndexedDb } from './test-fixtures';
import { isPrecache, wipeLocalData, type WipeDeps } from './wipe';

beforeEach(resetIndexedDb);

/** Expediente real: PIN, un incidente con evidencia, `settings` y `content`. */
async function seed(): Promise<void> {
  const db = await openDataDb();
  const getDb = () => Promise.resolve(db);
  const created = await createCredential(
    { secret: { mode: 'pin', value: '583920' }, confirmation: '583920' },
    { repository: createCryptoMetaRepository(getDb), calibrate: () => Promise.resolve(600_000) },
  );
  if (created.status !== 'created') throw new Error('alta fallida');
  const vault = createRecordsVault({
    records: createSecureRecordsRepository(getDb),
    settings: createSettingsRepository(getDb),
    getDek: () => created.dek,
    persistApi: null,
  });
  await vault.createIncident({ occurredAt: '2026-11-10T12:00:00Z', description: 'Prueba' }, [
    { type: 'link', url: 'https://ejemplo.test/x' },
  ]);
  await createContentRepository(getDb).savePending({ manifest: makeManifest(1) });
  db.close();
}

function fakeCaches(names: string[]) {
  const store = new Set(names);
  return {
    names: store,
    keys: vi.fn(async () => [...store]),
    delete: vi.fn(async (name: string) => store.delete(name)),
  };
}

function deps(overrides: Partial<WipeDeps> = {}) {
  const calls: string[] = [];
  const local = { clear: vi.fn(() => calls.push('localStorage')) };
  const session = { clear: vi.fn(() => calls.push('sessionStorage')) };
  const caches = fakeCaches(['workbox-precache-v2-http://localhost:4173/', 'imagenes-en-ejecucion']);
  const value: WipeDeps = {
    connection: createDataDbConnection(),
    lock: vi.fn(() => calls.push('lock')),
    storages: [local, session],
    caches,
    listDatabases: () => indexedDB.databases(),
    blockedTimeoutMs: 200,
    ...overrides,
  };
  return { value, calls, local, session, caches };
}

describe('borrar mis datos (modo A)', () => {
  it('bloquea primero, borra la base completa, el almacenamiento local y las cachés que no son el precaché', async () => {
    await seed();
    const { value, calls, caches } = deps();
    await value.connection.get();

    const result = await wipeLocalData(value);

    expect(calls[0]).toBe('lock');
    expect(result).toEqual({
      cryptoErased: true,
      databaseDeleted: true,
      storageCleared: true,
      cachesDeleted: ['imagenes-en-ejecucion'],
      complete: true,
    });
    expect(calls).toEqual(['lock', 'localStorage', 'sessionStorage']);
    // Modo A: el precaché del shell y de la ayuda se conserva para que funcione sin internet.
    expect([...caches.names]).toEqual(['workbox-precache-v2-http://localhost:4173/']);
    expect((await indexedDB.databases()).map((database) => database.name)).not.toContain(DB_NAME);

    // Al volver a abrir, la base nace vacía: sin PIN y sin registros.
    const fresh = await openDataDb();
    expect(await fresh.get('crypto_meta', 'main')).toBeUndefined();
    for (const name of Array.from(fresh.objectStoreNames)) {
      expect({ name, count: await fresh.count(name as never) }).toEqual({ name, count: 0 });
    }
    fresh.close();
  });

  it('si otra pestaña retiene la base, el borrado criptográfico ya ocurrió y se informa incompleto', async () => {
    await seed();
    // Pestaña vieja que no atiende `versionchange`: impide eliminar la base.
    const stubborn = await openDB(DB_NAME);
    const { value } = deps();

    const result = await wipeLocalData(value);

    expect(result.cryptoErased).toBe(true);
    expect(result.databaseDeleted).toBe(false);
    expect(result.complete).toBe(false);
    // Sin `crypto_meta`, los sobres que queden ya no se pueden descifrar; y además se vaciaron.
    expect(await stubborn.get('crypto_meta', 'main')).toBeUndefined();
    expect(await stubborn.count('secure_records')).toBe(0);
    stubborn.close();
  });

  it('funciona sin Cache Storage, sin databases() y con localStorage bloqueado', async () => {
    await seed();
    const { value } = deps({
      caches: null,
      listDatabases: null,
      storages: [
        null,
        {
          clear: () => {
            throw new Error('bloqueado');
          },
        },
      ],
    });
    const result = await wipeLocalData(value);
    expect(result).toMatchObject({ cryptoErased: true, databaseDeleted: true, storageCleared: false, complete: false });
  });

  it('sin datos previos también termina bien (idempotente)', async () => {
    const { value } = deps();
    expect((await wipeLocalData(value)).complete).toBe(true);
    expect((await wipeLocalData(deps().value)).complete).toBe(true);
  });

  it('reconoce el precaché de Workbox', () => {
    expect(isPrecache('workbox-precache-v2-https://contigo.test/')).toBe(true);
    expect(isPrecache('workbox-runtime-https://contigo.test/')).toBe(false);
  });
});
