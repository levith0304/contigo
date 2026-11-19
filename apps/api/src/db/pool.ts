/**
 * Conexión a PostgreSQL (node-postgres). Pocas conexiones y tiempos cortos: la API es pequeña y una
 * base caída nunca debe dejar peticiones colgadas.
 * `DATABASE_URL` contiene la contraseña: nunca se registra ni aparece en errores de la API.
 */
import pg from 'pg';

export type Pool = pg.Pool;

export function createPool(connectionString: string): pg.Pool {
  const pool = new pg.Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 2000,
    idleTimeoutMillis: 10_000,
    statement_timeout: 5000,
    application_name: 'contigo-api',
  });
  // Un error de una conexión inactiva no debe tumbar el proceso; /health lo detecta.
  pool.on('error', () => undefined);
  return pool;
}

/** `true` si la base responde a `SELECT 1` dentro del tiempo. */
export async function ping(pool: pg.Pool, timeoutMs = 1500): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      pool.query('SELECT 1 AS ok').then((result) => result.rows[0]?.ok === 1),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
  } catch {
    return false;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
