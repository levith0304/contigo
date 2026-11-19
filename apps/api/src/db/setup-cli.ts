/**
 * `corepack pnpm run db:setup`: corre `db/setup-local.sql` con psql como superusuario `postgres`.
 * psql pide la contraseña de `postgres` en la terminal (no se muestra ni se guarda). La contraseña
 * de `contigo_app` sale de `DATABASE_URL` en `.env` y se pasa como variable de psql.
 *
 * psql se busca en `PSQL` o en la ruta por omisión de PostgreSQL 18 en Windows.
 */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const url = process.env.DATABASE_URL;
if (url === undefined || url === '') {
  console.error('Falta DATABASE_URL en apps/api/.env.');
  process.exit(1);
}
const parsed = new URL(url);
const password = decodeURIComponent(parsed.password);
if (parsed.username !== 'contigo_app' || password === '') {
  console.error('DATABASE_URL debe usar el usuario contigo_app con contraseña.');
  process.exit(1);
}

const psql = process.env.PSQL ?? 'C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe';
if (!existsSync(psql)) {
  console.error(`No se encontró psql en ${psql}. Indica la ruta con la variable PSQL.`);
  process.exit(1);
}

console.log(`Conectando a PostgreSQL en ${parsed.hostname}:${parsed.port || '5432'} como "postgres".`);
console.log('psql te pedirá la contraseña del usuario postgres (la que elegiste al instalar).\n');

const result = spawnSync(
  psql,
  [
    '-h', parsed.hostname,
    '-p', parsed.port || '5432',
    '-U', 'postgres',
    '-d', 'postgres',
    '-f', join(import.meta.dirname, '../../db/setup-local.sql'),
  ],
  // La contraseña va por el entorno del proceso hijo, no en sus argumentos (S4-2).
  { stdio: 'inherit', env: { ...process.env, CONTIGO_APP_PASSWORD: password } },
);
process.exit(result.status ?? 1);
