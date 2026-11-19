/** API pública de `core/records`: el expediente cifrado (RF-05 a RF-08), contactos (RF-13) y aviso (RF-14). Sin React. */
export { alertLinks, DEFAULT_ALERT_MESSAGE, MAX_ALERT_CHARS, type AlertLinks } from './alert-message';
export {
  createContactsBook,
  formatPhone,
  MAX_CONTACT_NAME_CHARS,
  MAX_CONTACTS,
  normalizePhone,
  type Contact,
  type ContactInput,
  type ContactsBook,
} from './contacts';
export { RecordError, type DetectedFormat, type RecordErrorCode, type RecordField } from './errors';
export {
  browserPersistApi,
  ensurePersistence,
  readPersistence,
  type PersistApi,
  type PersistenceStatus,
} from './persistence';
export {
  checkImage,
  checkUrl,
  detectFormat,
  MAX_DESCRIPTION_CHARS,
  MAX_EVIDENCES_PER_INCIDENT,
  MAX_IMAGE_BYTES,
  MAX_URL_CHARS,
  type ImageMime,
} from './validation';
export {
  createRecordsVault,
  type Evidence,
  type EvidenceInput,
  type Incident,
  type IncidentInput,
  type IncidentListing,
  type RecordsVault,
  type RecordsVaultDeps,
  type SaveResult,
} from './vault';
