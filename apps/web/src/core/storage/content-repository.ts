/**
 * Repositorio de `content` (RF-02, RF-03, RF-36, RNF-7).
 *
 * Secuencia de instalación (`indexeddb-schema.md` §3.6):
 *   1. `core/content` descarga y verifica hash y firma sobre los bytes recibidos.
 *   2. `savePending` guarda el paquete sin afectar a `active`.
 *   3. `activatePending` copia a `active` y borra `pending` en una sola transacción.
 *
 * La línea base del build no vive aquí. Elegir entre `active` y la línea base es de
 * `core/content`; este repositorio solo informa qué hay instalado.
 */
import { CONTENT_SCHEMA_VERSION, collectManifestIssues, type ContentManifest } from './content-manifest';
import type { DbSource } from './db';
import { StorageError } from './errors';
import { commit } from './transaction';
import type { ContentSlot, InstalledContent } from './types';

const STORE = 'content';
const SHA256_PATTERN = /^[a-f0-9]{64}$/;

export interface PendingContent {
  sha256?: string;
  manifest: ContentManifest;
}

/** Identifica el paquete que `core/content` verificó. */
export interface VerifiedPackage {
  version: number;
  sha256?: string;
}

export interface ContentRepository {
  /**
   * El paquete instalado, o `undefined` si no hay o si el registro no cumple el contrato.
   * En ambos casos la app usa la línea base. Un registro inválido se deja donde está.
   */
  readActive(): Promise<InstalledContent | undefined>;
  readPending(): Promise<InstalledContent | undefined>;
  /** Guarda o reemplaza `pending`. No toca `active`. */
  savePending(content: PendingContent): Promise<InstalledContent>;
  /**
   * Instalación atómica. Si rechaza, `active` y `pending` quedan como estaban.
   * Exige que `pending` siga siendo el paquete verificado y que sea más nuevo que `active`.
   */
  activatePending(verified: VerifiedPackage): Promise<InstalledContent>;
  discardPending(): Promise<void>;
}

/** Revisa el paquete. Lanza el código que distingue "inválido" de "más nuevo que este código". */
function assertInstallable(manifest: unknown, sha256: unknown): void {
  const issues = collectManifestIssues(manifest);
  if (issues.length > 0) {
    throw new StorageError('content-invalid', { detail: issues.join('; ') });
  }
  if (sha256 !== undefined && (typeof sha256 !== 'string' || !SHA256_PATTERN.test(sha256))) {
    throw new StorageError('content-invalid', { detail: 'sha256' });
  }
  const { schemaVersion } = manifest as ContentManifest;
  if (schemaVersion > CONTENT_SCHEMA_VERSION) {
    throw new StorageError('content-schema-unsupported');
  }
}

function isInstalledRecord(value: InstalledContent | undefined, slot: ContentSlot): value is InstalledContent {
  if (value === undefined || value.key !== slot) return false;
  try {
    assertInstallable(value.manifest, value.sha256);
  } catch {
    return false;
  }
  return value.version === value.manifest.version && value.schemaVersion === value.manifest.schemaVersion;
}

export function createContentRepository(
  getDb: DbSource,
  now: () => Date = () => new Date(),
): ContentRepository {
  async function readSlot(slot: ContentSlot): Promise<InstalledContent | undefined> {
    const db = await getDb();
    const record = await db.get(STORE, slot);
    return isInstalledRecord(record, slot) ? record : undefined;
  }

  return {
    readActive: () => readSlot('active'),
    readPending: () => readSlot('pending'),

    async savePending({ manifest, sha256 }) {
      assertInstallable(manifest, sha256);
      const record: InstalledContent = {
        key: 'pending',
        version: manifest.version,
        schemaVersion: manifest.schemaVersion,
        installedAt: now().toISOString(),
        ...(sha256 === undefined ? {} : { sha256 }),
        manifest,
      };
      const db = await getDb();
      const transaction = db.transaction(STORE, 'readwrite');
      await commit(transaction, async () => {
        await transaction.store.put(record);
      });
      return record;
    },

    async activatePending(verified) {
      const db = await getDb();
      const transaction = db.transaction(STORE, 'readwrite');
      return commit(transaction, async () => {
        const store = transaction.store;
        const pending = await store.get('pending');
        const active = await store.get('active');

        if (pending === undefined) throw new StorageError('content-pending-missing');
        if (pending.version !== verified.version || pending.sha256 !== verified.sha256) {
          throw new StorageError('content-pending-mismatch');
        }
        assertInstallable(pending.manifest, pending.sha256);
        if (active !== undefined && pending.version <= active.version) {
          throw new StorageError('content-not-newer');
        }

        const installed: InstalledContent = {
          ...pending,
          key: 'active',
          installedAt: now().toISOString(),
        };
        await store.put(installed);
        await store.delete('pending');
        return installed;
      });
    },

    async discardPending() {
      const db = await getDb();
      const transaction = db.transaction(STORE, 'readwrite');
      await commit(transaction, async () => {
        await transaction.store.delete('pending');
      });
    },
  };
}
