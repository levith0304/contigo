/**
 * Contactos de confianza (RF-13, C-12; `fase-3-decisiones.md`). Sin DOM.
 *
 * - De 0 a 3 contactos. El tope se comprueba con el índice `kind`, que ya es visible en claro
 *   (contrato §4: el número de registros por tipo es una fuga aceptada).
 * - Cada contacto es un sobre cifrado `kind: 'contact'` (relleno de 256 B): nombre y teléfono
 *   nunca quedan en claro.
 * - Teléfono en formato internacional. Un número de 10 dígitos se toma como de México (+52).
 * - Mismas protecciones que el expediente: sin llave no hay operación, y si se bloquea a mitad,
 *   no se escribe ni se devuelve nada.
 */
import { encodeUtf8, randomBytes, type RandomSource } from '../crypto/bytes';
import type { ActiveDek } from '../crypto/credential';
import { openRecord, sealRecord } from '../crypto/record';
import type { SecureRecordsRepository } from '../storage/secure-records-repository';
import { RecordError } from './errors';
import { createQueue, isObject, isString, parseJson, translate, type LockManagerLike } from './shared';
import { cleanText } from './validation';

export const MAX_CONTACTS = 3;
export const MAX_CONTACT_NAME_CHARS = 60;
export const DEFAULT_COUNTRY_CODE = '52';
const E164 = /^\+[1-9]\d{7,14}$/;

export interface ContactInput {
  name: string;
  phone: string;
}

export interface Contact {
  readonly id: string;
  readonly name: string;
  /** E.164: `+` y de 8 a 15 dígitos. */
  readonly phone: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

interface ContactPayloadV1 {
  s: 1;
  name: string;
  phone: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Normaliza a E.164. Acepta espacios, guiones, puntos y paréntesis.
 * - `+…` o `00…`: internacional, de 8 a 15 dígitos.
 * - 10 dígitos: México, se antepone +52 (C-12).
 * - 12 dígitos que empiezan con 52: México con clave de país sin "+".
 * Devuelve `null` si no es un número válido.
 */
export function normalizePhone(input: string): string | null {
  const compact = input.trim().replace(/[\s\-.()]/g, '');
  let digits: string;
  if (compact.startsWith('+')) digits = compact.slice(1);
  else if (compact.startsWith('00')) digits = compact.slice(2);
  else if (/^\d{10}$/.test(compact)) digits = `${DEFAULT_COUNTRY_CODE}${compact}`;
  else if (/^52\d{10}$/.test(compact)) digits = compact;
  else return null;
  if (!/^[1-9]\d{7,14}$/.test(digits)) return null;
  return `+${digits}`;
}

/** `+525512345678` → `+52 55 1234 5678`. Otros países: sin agrupar. */
export function formatPhone(phone: string): string {
  const mexico = /^\+52(\d{2})(\d{4})(\d{4})$/.exec(phone);
  return mexico === null ? phone : `+52 ${mexico[1]} ${mexico[2]} ${mexico[3]}`;
}

function checkContact(input: ContactInput): { name: string; phone: string } {
  if (!isObject(input)) throw new RecordError('invalid-input', { field: 'contact.name' });
  const name = typeof input.name === 'string' ? cleanText(input.name) : undefined;
  if (name === undefined || name.length > MAX_CONTACT_NAME_CHARS) {
    throw new RecordError('invalid-input', { field: 'contact.name' });
  }
  const phone = typeof input.phone === 'string' ? normalizePhone(input.phone) : null;
  if (phone === null) throw new RecordError('invalid-input', { field: 'contact.phone' });
  return { name, phone };
}

function toContact(id: string, value: unknown): Contact {
  if (
    !isObject(value) ||
    value.s !== 1 ||
    !isString(value.name) ||
    !isString(value.phone) ||
    // Revisión de seguridad Fase 3, hallazgo 3: un teléfono mal formado haría fallar "Avisar".
    !E164.test(value.phone) ||
    !isString(value.createdAt) ||
    !isString(value.updatedAt)
  ) {
    throw new RecordError('corrupt');
  }
  return { id, name: value.name, phone: value.phone, createdAt: value.createdAt, updatedAt: value.updatedAt };
}

export interface ContactsBook {
  /** Por orden de alta. `unreadable` = contactos que no se pudieron descifrar (no se borran). */
  list(): Promise<{ contacts: Contact[]; unreadable: number }>;
  add(input: ContactInput): Promise<string>;
  update(id: string, input: ContactInput): Promise<void>;
  remove(id: string): Promise<void>;
}

export interface ContactsBookDeps {
  records: SecureRecordsRepository;
  getDek: () => ActiveDek | null;
  now?: () => Date;
  newId?: () => string;
  random?: RandomSource;
  /** Candado entre pestañas. Por defecto, Web Locks del navegador; `null` lo desactiva (pruebas). */
  locks?: LockManagerLike | null;
}

export function createContactsBook(deps: ContactsBookDeps): ContactsBook {
  const { records, getDek } = deps;
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? (() => crypto.randomUUID());
  const random = deps.random ?? randomBytes;
  const exclusive = deps.locks === undefined ? createQueue() : createQueue(deps.locks);

  function requireDek(): ActiveDek {
    const dek = getDek();
    if (dek === null) throw new RecordError('locked');
    return dek;
  }
  function assertStillUnlocked(dek: ActiveDek): void {
    if (getDek() !== dek) throw new RecordError('locked');
  }
  async function seal(id: string, payload: ContactPayloadV1, dek: ActiveDek) {
    const bytes = encodeUtf8(JSON.stringify(payload));
    try {
      return await sealRecord({ id, kind: 'contact', dek, payload: bytes, random });
    } finally {
      bytes.fill(0);
    }
  }
  async function read(id: string, dek: ActiveDek): Promise<Contact> {
    const record = await records.get(id);
    if (record === undefined || record.kind !== 'contact') throw new RecordError('not-found');
    const plaintext = await openRecord(record, dek);
    try {
      return toContact(id, parseJson(plaintext));
    } finally {
      plaintext.fill(0);
    }
  }

  return {
    async list() {
      try {
        const dek = requireDek();
        const { records: envelopes, rejected } = await records.listByKind('contact');
        const contacts: Contact[] = [];
        let unreadable = rejected.length;
        for (const envelope of envelopes) {
          try {
            const plaintext = await openRecord(envelope, dek);
            try {
              contacts.push(toContact(envelope.id, parseJson(plaintext)));
            } finally {
              plaintext.fill(0);
            }
          } catch {
            unreadable += 1;
          }
        }
        assertStillUnlocked(dek);
        contacts.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
        return { contacts, unreadable };
      } catch (error) {
        return translate(error);
      }
    },

    add(input) {
      return exclusive(async () => {
        try {
          const fields = checkContact(input);
          const dek = requireDek();
          if ((await records.countByKind('contact')) >= MAX_CONTACTS) {
            throw new RecordError('too-large', { field: 'contact.count' });
          }
          const id = newId();
          const at = now().toISOString();
          const record = await seal(id, { s: 1, ...fields, createdAt: at, updatedAt: at }, dek);
          assertStillUnlocked(dek);
          await records.apply({ create: [record] });
          return id;
        } catch (error) {
          return translate(error);
        }
      });
    },

    update(id, input) {
      return exclusive(async () => {
        try {
          const fields = checkContact(input);
          const dek = requireDek();
          const current = await read(id, dek);
          const record = await seal(
            id,
            { s: 1, ...fields, createdAt: current.createdAt, updatedAt: now().toISOString() },
            dek,
          );
          assertStillUnlocked(dek);
          await records.apply({ replace: [record] });
        } catch (error) {
          translate(error);
        }
      });
    },

    remove(id) {
      return exclusive(async () => {
        try {
          const dek = requireDek();
          const record = await records.get(id).catch(() => undefined);
          if (record !== undefined && record.kind !== 'contact') throw new RecordError('not-found');
          assertStillUnlocked(dek);
          await records.apply({ remove: [id] });
        } catch (error) {
          translate(error);
        }
      });
    },
  };
}
