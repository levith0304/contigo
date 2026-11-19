/** Repositorio de sobres opacos (`encrypted-record-format.md` §4 y §12). */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDataDb, type DataDb } from './db';
import { StorageError } from './errors';
import { createSecureRecordsRepository, type SecureRecordsRepository } from './secure-records-repository';
import { resetIndexedDb } from './test-fixtures';
import type { EncryptedRecordV1 } from './types';

const ID_A = '123e4567-e89b-42d3-a456-426614174000';
const ID_B = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const ID_C = '0f8fad5b-d9cb-469f-a165-70867728950e';

const envelope = (id: string, kind: EncryptedRecordV1['kind'] = 'incident', fill = 2): EncryptedRecordV1 => ({
  id,
  kind,
  v: 1,
  kid: 1,
  iv: new Uint8Array(12).fill(1),
  ct: new Uint8Array(272).fill(fill).buffer,
});

let db: DataDb;
let repo: SecureRecordsRepository;
type Raw = { put(store: string, value: unknown): Promise<unknown> };

beforeEach(async () => {
  resetIndexedDb();
  db = await openDataDb();
  repo = createSecureRecordsRepository(() => Promise.resolve(db));
});
afterEach(() => db.close());

describe('forma del sobre', () => {
  it('rechaza al escribir cualquier campo en claro fuera del contrato', async () => {
    for (const extra of [{ occurredAt: '2026-01-01' }, { mime: 'image/png' }, { title: 'x' }, { size: 10 }]) {
      await expect(repo.apply({ create: [{ ...envelope(ID_A), ...extra } as EncryptedRecordV1] })).rejects.toMatchObject({
        code: 'record-invalid',
      });
    }
    expect(await db.count('secure_records')).toBe(0);
  });

  it('rechaza id que no es UUIDv4, kind desconocido, iv de otro tamaño y ct fuera de cotas', async () => {
    const bad: Array<Partial<EncryptedRecordV1> & Record<string, unknown>> = [
      { id: 'abc' },
      { id: ID_A.toUpperCase() },
      { kind: 'nota' as never },
      { kid: 0 },
      { iv: new Uint8Array(16) },
      { ct: new Uint8Array(10).buffer },
      { ct: new Uint8Array(272) as never },
    ];
    for (const change of bad) {
      await expect(repo.apply({ create: [{ ...envelope(ID_A), ...change } as EncryptedRecordV1] })).rejects.toBeInstanceOf(
        StorageError,
      );
    }
    expect(await db.count('secure_records')).toBe(0);
  });

  it('al leer, un registro con un campo extra se informa como inválido y no se borra', async () => {
    await (db as unknown as Raw).put('secure_records', { ...envelope(ID_A), occurredAt: '2026-01-01' });
    await expect(repo.get(ID_A)).rejects.toMatchObject({ code: 'record-invalid' });
    await expect(repo.listByKind('incident')).resolves.toMatchObject({
      records: [],
      rejected: [{ id: ID_A, code: 'record-invalid' }],
    });
    expect(await db.count('secure_records')).toBe(1);
  });

  it('un registro de versión futura (v = 2) se informa como no soportado y no se toca', async () => {
    const future = { ...envelope(ID_A), v: 2 };
    await (db as unknown as Raw).put('secure_records', future);
    await expect(repo.get(ID_A)).rejects.toMatchObject({ code: 'record-unsupported' });
    await expect(repo.listByKind('incident')).resolves.toMatchObject({
      rejected: [{ id: ID_A, code: 'record-unsupported' }],
    });
    expect(await db.get('secure_records', ID_A)).toEqual(future);
  });
});

describe('escrituras atómicas', () => {
  it('create nunca sobrescribe: si un id existe, no se escribe ninguno de los cambios', async () => {
    await repo.apply({ create: [envelope(ID_A, 'incident', 2)] });
    await expect(
      repo.apply({ create: [envelope(ID_B, 'evidence'), envelope(ID_A, 'incident', 9)] }),
    ).rejects.toMatchObject({ code: 'record-exists' });
    expect(await db.count('secure_records')).toBe(1);
    expect(new Uint8Array((await repo.get(ID_A))?.ct ?? new ArrayBuffer(0))[0]).toBe(2);
  });

  it('replace exige que el registro exista; si no, nada cambia', async () => {
    await repo.apply({ create: [envelope(ID_A)] });
    await expect(
      repo.apply({ replace: [envelope(ID_B)], remove: [ID_A] }),
    ).rejects.toMatchObject({ code: 'record-missing' });
    expect(await db.count('secure_records')).toBe(1);
  });

  it('crear, reemplazar y borrar en una sola llamada', async () => {
    await repo.apply({ create: [envelope(ID_A, 'incident', 2), envelope(ID_B, 'evidence')] });
    await repo.apply({ create: [envelope(ID_C, 'evidence')], replace: [envelope(ID_A, 'incident', 5)], remove: [ID_B] });
    expect((await db.getAllKeys('secure_records')).sort()).toEqual([ID_A, ID_C].sort());
    expect(new Uint8Array((await repo.get(ID_A))?.ct ?? new ArrayBuffer(0))[0]).toBe(5);
  });

  it('rechaza un mismo id repetido dentro de los cambios', async () => {
    await expect(repo.apply({ create: [envelope(ID_A)], remove: [ID_A] })).rejects.toMatchObject({
      code: 'record-invalid',
    });
  });
});

describe('índice kind', () => {
  it('lista y cuenta solo el tipo pedido', async () => {
    await repo.apply({ create: [envelope(ID_A, 'incident'), envelope(ID_B, 'evidence'), envelope(ID_C, 'evidence')] });
    expect((await repo.listByKind('incident')).records.map((record) => record.id)).toEqual([ID_A]);
    expect(await repo.countByKind('evidence')).toBe(2);
  });
});
