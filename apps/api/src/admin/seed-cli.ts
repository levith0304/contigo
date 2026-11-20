/**
 * Siembra el contenido base del cliente en la base del panel (una vez; repetir no pisa nada).
 *   corepack pnpm run content:seed
 * Necesita DATABASE_URL. Lee el contenido del cliente con `scripts/register-web-import.mjs`.
 */
import { createPool } from '../db/pool.ts';
import { formatsFromClient, seedContent, type SeedManifest } from './seed.ts';

const url = process.env.DATABASE_URL;
if (url === undefined || url === '') {
  console.error('Falta DATABASE_URL.');
  process.exit(1);
}

// Rutas en variables: el código del cliente no se compila con la configuración de la API.
const baselinePath = '../../../web/src/content/baseline.ts';
const formatsPath = '../../../web/src/content/formats.ts';
const baseline = (await import(baselinePath)) as { BASELINE_CONTENT: SeedManifest };
const formats = (await import(formatsPath)) as {
  FREE_FORMAT_OPTIONS: Array<{ style: string; label: string; detail: string }>;
  PAID_FORMATS: Array<{ key: string; style: string; label: string; detail: string; price: number }>;
};

const pool = createPool(url);
try {
  const report = await seedContent(pool, baseline.BASELINE_CONTENT, formatsFromClient(formats.FREE_FORMAT_OPTIONS, formats.PAID_FORMATS));
  console.log(
    `Siembra lista. Guías: ${report.guides ? 'sí' : 'ya estaban'}; líneas: ${report.help}; módulos: ${report.modules}; formatos: ${report.formats}.`,
  );
} finally {
  await pool.end();
}
