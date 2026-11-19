/**
 * Errores de la capa de almacenamiento.
 *
 * Los mensajes son técnicos y neutros: nunca incluyen valores de los registros,
 * y la interfaz no debe mostrarlos (usa el catálogo de avisos por `code`).
 */
export type StorageErrorCode =
  /** La BD instalada es más nueva que este código. No se toca nada: "actualiza la app". */
  | 'version-too-new'
  /** Un paso de migración falló. La BD se queda en la versión anterior, sin cambios parciales. */
  | 'migration-failed'
  /** IndexedDB no está disponible o no se pudo abrir. */
  | 'open-failed'
  /** El navegador rechazó la escritura por falta de cuota. La transacción se abortó. */
  | 'quota-exceeded'
  /** El navegador no puede clonar el valor. En `crypto_meta` indica que `dk` no se puede guardar (contrato §3.4). */
  | 'not-cloneable'
  /** La transacción no terminó o la conexión ya no sirve. La escritura NO se confirmó. */
  | 'write-failed'
  /** Ya existe `crypto_meta`: `create` nunca sobrescribe una envoltura de llave. */
  | 'crypto-meta-exists'
  /** No existe `crypto_meta`. */
  | 'crypto-meta-missing'
  /** El registro no cumple el contrato. */
  | 'crypto-meta-invalid'
  /** `crypto_meta.schema` es mayor al que entiende este código: no se toca. */
  | 'crypto-meta-unsupported'
  /** El paquete de contenido no cumple el contrato. */
  | 'content-invalid'
  /** `schemaVersion` del paquete es mayor al que entiende este código (aviso E-06). */
  | 'content-schema-unsupported'
  /** No hay `pending` que activar. */
  | 'content-pending-missing'
  /** `pending` no es el paquete que se validó. */
  | 'content-pending-mismatch'
  /** `pending` no es más nuevo que `active`: no se permite retroceder. */
  | 'content-not-newer'
  /** El sobre no cumple el contrato §4 (campos, tamaños o un campo en claro no permitido). */
  | 'record-invalid'
  /** `v` del sobre es mayor al que entiende este código. No se toca ni se borra: "actualiza la app". */
  | 'record-unsupported'
  /** Ya existe un registro con ese `id`: crear nunca sobrescribe. */
  | 'record-exists'
  /** No existe un registro que la operación necesitaba. */
  | 'record-missing';

export class StorageError extends Error {
  readonly code: StorageErrorCode;

  constructor(code: StorageErrorCode, options?: { cause?: unknown; detail?: string }) {
    super(options?.detail === undefined ? code : `${code}: ${options.detail}`, {
      cause: options?.cause,
    });
    this.name = 'StorageError';
    this.code = code;
  }
}

function errorName(error: unknown): string | undefined {
  return typeof error === 'object' && error !== null && 'name' in error && typeof error.name === 'string'
    ? error.name
    : undefined;
}

/** Traduce un error de IndexedDB o de `idb` a un `StorageError`, sin perder la causa. */
export function toWriteError(error: unknown): StorageError {
  if (error instanceof StorageError) return error;
  switch (errorName(error)) {
    case 'QuotaExceededError':
      return new StorageError('quota-exceeded', { cause: error });
    case 'DataCloneError':
      return new StorageError('not-cloneable', { cause: error });
    default:
      return new StorageError('write-failed', { cause: error });
  }
}

/** `VersionError` es lo que produce `indexedDB.open(nombre, N)` si la BD está en una versión mayor que N. */
export function isVersionError(error: unknown): boolean {
  return errorName(error) === 'VersionError';
}
