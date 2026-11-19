import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDataDbConnection, DB_NAME, DB_VERSION, openDataDb, openWithUpgrade } from './db';
import { StorageError } from './errors';
import { runMigrations } from './migrations';
import { resetIndexedDb } from './test-fixtures';

beforeEach(resetIndexedDb);

const keepMigrating = (version: number) =>
  openWithUpgrade(DB_NAME, version, (db, oldVersion) => runMigrations(db, oldVersion, version));

describe('apertura de la versión 4', () => {
  it('usa el nombre neutro y crea exactamente los almacenes de las Fases 1, 2, 4 y 5', async () => {
    const db = await openDataDb();

    expect(db.name).toBe('pwa-data');
    expect(db.version).toBe(4);
    expect(DB_VERSION).toBe(4);
    expect(Array.from(db.objectStoreNames).sort()).toEqual(['academy_progress', 'coin_ledger', 'content', 'crypto_meta', 'quiz_results', 'secure_records', 'settings', 'unlocked_formats']);

    // Fase 4 (§3.2 y §3.3): progreso por lección con índice por módulo; resultados por módulo.
    const phase4 = db.transaction(['academy_progress', 'quiz_results']);
    const progress = phase4.objectStore('academy_progress');
    expect(progress.keyPath).toBe('lessonKey');
    expect(Array.from(progress.indexNames)).toEqual(['moduleKey']);
    expect(progress.index('moduleKey').unique).toBe(false);
    expect(phase4.objectStore('quiz_results').keyPath).toBe('moduleKey');
    expect(Array.from(phase4.objectStore('quiz_results').indexNames)).toEqual([]);

    // Fase 5 (§12): libro con `seq` y `uniq` únicos; desbloqueos por formato.
    const phase5 = db.transaction(['coin_ledger', 'unlocked_formats']);
    const ledger = phase5.objectStore('coin_ledger');
    expect(ledger.keyPath).toBe('entryId');
    expect(Array.from(ledger.indexNames).sort()).toEqual(['seq', 'uniq']);
    expect(ledger.index('seq').unique).toBe(true);
    expect(ledger.index('uniq').unique).toBe(true);
    expect(phase5.objectStore('unlocked_formats').keyPath).toBe('formatKey');

    const phase2 = db.transaction(['secure_records', 'settings']);
    const records = phase2.objectStore('secure_records');
    const settings = phase2.objectStore('settings');
    expect(records.keyPath).toBe('id');
    expect(records.autoIncrement).toBe(false);
    // Contrato §4: el único índice permitido es `kind`. Ninguno por fecha.
    expect(Array.from(records.indexNames)).toEqual(['kind']);
    expect(records.index('kind').keyPath).toBe('kind');
    expect(records.index('kind').unique).toBe(false);
    expect(settings.keyPath).toBe('key');
    expect(Array.from(settings.indexNames)).toEqual([]);

    const transaction = db.transaction(['content', 'crypto_meta']);
    const cryptoMeta = transaction.objectStore('crypto_meta');
    const content = transaction.objectStore('content');
    expect(cryptoMeta.keyPath).toBe('id');
    expect(content.keyPath).toBe('key');
    expect(cryptoMeta.autoIncrement).toBe(false);
    expect(content.autoIncrement).toBe(false);
    expect(Array.from(cryptoMeta.indexNames)).toEqual([]);
    expect(Array.from(content.indexNames)).toEqual([]);
    db.close();
  });

  it('no crea sealed_drafts (la opción C sigue sin decidir)', async () => {
    const db = await openDataDb();
    const names: readonly string[] = Array.from(db.objectStoreNames);
    expect(names).not.toContain('sealed_drafts');
    db.close();
  });

  it('abrir de nuevo no cambia nada', async () => {
    const first = await openDataDb();
    await first.put('content', { key: 'active' } as never);
    first.close();

    const second = await openDataDb();
    expect(second.version).toBe(DB_VERSION);
    expect(await second.count('content')).toBe(1);
    second.close();
  });

  it('informa open-failed si IndexedDB no está disponible', async () => {
    const original = globalThis.indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true, writable: true });
    try {
      await expect(openDataDb()).rejects.toMatchObject({ code: 'open-failed' });
    } finally {
      globalThis.indexedDB = original;
    }
  });
});

describe('versión mayor que la del código (sin downgrade)', () => {
  it('rechaza con version-too-new y no toca los datos ni la versión', async () => {
    const future = await openDB(DB_NAME, 5, {
      upgrade(db) {
        db.createObjectStore('almacen_futuro', { keyPath: 'id' });
      },
    });
    await future.put('almacen_futuro', { id: 'x', valor: 42 });
    future.close();

    const failure: unknown = await openDataDb().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(StorageError);
    expect(failure).toMatchObject({ code: 'version-too-new' });

    const after = await openDB(DB_NAME);
    expect(after.version).toBe(5);
    expect(Array.from(after.objectStoreNames)).toEqual(['almacen_futuro']);
    expect(await after.get('almacen_futuro', 'x')).toEqual({ id: 'x', valor: 42 });
    after.close();
  });
});

describe('varias pestañas', () => {
  it('onversionchange: cierra la conexión, avisa y deja actualizar a la otra pestaña', async () => {
    const onVersionChange = vi.fn();
    const oldTab = await openDataDb({ onVersionChange });

    const newTab = await keepMigrating(DB_VERSION + 1);

    expect(onVersionChange).toHaveBeenCalledOnce();
    expect(newTab.version).toBe(DB_VERSION + 1);
    expect(() => oldTab.transaction('content')).toThrow();
    newTab.close();
  });

  it('blocked: avisa mientras otra conexión no cierra y continúa cuando cierra', async () => {
    // Pestaña vieja que no atiende versionchange: abierta directamente, sin los ganchos.
    const stubborn = await openDB(DB_NAME, 1, {
      upgrade(db, oldVersion) {
        runMigrations(db as never, oldVersion, 1);
      },
    });

    const resolved = vi.fn();
    const blocked = new Promise<void>((resolve) => {
      void openWithUpgrade(DB_NAME, 2, (db, oldVersion) => runMigrations(db, oldVersion, 2), {
        onBlocked: resolve,
      }).then((db) => {
        resolved(db.version);
        db.close();
      });
    });

    await blocked;
    expect(resolved).not.toHaveBeenCalled();

    stubborn.close();
    await vi.waitFor(() => expect(resolved).toHaveBeenCalledWith(2));
  });
});

describe('createDataDbConnection', () => {
  it('reutiliza la misma conexión', async () => {
    const connection = createDataDbConnection();
    const [a, b] = await Promise.all([connection.get(), connection.get()]);
    expect(a).toBe(b);
    await connection.close();
  });

  it('no recuerda una apertura fallida', async () => {
    const original = globalThis.indexedDB;
    Object.defineProperty(globalThis, 'indexedDB', { value: undefined, configurable: true, writable: true });
    const connection = createDataDbConnection();
    await expect(connection.get()).rejects.toMatchObject({ code: 'open-failed' });

    globalThis.indexedDB = original;
    const db = await connection.get();
    expect(db.version).toBe(DB_VERSION);
    await connection.close();
  });

  it('tras versionchange descarta la conexión y el siguiente get informa version-too-new', async () => {
    const onVersionChange = vi.fn();
    const connection = createDataDbConnection({ onVersionChange });
    const first = await connection.get();

    const newTab = await keepMigrating(DB_VERSION + 1);
    expect(onVersionChange).toHaveBeenCalledOnce();
    expect(() => first.transaction('content')).toThrow();

    await expect(connection.get()).rejects.toMatchObject({ code: 'version-too-new' });
    newTab.close();
  });

  it('close es seguro sin conexión abierta y permite volver a abrir', async () => {
    const connection = createDataDbConnection();
    await connection.close();
    const first = await connection.get();
    await connection.close();
    const second = await connection.get();
    expect(second).not.toBe(first);
    await connection.close();
  });
});
