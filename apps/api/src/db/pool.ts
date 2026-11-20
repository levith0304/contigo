/**
 * Conexión a PostgreSQL (node-postgres). Pocas conexiones y tiempos cortos: la API es pequeña y una
 * base caída nunca debe dejar peticiones colgadas.
 * `DATABASE_URL` contiene la contraseña: nunca se registra ni aparece en errores de la API.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';

export type Pool = pg.Pool;

/**
 * TLS verificado contra la CA del proveedor (producción, p. ej. Supabase). `DATABASE_CA_CERT` es el
 * certificado PEM (se aceptan `\n` escritos). Sin ella: lo que diga la cadena de conexión (en local,
 * sin TLS). Con ella, el certificado del servidor DEBE validar: nunca `rejectUnauthorized: false`.
 */
export function sslFromEnv(env: Readonly<Record<string, string | undefined>> = process.env): pg.PoolConfig['ssl'] {
  // Primero un archivo (`DATABASE_CA_CERT_FILE`, ruta absoluta o relativa al directorio de trabajo):
  // un PEM de varias líneas no cabe bien en un `.env`. La CA de Supabase es pública y viaja en `certs/`.
  const file = env.DATABASE_CA_CERT_FILE?.trim();
  if (file !== undefined && file !== '') {
    return { ca: readFileSync(resolve(file), 'utf8'), rejectUnauthorized: true };
  }
  const pem = env.DATABASE_CA_CERT?.trim();
  if (pem === undefined || pem === '') return undefined;
  return { ca: pem.replaceAll('\\n', '\n'), rejectUnauthorized: true };
}

export function createPool(connectionString: string, ssl: pg.PoolConfig['ssl'] = sslFromEnv()): pg.Pool {
  let url = connectionString;
  if (ssl !== undefined) {
    // Con TLS explícito, `sslmode` de la cadena se quita para que no lo reemplace.
    const parsed = new URL(connectionString);
    parsed.searchParams.delete('sslmode');
    url = parsed.toString();
  }
  const pool = new pg.Pool({
    connectionString: url,
    ...(ssl === undefined ? {} : { ssl }),
    max: 5,
    // En la nube la primera conexión (TLS) tarda más que en local.
    connectionTimeoutMillis: ssl === undefined ? 2000 : 5000,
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
