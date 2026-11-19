/**
 * AC-4.6 (RF-24, RNF-1): la llave de Google no está en el bundle del cliente ni en el repositorio.
 *
 *   node scripts/check-secrets.ts
 *
 * 1. Construye la app web en una carpeta temporal con una LLAVE DE PRUEBA (canario) en el entorno,
 *    con el nombre real (`SAFE_BROWSING_API_KEY`) y con el prefijo que Vite sí expone
 *    (`VITE_SAFE_BROWSING_API_KEY`). Si el canario aparece en el build, la llave se filtraría.
 * 2. Busca en el build y en todo el repositorio (sin `node_modules`, builds ni `.env`):
 *    - cualquier cosa con forma de llave de Google (`AIza` + 35 caracteres);
 *    - los valores secretos reales de `apps/api/.env` (llave y contraseña de la base), si existen.
 *
 * Nunca imprime un secreto: solo nombres de archivo y conteos. Sale con código 1 si encuentra algo.
 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const WEB = join(ROOT, 'apps', 'web');
const GOOGLE_KEY = /AIza[0-9A-Za-z_-]{35}/;
const SKIP_DIRS = new Set(['node_modules', 'dist', 'test-results', '.git', 'playwright-report']);
const SKIP_FILES = new Set(['.env']);
const BINARY = /\.(png|jpe?g|webp|gif|ico|pdf|woff2?)$/i;

function canary(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
  return `AIza${Array.from(randomBytes(35), (byte) => alphabet[byte % alphabet.length]).join('')}`;
}

function* files(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      if (!SKIP_DIRS.has(name)) yield* files(path);
    } else if (!SKIP_FILES.has(name) && !BINARY.test(name) && stat.size < 5_000_000) {
      yield path;
    }
  }
}

/** Valores secretos de `apps/api/.env`, sin mostrarlos nunca. */
function realSecrets(): Array<{ name: string; value: string }> {
  const path = join(ROOT, 'apps', 'api', '.env');
  if (!existsSync(path)) return [];
  const env: Record<string, string> = {};
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^([A-Z_]+)=(.*)$/.exec(line.trim());
    if (match?.[1] !== undefined) env[match[1]] = match[2] ?? '';
  }
  const secrets: Array<{ name: string; value: string }> = [];
  if ((env.SAFE_BROWSING_API_KEY ?? '').length >= 8) secrets.push({ name: 'SAFE_BROWSING_API_KEY', value: env.SAFE_BROWSING_API_KEY! });
  for (const name of ['DATABASE_URL', 'TEST_DATABASE_URL']) {
    const raw = env[name];
    if (raw === undefined || raw === '') continue;
    try {
      const password = decodeURIComponent(new URL(raw).password);
      if (password.length >= 8) secrets.push({ name: `${name} (contraseña)`, value: password });
    } catch {
      // Sin URL válida no hay contraseña que buscar.
    }
  }
  return secrets;
}

function scan(dir: string, needles: Array<{ name: string; value: string }>, label: string): string[] {
  const findings: string[] = [];
  let count = 0;
  for (const path of files(dir)) {
    count += 1;
    const text = readFileSync(path, 'latin1');
    if (GOOGLE_KEY.test(text)) findings.push(`${label}: forma de llave de Google en ${relative(ROOT, path)}`);
    for (const needle of needles) {
      if (text.includes(needle.value)) findings.push(`${label}: ${needle.name} en ${relative(ROOT, path)}`);
    }
  }
  console.log(`${label}: ${count} archivos revisados.`);
  return findings;
}

const fake = canary();
const out = mkdtempSync(join(tmpdir(), 'contigo-scan-'));
const findings: string[] = [];
try {
  const vite = join(WEB, 'node_modules', 'vite', 'bin', 'vite.js');
  const build = spawnSync(process.execPath, [vite, 'build', '--outDir', out, '--emptyOutDir'], {
    cwd: WEB,
    env: { ...process.env, SAFE_BROWSING_API_KEY: fake, VITE_SAFE_BROWSING_API_KEY: fake },
    encoding: 'utf8',
  });
  if (build.status !== 0) {
    console.error('El build de prueba falló.');
    process.exit(2);
  }
  const secrets = realSecrets();
  console.log(`Secretos reales a buscar (sin mostrarlos): ${secrets.map((secret) => secret.name).join(', ') || 'ninguno'}.`);
  findings.push(...scan(out, [{ name: 'LLAVE DE PRUEBA', value: fake }, ...secrets], 'Build del cliente'));
  findings.push(...scan(ROOT, secrets, 'Repositorio'));
} finally {
  rmSync(out, { recursive: true, force: true });
}

if (findings.length > 0) {
  for (const finding of findings) console.error(`ENCONTRADO: ${finding}`);
  process.exit(1);
}
console.log('Sin llaves ni secretos en el build ni en el repositorio.');
