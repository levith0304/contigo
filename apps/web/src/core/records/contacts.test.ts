/** RF-13 / AC-3.5 (parte automática): contactos de confianza cifrados, de 0 a 3. */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ActiveDek } from '../crypto/credential';
import { createCredential } from '../crypto/credential';
import { createCryptoMetaRepository } from '../storage/crypto-meta-repository';
import { openDataDb, type DataDb } from '../storage/db';
import { createSecureRecordsRepository } from '../storage/secure-records-repository';
import { resetIndexedDb } from '../storage/test-fixtures';
import { createContactsBook, formatPhone, normalizePhone, type ContactsBook } from './contacts';

let db: DataDb;
let dek: ActiveDek | null;
let book: ContactsBook;

beforeEach(async () => {
  resetIndexedDb();
  db = await openDataDb();
  const getDb = () => Promise.resolve(db);
  const created = await createCredential(
    { secret: { mode: 'pin', value: '583920' }, confirmation: '583920' },
    { repository: createCryptoMetaRepository(getDb), calibrate: () => Promise.resolve(600_000) },
  );
  if (created.status !== 'created') throw new Error('alta fallida');
  dek = created.dek;
  book = createContactsBook({ records: createSecureRecordsRepository(getDb), getDek: () => dek });
});
afterEach(() => db.close());

describe('teléfono', () => {
  it('10 dígitos se toman como México (+52); acepta espacios, guiones y paréntesis', () => {
    expect(normalizePhone('55 1234 5678')).toBe('+525512345678');
    expect(normalizePhone('(55) 1234-5678')).toBe('+525512345678');
    expect(normalizePhone('525512345678')).toBe('+525512345678');
    expect(normalizePhone('+52 55 1234 5678')).toBe('+525512345678');
    expect(normalizePhone('0034 612 345 678')).toBe('+34612345678');
    expect(normalizePhone('+1 (212) 555-0100')).toBe('+12125550100');
  });

  it('rechaza lo que no es un número de teléfono', () => {
    for (const bad of ['', '12345', '55-1234-567', 'hola', '+0 123 456 789', '+1234567890123456', '911']) {
      expect({ bad, result: normalizePhone(bad) }).toEqual({ bad, result: null });
    }
  });

  it('formato legible para México', () => {
    expect(formatPhone('+525512345678')).toBe('+52 55 1234 5678');
    expect(formatPhone('+34612345678')).toBe('+34612345678');
  });
});

describe('contactos', () => {
  it('agregar, listar en orden, editar (conserva la fecha de alta) y quitar', async () => {
    const a = await book.add({ name: 'Ana Prueba', phone: '55 1111 2222' });
    const b = await book.add({ name: 'Beto Prueba', phone: '+34 612 345 678' });
    expect((await book.list()).contacts.map((c) => [c.name, c.phone])).toEqual([
      ['Ana Prueba', '+525511112222'],
      ['Beto Prueba', '+34612345678'],
    ]);

    const before = (await book.list()).contacts[0]!;
    await book.update(a, { name: 'Ana Editada', phone: '55 3333 4444' });
    const after = (await book.list()).contacts.find((c) => c.id === a)!;
    expect(after).toMatchObject({ name: 'Ana Editada', phone: '+525533334444', createdAt: before.createdAt });

    await book.remove(b);
    expect((await book.list()).contacts.map((c) => c.id)).toEqual([a]);
  });

  it('se permite 0 y hasta 3; el cuarto se rechaza y no se escribe', async () => {
    expect((await book.list()).contacts).toEqual([]);
    for (const n of [1, 2, 3]) await book.add({ name: `Persona ${n}`, phone: `55 0000 000${n}` });
    await expect(book.add({ name: 'Cuarta', phone: '55 0000 0004' })).rejects.toMatchObject({
      code: 'too-large',
      field: 'contact.count',
    });
    expect(await db.count('secure_records')).toBe(3);
  });

  it('nombre y teléfono obligatorios y válidos', async () => {
    await expect(book.add({ name: '  ', phone: '5511112222' })).rejects.toMatchObject({ field: 'contact.name' });
    await expect(book.add({ name: 'x'.repeat(61), phone: '5511112222' })).rejects.toMatchObject({ field: 'contact.name' });
    await expect(book.add({ name: 'Ana', phone: '123' })).rejects.toMatchObject({ field: 'contact.phone' });
    expect(await db.count('secure_records')).toBe(0);
  });

  it('cifrados: ni el nombre ni el teléfono aparecen en claro en ningún almacén', async () => {
    await book.add({ name: 'NOMBRE-SECRETO-ZQ', phone: '55 9876 5432' });
    const needles = ['NOMBRE-SECRETO-ZQ', '9876', '5432', '+52'];
    const seen: string[] = [];
    for (const name of Array.from(db.objectStoreNames)) {
      for (const value of await (db as unknown as { getAll(s: string): Promise<unknown[]> }).getAll(name)) {
        const walk = (node: unknown): void => {
          if (typeof node === 'string' || typeof node === 'number') seen.push(String(node));
          else if (node instanceof Uint8Array || node instanceof ArrayBuffer) {
            seen.push(new TextDecoder('latin1').decode(node instanceof Uint8Array ? node : new Uint8Array(node)));
          } else if (typeof node === 'object' && node !== null && !(node instanceof CryptoKey)) {
            for (const [key, child] of Object.entries(node)) {
              seen.push(key);
              walk(child);
            }
          }
        };
        walk(value);
      }
    }
    for (const needle of needles) expect({ needle, found: seen.some((s) => s.includes(needle)) }).toEqual({ needle, found: false });
    const [record] = await db.getAll('secure_records');
    expect(record).toMatchObject({ kind: 'contact' });
    expect(Object.keys(record!).sort()).toEqual(['ct', 'id', 'iv', 'kid', 'kind', 'v']);
  });

  it('con el expediente bloqueado no lista ni escribe', async () => {
    await book.add({ name: 'Ana', phone: '5511112222' });
    dek = null;
    await expect(book.list()).rejects.toMatchObject({ code: 'locked' });
    await expect(book.add({ name: 'Beto', phone: '5511113333' })).rejects.toMatchObject({ code: 'locked' });
    expect(await db.count('secure_records')).toBe(1);
  });
});

describe('revisión de seguridad Fase 3, hallazgo 3', () => {
  it('un contacto guardado con un teléfono mal formado cuenta como ilegible y no rompe la lista', async () => {
    await book.add({ name: 'Bien', phone: '5511112222' });
    const { sealRecord } = await import('../crypto/record');
    const bad = await sealRecord({
      id: '0f8fad5b-d9cb-469f-a165-70867728950e',
      kind: 'contact',
      dek: dek!,
      payload: new TextEncoder().encode(
        JSON.stringify({ s: 1, name: 'Mal', phone: '123', createdAt: '2000-01-01', updatedAt: '2000-01-01' }),
      ),
    });
    await createSecureRecordsRepository(() => Promise.resolve(db)).apply({ create: [bad] });
    const result = await book.list();
    expect(result.contacts.map((contact) => contact.name)).toEqual(['Bien']);
    expect(result.unreadable).toBe(1);
  });
});

describe('revisión de seguridad Fase 3, hallazgo 2: dos pestañas a la vez', () => {
  /** Dos "pestañas": dos libretas sobre la misma base, cada una con su propia cola. */
  /** `undefined`: los Web Locks del entorno. `null`: sin candado entre pestañas. */
  function twoTabs(locks: null | undefined) {
    const deps = {
      records: createSecureRecordsRepository(() => Promise.resolve(db)),
      getDek: () => dek,
      ...(locks === undefined ? {} : { locks }),
    };
    return [createContactsBook(deps), createContactsBook(deps)] as const;
  }

  it('SIN candado entre pestañas, la carrera permite un cuarto contacto (el problema)', async () => {
    const [tabA, tabB] = twoTabs(null);
    await tabA.add({ name: 'Uno', phone: '5511110001' });
    await tabA.add({ name: 'Dos', phone: '5511110002' });
    await Promise.allSettled([
      tabA.add({ name: 'Tres-A', phone: '5511110003' }),
      tabB.add({ name: 'Tres-B', phone: '5511110004' }),
    ]);
    expect(await db.count('secure_records')).toBe(4);
  });

  it('CON Web Locks (los del entorno), solo una de las dos lo consigue', async () => {
    const locks = (globalThis.navigator as { locks?: unknown }).locks;
    expect(locks).toBeDefined();
    const [tabA, tabB] = twoTabs(undefined);
    await tabA.add({ name: 'Uno', phone: '5511110001' });
    await tabA.add({ name: 'Dos', phone: '5511110002' });
    const results = await Promise.allSettled([
      tabA.add({ name: 'Tres-A', phone: '5511110003' }),
      tabB.add({ name: 'Tres-B', phone: '5511110004' }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await db.count('secure_records')).toBe(3);
  });
});
