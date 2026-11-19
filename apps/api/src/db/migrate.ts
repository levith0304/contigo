/**
 * Ejecutor de migraciones SQL (`db/migrations/NNNN_nombre.sql`, en orden).
 *
 * - Cada migración va en UNA transacción junto con su registro en `schema_migrations`:
 *   o se aplica entera o no se aplica.
 * - Una migración ya aplicada no se vuelve a correr. Si su archivo cambió (suma SHA-256 distinta),
 *   se detiene: las migraciones aplicadas no se editan, se agrega otra.
 * - Un candado de PostgreSQL (`pg_advisory_lock`) evita que dos procesos migren a la vez.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type pg from 'pg';

export interface Migration {
  readonly id: string;
  readonly sql: string;
  readonly checksum: string;
}

export const MIGRATIONS_DIR = join(import.meta.dirname, '../../db/migrations');
const LOCK_KEY = 7_412_311; // Número fijo y arbitrario para el candado de migraciones.

export function loadMigrations(dir: string = MIGRATIONS_DIR): Migration[] {
  return readdirSync(dir)
    .filter((file) => /^\d{4}_[a-z0-9_]+\.sql$/.test(file))
    .sort()
    .map((file) => {
      const sql = readFileSync(join(dir, file), 'utf8');
      return { id: file.replace(/\.sql$/, ''), sql, checksum: createHash('sha256').update(sql).digest('hex') };
    });
}

export class MigrationError extends Error {
  override readonly name = 'MigrationError';
}

export async function migrate(pool: pg.Pool, migrations: readonly Migration[] = loadMigrations()): Promise<string[]> {
  const client = await pool.connect();
  const applied: string[] = [];
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      id         text        PRIMARY KEY,
      checksum   text        NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    )`);
    const { rows } = await client.query<{ id: string; checksum: string }>('SELECT id, checksum FROM schema_migrations');
    const done = new Map(rows.map((row) => [row.id, row.checksum]));

    for (const migration of migrations) {
      const previous = done.get(migration.id);
      if (previous !== undefined) {
        if (previous !== migration.checksum) {
          throw new MigrationError(`La migración ${migration.id} ya aplicada fue modificada. No se edita: agrega otra.`);
        }
        continue;
      }
      try {
        await client.query('BEGIN');
        await client.query(migration.sql);
        await client.query('INSERT INTO schema_migrations (id, checksum) VALUES ($1, $2)', [migration.id, migration.checksum]);
        await client.query('COMMIT');
        applied.push(migration.id);
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw new MigrationError(`Falló la migración ${migration.id}; no se aplicó nada de ella.`, { cause: error });
      }
    }
    return applied;
  } finally {
    await client.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined);
    client.release();
  }
}
