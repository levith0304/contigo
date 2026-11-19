/**
 * Tipos de los registros de la versión 1 de IndexedDB.
 *
 * Contratos: `docs/architecture/contracts/indexeddb-schema.md` (sección "Fase 1")
 * y `encrypted-record-format.md` §7. `fase-1-decisiones.md` prevalece sobre ambos.
 */
import type { DBSchema } from 'idb';
import type { ContentManifest } from './content-manifest';

/** Estado de intentos fallidos. Fechas en ms epoch. La política (`f(fails)`) es de `core/lock`. */
export interface LockoutState {
  fails: number;
  locked_until: number;
  last_attempt: number;
}

export interface WrappedDek {
  /** 1: solo KEK. 2: KEK dentro de DK. */
  layers: 1 | 2;
  /** 12 bytes. */
  iv: Uint8Array;
  /** 48 bytes si `layers = 1`; 76 bytes si `layers = 2`. */
  ct: ArrayBuffer;
}

export interface DekEntry {
  kid: number;
  state: 'active' | 'retiring';
  wrapped: WrappedDek;
}

/** Par de sello. No se genera en la Fase 1; existe en el tipo porque el contrato lo reserva. */
export interface SealRecord {
  v: 1;
  kid: number;
  pub: Uint8Array;
  priv: { iv: Uint8Array; ct: ArrayBuffer };
}

/** Registro único de `crypto_meta`, según `encrypted-record-format.md` §7. */
export interface CryptoMetaV1 {
  id: 'main';
  schema: 1;
  auth: { mode: 'pin' | 'passphrase' };
  kdf: {
    alg: 'PBKDF2-HMAC-SHA256';
    iter: number;
    salt: Uint8Array;
    hkdf_info: 'contigo/v1/kek';
  };
  deks: DekEntry[];
  /** CryptoKey no extraíble. Se guarda por clonación estructurada, nunca como JSON. */
  dk: CryptoKey | null;
  seal: SealRecord | null;
  recovery: null;
  lockout: LockoutState;
  policy: {
    autolock_idle_ms: number;
    autolock_hidden_ms: number;
    /** D-01: siempre `'data'`. El contrato reserva `'all'`, pero esa decisión ya está cerrada. */
    lock_scope: 'data';
  };
  enc_count: number;
}

/** Lo que la Fase 1 puede escribir: `seal` vale `null` (`fase-1-decisiones.md`, "Hueco reservado"). */
export type CryptoMetaWritable = Omit<CryptoMetaV1, 'seal'> & { seal: null };

/** `replace` nunca toca `lockout`: se actualiza solo con `updateLockout`. */
export type CryptoMetaReplacement = Omit<CryptoMetaWritable, 'lockout'>;

export type ContentSlot = 'active' | 'pending';

export interface InstalledContent {
  key: ContentSlot;
  /** Igual a `manifest.version`. Solo versiones descargadas: siempre 1 o mayor. */
  version: number;
  /** Igual a `manifest.schemaVersion`. */
  schemaVersion: number;
  installedAt: string;
  /** Hex en minúsculas del manifiesto, si viene de una publicación. */
  sha256?: string;
  manifest: ContentManifest;
}

/** Tipos de registro cifrado (`encrypted-record-format.md` §4). `contact` y `draft` llegan después. */
export type SecureKind = 'incident' | 'evidence' | 'contact' | 'draft';

/**
 * Sobre de `secure_records` (contrato §4, CERRADO). Son los ÚNICOS campos permitidos: nada de
 * fechas, títulos, tamaños ni tipos MIME en claro. El repositorio rechaza cualquier otro campo.
 */
export interface EncryptedRecordV1 {
  /** UUIDv4 canónico en minúsculas. */
  id: string;
  kind: SecureKind;
  v: 1;
  /** Versión de la DEK que cifró el registro (`crypto_meta.deks[].kid`). */
  kid: number;
  /** 12 bytes aleatorios, nuevos en cada cifrado. */
  iv: Uint8Array;
  /** Texto cifrado más la etiqueta de 16 bytes. */
  ct: ArrayBuffer;
}

/**
 * Estado del almacenamiento persistente (`indexeddb-schema.md` §3.1 y §5; RF-08, AC-2.11).
 * En claro a propósito: no contiene datos del caso.
 *
 * SIN FECHAS (revisión de seguridad de la Fase 2, hallazgo 3): una marca de tiempo en claro diría
 * a quien copie la base cuándo se guardó el primer registro. Solo indicadores.
 */
export interface StorageSettings {
  key: 'storage';
  /** Ya se llamó a `persist()`. Se pide una sola vez. */
  persistRequested?: boolean;
  /** Ausente: aún no se pidió. `'unsupported'`: el navegador no ofrece la API. */
  persistGranted?: boolean | 'unsupported';
}

export type SettingsRecord = StorageSettings;

/**
 * Progreso de una lección (RF-22; `indexeddb-schema.md` §3.2). En claro, con claves opacas.
 *
 * SIN FECHAS, igual que `StorageSettings` (hallazgo 3 de la revisión de la Fase 2): el contrato
 * proponía `completedAt` y `updatedAt`, pero en claro dirían cuándo se estudió cada tema. Se
 * guarda solo `completed`. Si el respaldo de la Fase 6 necesita una fecha, se pone al sincronizar.
 */
export interface AcademyProgress {
  lessonKey: string;
  moduleKey: string;
  /** Claves de las secciones vistas, sin repetir. */
  sectionsRead: string[];
  /** Solo `true` si se vieron TODAS las secciones (RF-22). Una vez leída, queda leída. */
  completed: boolean;
}

/** Mejor resultado de la evaluación de un módulo (RF-21; §3.3). Sin fechas, por el mismo motivo. */
export interface QuizResult {
  moduleKey: string;
  bestCorrect: number;
  bestTotal: number;
  /** Entero 0-100: `round(100 * bestCorrect / bestTotal)`. */
  bestScorePct: number;
  /** Aprobó alguna vez (D-13: 70 %, reintentos ilimitados). */
  passed: boolean;
  attempts: number;
  /** Versión del contenido con que se respondió el mejor intento. */
  contentVersion: number;
}

export type CoinKind = 'earn_lesson_first' | 'earn_lesson_repeat' | 'earn_quiz_first' | 'earn_quiz_repeat' | 'spend_format';

/**
 * Asiento del libro de monedas (RF-25, RF-27, RNF-4; `indexeddb-schema.md` §3.4 y §12).
 * Solo se agrega, nunca se cambia ni se borra. Saldo = suma de `amount`.
 *
 * Cambios frente al contrato §3.4 (`fase-5-decisiones.md`):
 * - `occurredOn` (solo el día, `AAAA-MM-DD` en hora de Ciudad de México) en lugar de `occurredAt`:
 *   el tope diario y el historial necesitan el día; la hora no hace falta (menos datos en claro).
 * - Cadena de hashes (AC-5.3): `seq` consecutivo desde 1, `prevHash` (huella del asiento anterior)
 *   y `hash` = SHA-256 del asiento. Detecta alteraciones; no las impide (C-07).
 */
export interface CoinEntry {
  /** UUIDv4 del cliente: idempotencia y fusión con el servidor (RF-31). */
  entryId: string;
  seq: number;
  kind: CoinKind;
  /** Entero: positivo al ganar, negativo al gastar. */
  amount: number;
  /** Clave opaca de lección (`m1-l1`), módulo (`m1`) o formato (`f1`). */
  refKey: string;
  occurredOn: string;
  prevHash: string;
  hash: string;
  /** `${kind}:${refKey}` SOLO en `earn_*_first` y `spend_format`: índice único parcial (§3.4). */
  uniq?: string;
}

/** Formato desbloqueado (RF-26, RF-27; §3.5). Apunta a su asiento de gasto. */
export interface UnlockedFormat {
  formatKey: string;
  ledgerEntryId: string;
}

/**
 * Esquema de la versión 4. Al subir de versión se agrega aquí el almacén nuevo, junto con su
 * paso en `migrations.ts`.
 */
export interface DataDbSchema extends DBSchema {
  crypto_meta: { key: 'main'; value: CryptoMetaV1 };
  content: { key: ContentSlot; value: InstalledContent };
  /** Único índice permitido: `kind` (contrato §4). */
  secure_records: { key: string; value: EncryptedRecordV1; indexes: { kind: SecureKind } };
  settings: { key: SettingsRecord['key']; value: SettingsRecord };
  /** Versión 3 (Fase 4). */
  academy_progress: { key: string; value: AcademyProgress; indexes: { moduleKey: string } };
  quiz_results: { key: string; value: QuizResult };
  /** Versión 4 (Fase 5). */
  coin_ledger: { key: string; value: CoinEntry; indexes: { seq: number; uniq: string } };
  unlocked_formats: { key: string; value: UnlockedFormat };
}
