/**
 * Migración real de la versión 1 (Fase 1, ya ejecutada en navegadores) a la versión 2 (Fase 2:
 * `secure_records` y `settings`). La versión 1 se crea exactamente como la dejó la Fase 1.
 */
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it } from 'vitest';
import { createContentRepository } from './content-repository';
import { createCryptoMetaRepository } from './crypto-meta-repository';
import { DB_NAME, DB_VERSION, openDataDb, openWithUpgrade, type DataDb, type UpgradeStep } from './db';
import { runMigrations } from './migrations';
import { createSecureRecordsRepository } from './secure-records-repository';
import { createSettingsRepository } from './settings-repository';
import { createAcademyRepository } from './academy-repository';
import { makeCryptoMeta, makeManifest, resetIndexedDb } from './test-fixtures';
import type { EncryptedRecordV1 } from './types';

beforeEach(resetIndexedDb);

const openPhase1 = () => openWithUpgrade(DB_NAME, 1, (db, oldVersion) => runMigrations(db, oldVersion, 1));

function describeStores(db: DataDb) {
  const names = Array.from(db.objectStoreNames).sort();
  const transaction = db.transaction(names);
  return names.map((name) => {
    const store = transaction.objectStore(name);
    return {
      name,
      keyPath: store.keyPath,
      indexes: Array.from(store.indexNames).map((index) => ({
        index,
        keyPath: store.index(index).keyPath,
        unique: store.index(index).unique,
      })),
    };
  });
}

function envelope(): EncryptedRecordV1 {
  return {
    id: '123e4567-e89b-42d3-a456-426614174000',
    kind: 'incident',
    v: 1,
    kid: 1,
    iv: new Uint8Array(12).fill(1),
    ct: new Uint8Array(272).fill(2).buffer,
  };
}

describe('migración de la versión 1 a la 2', () => {
  it('la versión 1 de la Fase 1 solo tiene crypto_meta y content', async () => {
    const v1 = await openPhase1();
    expect(v1.version).toBe(1);
    expect(Array.from(v1.objectStoreNames).sort()).toEqual(['content', 'crypto_meta']);
    v1.close();
  });

  it('conserva intactos crypto_meta y content, y los almacenes nuevos funcionan', async () => {
    const v1 = await openPhase1();
    const getV1 = () => Promise.resolve(v1);
    await createCryptoMetaRepository(getV1).create(makeCryptoMeta());
    await createContentRepository(getV1).savePending({ manifest: makeManifest(1) });
    await createContentRepository(getV1).activatePending({ version: 1 });
    await createCryptoMetaRepository(getV1).updateLockout(() => ({ fails: 3, locked_until: 0, last_attempt: 123 }));
    const contentBefore = await v1.getAll('content');
    const metaBefore = await v1.get('crypto_meta', 'main');
    v1.close();

    const v2 = await openDataDb();
    expect(v2.version).toBe(DB_VERSION);
    expect(Array.from(v2.objectStoreNames).sort()).toEqual(['academy_progress', 'coin_ledger', 'content', 'crypto_meta', 'quiz_results', 'secure_records', 'settings', 'unlocked_formats']);
    expect(await v2.getAll('content')).toEqual(contentBefore);
    expect(await v2.get('crypto_meta', 'main')).toEqual(metaBefore);

    const getV2 = () => Promise.resolve(v2);
    await createSecureRecordsRepository(getV2).apply({ create: [envelope()] });
    await expect(createSecureRecordsRepository(getV2).countByKind('incident')).resolves.toBe(1);
    await createSettingsRepository(getV2).updateStorage(() => ({ key: 'storage', persistRequested: true }));
    await expect(createSettingsRepository(getV2).readStorage()).resolves.toMatchObject({ key: 'storage' });

    // Los repositorios de la Fase 1 siguen funcionando sobre la versión nueva.
    await expect(createCryptoMetaRepository(getV2).read()).resolves.toMatchObject({
      lockout: { fails: 3, last_attempt: 123 },
    });
    await expect(createContentRepository(getV2).readActive()).resolves.toMatchObject({ version: 1 });
    v2.close();
  });

  it('una instalación nueva llega a la misma estructura que una actualizada', async () => {
    const fresh = await openDataDb();
    const freshStores = describeStores(fresh);
    fresh.close();

    resetIndexedDb();
    (await openPhase1()).close();
    const upgraded = await openDataDb();

    expect(describeStores(upgraded)).toEqual(freshStores);
    expect(freshStores.find((store) => store.name === 'secure_records')?.indexes).toEqual([
      { index: 'kind', keyPath: 'kind', unique: false },
    ]);
    upgraded.close();
  });

  it('un paso que falla aborta sin cambios parciales y conserva datos y versión', async () => {
    const v1 = await openPhase1();
    await createCryptoMetaRepository(() => Promise.resolve(v1)).create(makeCryptoMeta());
    v1.close();

    const failing: UpgradeStep = (db, oldVersion) => {
      runMigrations(db, oldVersion, DB_VERSION);
      throw new Error('fallo simulado en la migración');
    };
    await expect(openWithUpgrade(DB_NAME, DB_VERSION, failing)).rejects.toMatchObject({
      code: 'migration-failed',
    });

    const after = await openDB(DB_NAME);
    expect(after.version).toBe(1);
    expect(Array.from(after.objectStoreNames).sort()).toEqual(['content', 'crypto_meta']);
    after.close();

    const reopened = await openDataDb();
    await expect(createCryptoMetaRepository(() => Promise.resolve(reopened)).read()).resolves.toMatchObject({
      id: 'main',
    });
    reopened.close();
  });
});

describe('migración de la versión 2 a la 3 (Fase 4)', () => {
  const openPhase2 = () => openWithUpgrade(DB_NAME, 2, (db, oldVersion) => runMigrations(db, oldVersion, 2));

  it('conserva los registros cifrados y los ajustes, y agrega los almacenes de la Academia', async () => {
    const v2 = await openPhase2();
    const getV2 = () => Promise.resolve(v2);
    await createCryptoMetaRepository(getV2).create(makeCryptoMeta());
    await createSecureRecordsRepository(getV2).apply({ create: [envelope()] });
    await createSettingsRepository(getV2).updateStorage(() => ({ key: 'storage', persistRequested: true }));
    const recordsBefore = await v2.getAll('secure_records');
    const settingsBefore = await v2.getAll('settings');
    const metaBefore = await v2.get('crypto_meta', 'main');
    expect(Array.from(v2.objectStoreNames)).not.toContain('academy_progress');
    v2.close();

    const v3 = await openDataDb();
    expect(v3.version).toBe(DB_VERSION);
    expect(await v3.getAll('secure_records')).toEqual(recordsBefore);
    expect(await v3.getAll('settings')).toEqual(settingsBefore);
    expect(await v3.get('crypto_meta', 'main')).toEqual(metaBefore);
    // Los almacenes nuevos llegan vacíos y funcionan.
    expect(await v3.getAll('academy_progress')).toEqual([]);
    const academy = createAcademyRepository(() => Promise.resolve(v3));
    await academy.markSectionRead({ moduleKey: 'm1', lessonKey: 'm1-l1', sectionKey: 's1', allSectionKeys: ['s1'] });
    await expect(academy.listProgress()).resolves.toHaveLength(1);
    v3.close();
  });

  it('una instalación nueva llega a la misma estructura que una actualizada desde la 2', async () => {
    const fresh = await openDataDb();
    const freshStores = describeStores(fresh);
    fresh.close();

    resetIndexedDb();
    (await openPhase2()).close();
    const upgraded = await openDataDb();
    expect(describeStores(upgraded)).toEqual(freshStores);
    upgraded.close();
  });
});

describe('migración de la versión 3 a la 4 (Fase 5)', () => {
  const openPhase4 = () => openWithUpgrade(DB_NAME, 3, (db, oldVersion) => runMigrations(db, oldVersion, 3));

  it('conserva el avance de Aprender y agrega el libro de monedas vacío', async () => {
    const v3 = await openPhase4();
    const academy = createAcademyRepository(() => Promise.resolve(v3));
    await academy.markSectionRead({ moduleKey: 'm1', lessonKey: 'm1-l1', sectionKey: 's1', allSectionKeys: ['s1'] });
    const progressBefore = await v3.getAll('academy_progress');
    expect(Array.from(v3.objectStoreNames)).not.toContain('coin_ledger');
    v3.close();

    const v4 = await openDataDb();
    expect(v4.version).toBe(4);
    expect(await v4.getAll('academy_progress')).toEqual(progressBefore);
    expect(await v4.getAll('coin_ledger')).toEqual([]);
    expect(await v4.getAll('unlocked_formats')).toEqual([]);
    v4.close();
  });

  it('una instalación nueva llega a la misma estructura que una actualizada desde la 3', async () => {
    const fresh = await openDataDb();
    const freshStores = describeStores(fresh);
    fresh.close();
    resetIndexedDb();
    (await openPhase4()).close();
    const upgraded = await openDataDb();
    expect(describeStores(upgraded)).toEqual(freshStores);
    upgraded.close();
  });
});
