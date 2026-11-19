import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContentManifest } from './content-manifest';
import { createContentRepository, type ContentRepository } from './content-repository';
import { openDataDb, type DataDb } from './db';
import { makeManifest, resetIndexedDb } from './test-fixtures';

const HASH_A = 'a'.repeat(64);
const HASH_B = 'b'.repeat(64);
const FIXED_NOW = new Date('2000-01-02T03:04:05.000Z');

let db: DataDb;
let repository: ContentRepository;

beforeEach(async () => {
  resetIndexedDb();
  db = await openDataDb();
  repository = createContentRepository(() => Promise.resolve(db), () => FIXED_NOW);
});

afterEach(() => {
  vi.restoreAllMocks();
  db.close();
});

async function install(version: number, sha256: string): Promise<void> {
  await repository.savePending({ manifest: makeManifest(version), sha256 });
  await repository.activatePending({ version, sha256 });
}

describe('lectura', () => {
  it('vacío: sin active ni pending', async () => {
    await expect(repository.readActive()).resolves.toBeUndefined();
    await expect(repository.readPending()).resolves.toBeUndefined();
  });

  it('un active dañado se ignora para usar la línea base, y no se borra', async () => {
    const damaged = { key: 'active', version: 1, schemaVersion: 1, installedAt: 'x', manifest: { version: 1 } };
    await db.put('content', damaged as never);

    await expect(repository.readActive()).resolves.toBeUndefined();
    expect(await db.get('content', 'active')).toEqual(damaged);
  });
});

describe('savePending', () => {
  it('guarda el paquete sin afectar a active', async () => {
    await install(1, HASH_A);
    const before = await repository.readActive();

    const saved = await repository.savePending({ manifest: makeManifest(2), sha256: HASH_B });

    expect(saved).toMatchObject({ key: 'pending', version: 2, schemaVersion: 1, sha256: HASH_B });
    expect(saved.installedAt).toBe(FIXED_NOW.toISOString());
    expect(await repository.readActive()).toEqual(before);
    expect(await repository.readPending()).toEqual(saved);
  });

  it('funciona sin sha256 y conserva los datos de las guías y del directorio', async () => {
    await repository.savePending({ manifest: makeManifest(1) });
    const pending = await repository.readPending();

    expect(pending).not.toHaveProperty('sha256');
    expect(pending?.manifest.modules).toEqual([]);
    expect(pending?.manifest.reportFormats).toEqual([]);
    expect(pending?.manifest.guides[0]).toMatchObject({ key: 'g1', reviewStatus: 'pending', reviewedAt: null });
    expect(pending?.manifest.helpDirectory.map((line) => [line.phone, line.source, line.lastVerifiedAt])).toEqual([
      ['55 5533 5533', null, null],
      ['088', null, null],
    ]);
  });

  it('rechaza un manifiesto inválido o un hash mal formado sin escribir', async () => {
    const invalid = { ...makeManifest(1), guides: [] } as ContentManifest;
    await expect(repository.savePending({ manifest: invalid })).rejects.toMatchObject({ code: 'content-invalid' });
    await expect(repository.savePending({ manifest: makeManifest(1), sha256: 'ABC' })).rejects.toMatchObject({
      code: 'content-invalid',
    });
    expect(await db.count('content')).toBe(0);
  });

  it('rechaza un schemaVersion mayor y conserva el contenido anterior', async () => {
    await install(1, HASH_A);
    const before = await repository.readActive();
    const newer = { ...makeManifest(2), schemaVersion: 2 };

    await expect(repository.savePending({ manifest: newer })).rejects.toMatchObject({
      code: 'content-schema-unsupported',
    });
    expect(await repository.readActive()).toEqual(before);
    await expect(repository.readPending()).resolves.toBeUndefined();
  });
});

describe('activatePending (instalación atómica)', () => {
  it('pasa pending a active y lo borra', async () => {
    await repository.savePending({ manifest: makeManifest(1), sha256: HASH_A });

    const installed = await repository.activatePending({ version: 1, sha256: HASH_A });

    expect(installed).toMatchObject({ key: 'active', version: 1, sha256: HASH_A });
    expect(await repository.readActive()).toEqual(installed);
    await expect(repository.readPending()).resolves.toBeUndefined();
    expect(await db.getAllKeys('content')).toEqual(['active']);
  });

  it('actualiza de una versión a otra', async () => {
    await install(1, HASH_A);
    await install(2, HASH_B);
    await expect(repository.readActive()).resolves.toMatchObject({ version: 2, sha256: HASH_B });
    expect(await db.count('content')).toBe(1);
  });

  it('si falla el borrado de pending, se revierte también la copia a active', async () => {
    await install(1, HASH_A);
    const before = await repository.readActive();
    await repository.savePending({ manifest: makeManifest(2), sha256: HASH_B });
    const pendingBefore = await repository.readPending();

    vi.spyOn(IDBObjectStore.prototype, 'delete').mockImplementation(() => {
      throw new DOMException('fallo simulado', 'UnknownError');
    });
    await expect(repository.activatePending({ version: 2, sha256: HASH_B })).rejects.toMatchObject({
      code: 'write-failed',
    });
    vi.restoreAllMocks();

    expect(await repository.readActive()).toEqual(before);
    expect(await repository.readPending()).toEqual(pendingBefore);
  });

  it('si falla la copia por cuota, informa quota-exceeded y no cambia nada', async () => {
    await install(1, HASH_A);
    const before = await repository.readActive();
    await repository.savePending({ manifest: makeManifest(2), sha256: HASH_B });

    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
      throw new DOMException('fallo simulado', 'QuotaExceededError');
    });
    await expect(repository.activatePending({ version: 2, sha256: HASH_B })).rejects.toMatchObject({
      code: 'quota-exceeded',
    });
    vi.restoreAllMocks();

    expect(await repository.readActive()).toEqual(before);
    await expect(repository.readPending()).resolves.toMatchObject({ version: 2 });
  });

  it('rechaza si no hay pending', async () => {
    await expect(repository.activatePending({ version: 1 })).rejects.toMatchObject({
      code: 'content-pending-missing',
    });
  });

  it('rechaza si pending ya no es el paquete verificado y conserva lo anterior', async () => {
    await install(1, HASH_A);
    await repository.savePending({ manifest: makeManifest(2), sha256: HASH_B });

    await expect(repository.activatePending({ version: 2, sha256: HASH_A })).rejects.toMatchObject({
      code: 'content-pending-mismatch',
    });
    await expect(repository.activatePending({ version: 3, sha256: HASH_B })).rejects.toMatchObject({
      code: 'content-pending-mismatch',
    });
    await expect(repository.readActive()).resolves.toMatchObject({ version: 1, sha256: HASH_A });
  });

  it('no permite retroceder ni reinstalar la misma versión', async () => {
    await install(2, HASH_A);

    await repository.savePending({ manifest: makeManifest(1), sha256: HASH_B });
    await expect(repository.activatePending({ version: 1, sha256: HASH_B })).rejects.toMatchObject({
      code: 'content-not-newer',
    });
    await repository.savePending({ manifest: makeManifest(2), sha256: HASH_B });
    await expect(repository.activatePending({ version: 2, sha256: HASH_B })).rejects.toMatchObject({
      code: 'content-not-newer',
    });
    await expect(repository.readActive()).resolves.toMatchObject({ version: 2, sha256: HASH_A });
  });

  it('rechaza un pending dañado y conserva active', async () => {
    await install(1, HASH_A);
    const before = await repository.readActive();
    const damaged = { key: 'pending', version: 2, schemaVersion: 1, installedAt: 'x', manifest: makeManifest(2) };
    (damaged.manifest as { guides: unknown }).guides = 'no es un arreglo';
    await db.put('content', damaged as never);

    await expect(repository.activatePending({ version: 2 })).rejects.toMatchObject({ code: 'content-invalid' });
    expect(await repository.readActive()).toEqual(before);
  });
});

describe('discardPending', () => {
  it('borra solo pending', async () => {
    await install(1, HASH_A);
    await repository.savePending({ manifest: makeManifest(2) });

    await repository.discardPending();

    await expect(repository.readPending()).resolves.toBeUndefined();
    await expect(repository.readActive()).resolves.toMatchObject({ version: 1 });
  });
});
