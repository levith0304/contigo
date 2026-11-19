/**
 * `corepack pnpm run db:migrate`: aplica las migraciones pendientes a `DATABASE_URL`.
 * Con `--test`, a `TEST_DATABASE_URL`.
 */
import { createPool } from './pool.ts';
import { migrate } from './migrate.ts';

const useTest = process.argv.includes('--test');
const url = useTest ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;
if (url === undefined || url === '') {
  console.error(`Falta ${useTest ? 'TEST_DATABASE_URL' : 'DATABASE_URL'} en apps/api/.env.`);
  process.exit(1);
}

const pool = createPool(url);
try {
  const applied = await migrate(pool);
  const database = new URL(url).pathname.slice(1);
  console.log(applied.length === 0 ? `Base "${database}" al día: nada que aplicar.` : `Base "${database}": aplicadas ${applied.join(', ')}.`);
} catch (error) {
  // Sin la cadena de conexión: lleva la contraseña.
  console.error(error instanceof Error ? error.message : 'Error al migrar.');
  if (error instanceof Error && error.cause instanceof Error) console.error(`Causa: ${error.cause.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
