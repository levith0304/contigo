import { toWriteError } from './errors';

interface WritableTransaction {
  readonly done: Promise<void>;
  abort(): void;
}

/**
 * Ejecuta `body` en una transacción y resuelve SOLO cuando quedó confirmada.
 * Si algo falla, la aborta y rechaza con un `StorageError`: nada se escribe a medias.
 *
 * `body` solo puede esperar operaciones de esa transacción. Esperar cualquier otra
 * promesa (WebCrypto, red) la cerraría antes de tiempo: se calcula todo antes de abrirla.
 */
export async function commit<T>(transaction: WritableTransaction, body: () => Promise<T>): Promise<T> {
  // Evita un rechazo sin atender si la transacción se aborta mientras `body` sigue esperando.
  const done = transaction.done;
  done.catch(() => undefined);

  try {
    const result = await body();
    await done;
    return result;
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // Ya estaba abortada o terminada: no hay nada más que hacer.
    }
    await done.catch(() => undefined);
    throw toWriteError(error);
  }
}
