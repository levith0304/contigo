/**
 * Repositorio de `secure_records` (RF-05, RF-06, RF-08; `encrypted-record-format.md` §4 y §12,
 * `indexeddb-schema.md` §2.2). Guarda sobres OPACOS: no cifra ni descifra.
 *
 * Reglas:
 * - Solo los campos `id`, `kind`, `v`, `kid`, `iv` y `ct`. Cualquier otro campo se rechaza al
 *   escribir y al leer: así nunca se cuela una fecha, un título o un tipo MIME en claro.
 * - Las escrituras compuestas (incidente + evidencias, borrar en cascada) van en UNA transacción.
 *   El cifrado ya ocurrió antes: dentro de la transacción solo se espera a IndexedDB.
 * - Un registro con `v` mayor al conocido no se toca ni se borra (`record-unsupported`).
 */
import { isArrayBuffer } from '../crypto/bytes';
import type { DbSource } from './db';
import { StorageError } from './errors';
import { commit } from './transaction';
import type { EncryptedRecordV1, SecureKind } from './types';

const ALLOWED_FIELDS = new Set(['id', 'kind', 'v', 'kid', 'iv', 'ct']);
const KINDS = new Set<SecureKind>(['incident', 'evidence', 'contact', 'draft']);
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const KNOWN_VERSION = 1;
const IV_BYTES = 12;
const MIN_CT_BYTES = 20;
const MAX_CT_BYTES = 16 * 1024 * 1024 + 4096 + 20;

const invalid = (detail: string): StorageError => new StorageError('record-invalid', { detail });

/** Valida la forma del sobre. No revela valores en el mensaje: solo el nombre del campo. */
export function assertEnvelope(value: unknown): asserts value is EncryptedRecordV1 {
  if (typeof value !== 'object' || value === null) throw invalid('registro');
  for (const field of Object.keys(value)) {
    if (!ALLOWED_FIELDS.has(field)) throw invalid('campo no permitido');
  }
  const record = value as Record<string, unknown>;
  if (typeof record.id !== 'string' || !UUID_V4.test(record.id)) throw invalid('id');
  if (typeof record.kind !== 'string' || !KINDS.has(record.kind as SecureKind)) throw invalid('kind');
  if (!Number.isInteger(record.v) || (record.v as number) < 1) throw invalid('v');
  if ((record.v as number) > KNOWN_VERSION) {
    throw new StorageError('record-unsupported', { detail: 'v' });
  }
  if (!Number.isInteger(record.kid) || (record.kid as number) < 1) throw invalid('kid');
  if (!(record.iv instanceof Uint8Array) || record.iv.byteLength !== IV_BYTES) throw invalid('iv');
  if (!isArrayBuffer(record.ct) || record.ct.byteLength < MIN_CT_BYTES || record.ct.byteLength > MAX_CT_BYTES) {
    throw invalid('ct');
  }
}

export interface RecordChanges {
  /** Registros nuevos. Si ya existe uno con ese `id`, rechaza (`record-exists`) y no escribe nada. */
  readonly create?: readonly EncryptedRecordV1[];
  /** Reescrituras de registros que DEBEN existir (`record-missing` si no). */
  readonly replace?: readonly EncryptedRecordV1[];
  /** Ids a borrar. Borrar uno que ya no existe no es error. */
  readonly remove?: readonly string[];
}

export interface KindListing {
  readonly records: EncryptedRecordV1[];
  /** Registros que no cumplen el contrato. Se informan, no se borran. */
  readonly rejected: Array<{ id: string; code: 'record-invalid' | 'record-unsupported' }>;
}

export interface SecureRecordsRepository {
  /** Aplica todos los cambios en una sola transacción: o todos, o ninguno. */
  apply(changes: RecordChanges): Promise<void>;
  /** `undefined` si no existe. Rechaza si el registro no cumple el contrato. */
  get(id: string): Promise<EncryptedRecordV1 | undefined>;
  /** Usa el índice `kind`: no lee registros de otros tipos. */
  listByKind(kind: SecureKind): Promise<KindListing>;
  countByKind(kind: SecureKind): Promise<number>;
}

export function createSecureRecordsRepository(getDb: DbSource): SecureRecordsRepository {
  return {
    async apply({ create = [], replace = [], remove = [] }) {
      for (const record of [...create, ...replace]) assertEnvelope(record);
      const ids = [...create, ...replace].map((record) => record.id);
      if (new Set(ids).size !== ids.length || ids.some((id) => remove.includes(id))) {
        throw invalid('cambios repetidos');
      }
      if (create.length + replace.length + remove.length === 0) return;

      const db = await getDb();
      const transaction = db.transaction('secure_records', 'readwrite', { durability: 'strict' });
      const store = transaction.objectStore('secure_records');
      await commit(transaction, async () => {
        for (const record of replace) {
          if ((await store.getKey(record.id)) === undefined) throw new StorageError('record-missing');
        }
        for (const record of create) {
          if ((await store.getKey(record.id)) !== undefined) throw new StorageError('record-exists');
        }
        for (const record of create) await store.add(record);
        for (const record of replace) await store.put(record);
        for (const id of remove) await store.delete(id);
      });
    },

    async get(id) {
      const db = await getDb();
      const value: unknown = await db.get('secure_records', id);
      if (value === undefined) return undefined;
      assertEnvelope(value);
      return value;
    },

    async listByKind(kind) {
      const db = await getDb();
      const values: unknown[] = await db.getAllFromIndex('secure_records', 'kind', kind);
      const records: EncryptedRecordV1[] = [];
      const rejected: KindListing['rejected'] = [];
      for (const value of values) {
        try {
          assertEnvelope(value);
          records.push(value);
        } catch (error) {
          const id = typeof value === 'object' && value !== null && 'id' in value ? String(value.id) : '';
          rejected.push({
            id,
            code: error instanceof StorageError && error.code === 'record-unsupported' ? 'record-unsupported' : 'record-invalid',
          });
        }
      }
      return { records, rejected };
    },

    async countByKind(kind) {
      const db = await getDb();
      return db.countFromIndex('secure_records', 'kind', kind);
    },
  };
}
