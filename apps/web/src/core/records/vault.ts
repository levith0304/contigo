/**
 * Expediente cifrado (RF-05, RF-06, RF-07, RF-08; RNF-1). Sin React y sin DOM.
 *
 * Une la DEK de la sesión (`core/lock`), el sobre v1 (`core/crypto/record`) y el repositorio de
 * sobres. Decisiones aplicadas (`fase-2-decisiones.md`):
 * - D-07: imágenes JPEG, PNG y WebP de hasta 5 MiB, y enlaces http/https. Sin recomprimir.
 * - Línea de tiempo con descifrado bajo demanda: `listIncidents` descifra SOLO los incidentes.
 *   Cada evidencia se descifra al pedirla con `readEvidence`.
 * - Borrado individual: un incidente se borra junto con sus evidencias, en una transacción.
 * - Sin edición: no hay operación para cambiar los campos de un incidente. Agregar o quitar una
 *   evidencia vuelve a cifrar el incidente (nueva lista de evidencias, IV nuevo).
 *
 * Invariantes:
 * - Todo se cifra ANTES de abrir la transacción (contrato §12.8).
 * - Si la sesión se bloquea durante una operación, no se escribe ni se devuelve nada (`locked`).
 * - Nada de lo que escribió la usuaria sale de aquí en claro hacia IndexedDB, la red o un error.
 */
import { encodeUtf8, randomBytes, type Bytes, type RandomSource } from '../crypto/bytes';
import type { ActiveDek } from '../crypto/credential';
import { openRecord, packEvidence, RecordCryptoError, sealRecord, unpackEvidence } from '../crypto/record';
import { StorageError } from '../storage/errors';
import type { SecureRecordsRepository } from '../storage/secure-records-repository';
import type { SettingsRepository } from '../storage/settings-repository';
import type { EncryptedRecordV1 } from '../storage/types';
import { RecordError } from './errors';
import { createQueue, isObject, isString, optional, parseJson, translate } from './shared';
import { browserPersistApi, ensurePersistence, type PersistApi, type PersistenceStatus } from './persistence';
import {
  checkImage,
  checkOccurredAt,
  checkUrl,
  cleanFileName,
  MAX_DESCRIPTION_CHARS,
  MAX_EVIDENCES_PER_INCIDENT,
  MAX_INCIDENT_JSON_BYTES,
  MAX_PLATFORM_CHARS,
  MAX_USERNAME_CHARS,
  optionalText,
  requiredText,
  type ImageMime,
} from './validation';

// ---------- Entradas y salidas ----------

export interface IncidentInput {
  /** Fecha y hora del incidente. Obligatoria (RF-05). */
  occurredAt: string;
  /** Obligatoria (RF-05). */
  description: string;
  platform?: string;
  aggressor?: { username?: string; link?: string };
}

export type EvidenceInput =
  | { type: 'image'; bytes: Uint8Array; name?: string }
  | { type: 'link'; url: string };

export interface Incident {
  readonly id: string;
  readonly occurredAt: string;
  readonly description: string;
  readonly platform?: string;
  readonly aggressor?: { readonly username?: string; readonly link?: string };
  /** Hora en que se guardó en la app. */
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly evidenceIds: readonly string[];
}

export interface Evidence {
  readonly id: string;
  readonly incidentId: string;
  readonly type: 'image' | 'link';
  readonly addedAt: string;
  readonly mime?: ImageMime;
  readonly sizeBytes?: number;
  /** SHA-256 en hex del archivo original: permite comprobar que no cambió (RF-09). */
  readonly sha256?: string;
  readonly name?: string;
  readonly url?: string;
  /** Bytes originales de la imagen. Solo en memoria; quien los muestra revoca su `Blob`. */
  readonly bytes?: Uint8Array;
}

export interface IncidentListing {
  /** Ordenados por `occurredAt` ascendente; empate por `createdAt` (RF-07). */
  readonly incidents: Incident[];
  /** Registros que no se pudieron descifrar o leer. No se borran. */
  readonly unreadable: number;
  /** Registros de una versión más nueva de la app. */
  readonly needsUpdate: number;
}

export interface SaveResult {
  readonly id: string;
  readonly evidenceIds: readonly string[];
  /** Para decidir el aviso de RF-08 / AC-2.11. */
  readonly persistence: PersistenceStatus;
}

export interface RecordsVault {
  createIncident(input: IncidentInput, evidences?: readonly EvidenceInput[]): Promise<SaveResult>;
  listIncidents(): Promise<IncidentListing>;
  readIncident(id: string): Promise<Incident>;
  readEvidence(id: string): Promise<Evidence>;
  addEvidence(incidentId: string, input: EvidenceInput): Promise<string>;
  removeEvidence(incidentId: string, evidenceId: string): Promise<void>;
  deleteIncident(id: string): Promise<void>;
}

export interface RecordsVaultDeps {
  records: SecureRecordsRepository;
  settings: SettingsRepository;
  /** La DEK vigente, o `null` si está bloqueado (`AccessController.getDek`). */
  getDek: () => ActiveDek | null;
  now?: () => Date;
  newId?: () => string;
  random?: RandomSource;
  /** `null` = el navegador no ofrece la API. Por defecto, `navigator.storage`. */
  persistApi?: PersistApi | null;
}

// ---------- Cargas útiles (dentro del `ct`) ----------

/** JSON de `kind: 'incident'`. `s` = versión de este esquema, independiente del sobre. */
interface IncidentPayloadV1 {
  s: 1;
  occurredAt: string;
  description: string;
  platform?: string;
  aggressor?: { username?: string; link?: string };
  createdAt: string;
  updatedAt: string;
  evidenceIds: string[];
}

/** `meta` de `kind: 'evidence'` (contrato §5). Los bytes van después, fuera del JSON. */
interface EvidenceMetaV1 {
  s: 1;
  incidentId: string;
  type: 'image' | 'link';
  addedAt: string;
  mime?: ImageMime;
  sizeBytes?: number;
  sha256?: string;
  name?: string;
  url?: string;
}

function toIncident(id: string, value: unknown): Incident {
  if (
    !isObject(value) ||
    value.s !== 1 ||
    !isString(value.occurredAt) ||
    !isString(value.description) ||
    !isString(value.createdAt) ||
    !isString(value.updatedAt) ||
    !Array.isArray(value.evidenceIds) ||
    !value.evidenceIds.every(isString) ||
    !optional(value.platform, isString) ||
    !optional(value.aggressor, (a) => isObject(a) && optional(a.username, isString) && optional(a.link, isString))
  ) {
    throw new RecordError('corrupt');
  }
  const payload = value as unknown as IncidentPayloadV1;
  return {
    id,
    occurredAt: payload.occurredAt,
    description: payload.description,
    ...(payload.platform === undefined ? {} : { platform: payload.platform }),
    ...(payload.aggressor === undefined ? {} : { aggressor: payload.aggressor }),
    createdAt: payload.createdAt,
    updatedAt: payload.updatedAt,
    evidenceIds: [...payload.evidenceIds],
  };
}

function toEvidenceMeta(value: unknown): EvidenceMetaV1 {
  if (
    !isObject(value) ||
    value.s !== 1 ||
    !isString(value.incidentId) ||
    (value.type !== 'image' && value.type !== 'link') ||
    !isString(value.addedAt) ||
    !optional(value.mime, isString) ||
    !optional(value.sizeBytes, Number.isInteger) ||
    !optional(value.sha256, isString) ||
    !optional(value.name, isString) ||
    !optional(value.url, isString)
  ) {
    throw new RecordError('corrupt');
  }
  return value as unknown as EvidenceMetaV1;
}

const toHex = (bytes: ArrayBuffer): string =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('');

// ---------- Validación de entradas ----------

function checkIncident(input: IncidentInput): Omit<IncidentPayloadV1, 's' | 'createdAt' | 'updatedAt' | 'evidenceIds'> {
  if (!isObject(input)) throw new RecordError('invalid-input', { field: 'description' });
  const occurredAt = checkOccurredAt(input.occurredAt);
  const description = requiredText(input.description, MAX_DESCRIPTION_CHARS, 'description');
  const platform = optionalText(input.platform, MAX_PLATFORM_CHARS, 'platform');
  const username = optionalText(input.aggressor?.username, MAX_USERNAME_CHARS, 'aggressor.username');
  const rawLink = input.aggressor?.link;
  const link = rawLink === undefined || rawLink.trim() === '' ? undefined : checkUrl(rawLink, 'aggressor.link');
  const aggressor = {
    ...(username === undefined ? {} : { username }),
    ...(link === undefined ? {} : { link }),
  };
  return {
    occurredAt,
    description,
    ...(platform === undefined ? {} : { platform }),
    ...(Object.keys(aggressor).length === 0 ? {} : { aggressor }),
  };
}

type CheckedEvidence =
  | { type: 'image'; bytes: Uint8Array; mime: ImageMime; name: string | undefined }
  | { type: 'link'; url: string };

function checkEvidence(input: EvidenceInput): CheckedEvidence {
  if (!isObject(input)) throw new RecordError('invalid-input', { field: 'evidence.file' });
  if (input.type === 'link') return { type: 'link', url: checkUrl(input.url, 'evidence.url') };
  if (input.type !== 'image' || !(input.bytes instanceof Uint8Array)) {
    throw new RecordError('invalid-input', { field: 'evidence.file' });
  }
  return { type: 'image', bytes: input.bytes, mime: checkImage(input.bytes), name: cleanFileName(input.name) };
}

// ---------- Servicio ----------

export function createRecordsVault(deps: RecordsVaultDeps): RecordsVault {
  const { records, settings, getDek } = deps;
  const now = deps.now ?? (() => new Date());
  const newId = deps.newId ?? (() => crypto.randomUUID());
  const random = deps.random ?? randomBytes;
  const persistApi = deps.persistApi === undefined ? browserPersistApi() : deps.persistApi;

  /** Escrituras de una en una: leer-modificar-escribir un incidente no puede intercalarse. */
  const exclusive = createQueue();

  function requireDek(): ActiveDek {
    const dek = getDek();
    if (dek === null) throw new RecordError('locked');
    return dek;
  }

  /** La DEK cambió o se soltó durante la operación: descartar todo. */
  function assertStillUnlocked(dek: ActiveDek): void {
    if (getDek() !== dek) throw new RecordError('locked');
  }

  async function seal(id: string, kind: 'incident' | 'evidence', dek: ActiveDek, payload: Bytes): Promise<EncryptedRecordV1> {
    try {
      return await sealRecord({ id, kind, dek, payload, random });
    } finally {
      payload.fill(0);
    }
  }

  async function sealIncident(id: string, payload: IncidentPayloadV1, dek: ActiveDek): Promise<EncryptedRecordV1> {
    const json = encodeUtf8(JSON.stringify(payload));
    if (json.byteLength > MAX_INCIDENT_JSON_BYTES) {
      json.fill(0);
      throw new RecordError('too-large', { field: 'incident.size' });
    }
    return seal(id, 'incident', dek, json);
  }

  async function sealEvidence(
    id: string,
    incidentId: string,
    evidence: CheckedEvidence,
    addedAt: string,
    dek: ActiveDek,
  ): Promise<EncryptedRecordV1> {
    let meta: EvidenceMetaV1;
    let file: Uint8Array;
    if (evidence.type === 'link') {
      meta = { s: 1, incidentId, type: 'link', addedAt, url: evidence.url };
      file = new Uint8Array(0);
    } else {
      const sha256 = toHex(await crypto.subtle.digest('SHA-256', new Uint8Array(evidence.bytes)));
      meta = {
        s: 1,
        incidentId,
        type: 'image',
        addedAt,
        mime: evidence.mime,
        sizeBytes: evidence.bytes.byteLength,
        sha256,
        ...(evidence.name === undefined ? {} : { name: evidence.name }),
      };
      file = evidence.bytes;
    }
    const metaBytes = encodeUtf8(JSON.stringify(meta));
    const packed = packEvidence(metaBytes, file);
    metaBytes.fill(0);
    return seal(id, 'evidence', dek, packed);
  }

  async function openIncident(id: string, dek: ActiveDek): Promise<Incident> {
    const record = await records.get(id);
    if (record === undefined || record.kind !== 'incident') throw new RecordError('not-found');
    const plaintext = await openRecord(record, dek);
    try {
      return toIncident(id, parseJson(plaintext));
    } finally {
      plaintext.fill(0);
    }
  }

  function payloadOf(incident: Incident, evidenceIds: string[], updatedAt: string): IncidentPayloadV1 {
    return {
      s: 1,
      occurredAt: incident.occurredAt,
      description: incident.description,
      ...(incident.platform === undefined ? {} : { platform: incident.platform }),
      ...(incident.aggressor === undefined ? {} : { aggressor: { ...incident.aggressor } }),
      createdAt: incident.createdAt,
      updatedAt,
      evidenceIds,
    };
  }

  return {
    createIncident(input, evidences = []) {
      return exclusive(async () => {
        try {
          const fields = checkIncident(input);
          if (evidences.length > MAX_EVIDENCES_PER_INCIDENT) {
            throw new RecordError('too-large', { field: 'evidence.count' });
          }
          const checked = evidences.map(checkEvidence);
          const dek = requireDek();

          const id = newId();
          const at = now().toISOString();
          const evidenceIds = checked.map(() => newId());
          const evidenceRecords: EncryptedRecordV1[] = [];
          for (const [index, evidence] of checked.entries()) {
            evidenceRecords.push(await sealEvidence(evidenceIds[index] as string, id, evidence, at, dek));
          }
          const incident = await sealIncident(
            id,
            { s: 1, ...fields, createdAt: at, updatedAt: at, evidenceIds },
            dek,
          );

          assertStillUnlocked(dek);
          await records.apply({ create: [incident, ...evidenceRecords] });
          const persistence = await ensurePersistence(settings, persistApi);
          return { id, evidenceIds, persistence };
        } catch (error) {
          return translate(error);
        }
      });
    },

    async listIncidents() {
      try {
        const dek = requireDek();
        const { records: envelopes, rejected } = await records.listByKind('incident');
        const incidents: Incident[] = [];
        let unreadable = rejected.filter((item) => item.code === 'record-invalid').length;
        const needsUpdate = rejected.length - unreadable;
        for (const envelope of envelopes) {
          try {
            const plaintext = await openRecord(envelope, dek);
            try {
              incidents.push(toIncident(envelope.id, parseJson(plaintext)));
            } finally {
              plaintext.fill(0);
            }
          } catch {
            unreadable += 1;
          }
        }
        assertStillUnlocked(dek);
        incidents.sort(
          (a, b) =>
            a.occurredAt.localeCompare(b.occurredAt) ||
            a.createdAt.localeCompare(b.createdAt) ||
            a.id.localeCompare(b.id),
        );
        return { incidents, unreadable, needsUpdate };
      } catch (error) {
        return translate(error);
      }
    },

    async readIncident(id) {
      try {
        const dek = requireDek();
        const incident = await openIncident(id, dek);
        assertStillUnlocked(dek);
        return incident;
      } catch (error) {
        return translate(error);
      }
    },

    async readEvidence(id) {
      try {
        const dek = requireDek();
        const record = await records.get(id);
        if (record === undefined || record.kind !== 'evidence') throw new RecordError('not-found');
        const plaintext = await openRecord(record, dek);
        let evidence: Evidence;
        try {
          const { meta, file } = unpackEvidence(plaintext);
          const { s: _schema, ...fields } = toEvidenceMeta(parseJson(meta));
          meta.fill(0);
          evidence = { id, ...fields, ...(fields.type === 'image' ? { bytes: file } : {}) };
        } finally {
          plaintext.fill(0);
        }
        assertStillUnlocked(dek);
        return evidence;
      } catch (error) {
        return translate(error);
      }
    },

    addEvidence(incidentId, input) {
      return exclusive(async () => {
        try {
          const checked = checkEvidence(input);
          const dek = requireDek();
          const incident = await openIncident(incidentId, dek);
          if (incident.evidenceIds.length >= MAX_EVIDENCES_PER_INCIDENT) {
            throw new RecordError('too-large', { field: 'evidence.count' });
          }
          const id = newId();
          const at = now().toISOString();
          const evidence = await sealEvidence(id, incidentId, checked, at, dek);
          const updated = await sealIncident(incidentId, payloadOf(incident, [...incident.evidenceIds, id], at), dek);
          assertStillUnlocked(dek);
          await records.apply({ create: [evidence], replace: [updated] });
          return id;
        } catch (error) {
          return translate(error);
        }
      });
    },

    removeEvidence(incidentId, evidenceId) {
      return exclusive(async () => {
        try {
          const dek = requireDek();
          const incident = await openIncident(incidentId, dek);
          if (!incident.evidenceIds.includes(evidenceId)) throw new RecordError('not-found');
          const remaining = incident.evidenceIds.filter((item) => item !== evidenceId);
          const updated = await sealIncident(incidentId, payloadOf(incident, remaining, now().toISOString()), dek);
          assertStillUnlocked(dek);
          await records.apply({ replace: [updated], remove: [evidenceId] });
        } catch (error) {
          translate(error);
        }
      });
    },

    deleteIncident(id) {
      return exclusive(async () => {
        try {
          const dek = requireDek();
          let evidenceIds: readonly string[] = [];
          try {
            evidenceIds = (await openIncident(id, dek)).evidenceIds;
          } catch (error) {
            // Un incidente dañado se puede borrar igual; sus evidencias no se pueden localizar.
            const corrupt =
              (error instanceof RecordCryptoError && error.code === 'corrupt') ||
              (error instanceof RecordError && error.code === 'corrupt') ||
              (error instanceof StorageError && error.code === 'record-invalid');
            if (!corrupt) throw error;
          }
          assertStillUnlocked(dek);
          await records.apply({ remove: [id, ...evidenceIds] });
        } catch (error) {
          translate(error);
        }
      });
    },
  };
}
