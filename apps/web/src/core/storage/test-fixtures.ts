/**
 * Datos de prueba. Solo los importan los archivos `*.test.ts`.
 *
 * El directorio usa los datos del PDF, sin verificar (D-18): `source` y `lastVerifiedAt`
 * son nulos. Las pruebas que necesitan un caso verificado construyen el suyo con
 * valores notoriamente ficticios: ninguna fecha de prueba debe llegar a producción.
 */
import { IDBFactory } from 'fake-indexeddb';
import type { ContentManifest } from './content-manifest';
import type { CryptoMetaWritable } from './types';

/** Cada prueba empieza con un "navegador" nuevo. */
export function resetIndexedDb(): void {
  globalThis.indexedDB = new IDBFactory();
}

export function makeManifest(version = 1): ContentManifest {
  return {
    schemaVersion: 1,
    version,
    generatedAt: '2000-01-01T00:00:00.000Z',
    modules: [],
    guides: [
      {
        key: 'g1',
        title: 'Título de prueba',
        description: 'Descripción de prueba.',
        intro: 'Introducción de prueba.',
        steps: [
          { verb: 'Primer verbo.', detail: 'Primer detalle.' },
          { verb: 'Segundo verbo.', detail: 'Segundo detalle.' },
        ],
        note: 'Nota de prueba.',
        reviewStatus: 'pending',
        reviewedAt: null,
        position: 1,
      },
      {
        key: 'g2',
        title: 'Sin introducción ni nota',
        description: 'Campos opcionales ausentes.',
        steps: [{ verb: 'Verbo.', detail: 'Detalle.' }],
        reviewStatus: 'pending',
        reviewedAt: null,
        position: 2,
      },
    ],
    helpDirectory: [
      {
        key: 'h1',
        name: 'Consejo Ciudadano',
        phone: '55 5533 5533',
        source: null,
        lastVerifiedAt: null,
        position: 1,
      },
      {
        key: 'h2',
        name: 'Policía Cibernética',
        phone: '088',
        source: null,
        lastVerifiedAt: null,
        position: 2,
      },
    ],
    reportFormats: [],
  };
}

/** Bytes de relleno: esta capa no cifra, y la forma es lo único que se revisa. */
export function makeCryptoMeta(dk: CryptoKey | null = null): CryptoMetaWritable {
  return {
    id: 'main',
    schema: 1,
    auth: { mode: 'pin' },
    kdf: {
      alg: 'PBKDF2-HMAC-SHA256',
      iter: 600_000,
      salt: new Uint8Array(32).fill(7),
      hkdf_info: 'contigo/v1/kek',
    },
    deks: [
      {
        kid: 1,
        state: 'active',
        wrapped: {
          layers: dk === null ? 1 : 2,
          iv: new Uint8Array(12).fill(9),
          ct: new Uint8Array(dk === null ? 48 : 76).fill(3).buffer,
        },
      },
    ],
    dk,
    seal: null,
    recovery: null,
    lockout: { fails: 0, locked_until: 0, last_attempt: 0 },
    policy: { autolock_idle_ms: 120_000, autolock_hidden_ms: 15_000, lock_scope: 'data' },
    enc_count: 0,
  };
}
