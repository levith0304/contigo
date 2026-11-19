/**
 * Utilidades comunes de los servicios cifrados (expediente y contactos). Sin DOM.
 * Ningún error incluye datos de la usuaria.
 */
import { RecordCryptoError } from '../crypto/record';
import { StorageError } from '../storage/errors';
import { RecordError } from './errors';

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
export const isString = (value: unknown): value is string => typeof value === 'string';
export const optional = (value: unknown, check: (v: unknown) => boolean): boolean => value === undefined || check(value);

/** JSON UTF-8 estricto del interior de un sobre. Si no se puede leer, el registro está dañado. */
export function parseJson(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch (error) {
    throw new RecordError('corrupt', { cause: error });
  }
}

/** Traduce errores de capas inferiores a `RecordError`. */
export function translate(error: unknown): never {
  if (error instanceof RecordError) throw error;
  if (error instanceof RecordCryptoError) {
    throw new RecordError(error.code === 'too-large' ? 'too-large' : error.code, { cause: error });
  }
  if (error instanceof StorageError) {
    if (error.code === 'record-unsupported') throw new RecordError('unsupported-version', { cause: error });
    if (error.code === 'record-missing') throw new RecordError('not-found', { cause: error });
    if (error.code === 'record-invalid') throw new RecordError('corrupt', { cause: error });
    throw new RecordError('storage', { cause: error });
  }
  throw new RecordError('storage', { cause: error });
}

/** Subconjunto de `LockManager` (Web Locks) que se usa. Inyectable en pruebas. */
export interface LockManagerLike {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

/**
 * Nombre neutro del candado de escritura de `secure_records`. Lo comparten el expediente y los
 * contactos: así un incidente y un contacto tampoco se escriben a la vez.
 */
export const WRITE_LOCK_NAME = 'p.w';

export function browserLocks(): LockManagerLike | null {
  try {
    const locks = typeof navigator === 'undefined' ? undefined : (navigator as { locks?: LockManagerLike }).locks;
    return locks !== undefined && typeof locks.request === 'function' ? locks : null;
  } catch {
    return null;
  }
}

/**
 * Cola de escrituras: leer-modificar-escribir no se intercala.
 * - Dentro de una pestaña: cola en memoria.
 * - Entre pestañas: candado de Web Locks (revisión de seguridad de la Fase 3, hallazgo 2). Sin él,
 *   dos pestañas podían guardar un cuarto contacto o perder un cambio de un incidente.
 * Si el navegador no tiene Web Locks, queda solo la cola de la pestaña (comportamiento anterior).
 */
export function createQueue(
  locks: LockManagerLike | null = browserLocks(),
  name: string = WRITE_LOCK_NAME,
): <T>(task: () => Promise<T>) => Promise<T> {
  let queue: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const guarded = (): Promise<T> => (locks === null ? task() : locks.request(name, task));
    const run = queue.then(guarded, guarded);
    queue = run.catch(() => undefined);
    return run;
  };
}
