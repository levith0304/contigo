/**
 * Publicar contenido (RF-37, ADR-003). Arma el `ContentManifest` con lo que está en estado
 * "published", con el MISMO esquema que el contenido base del cliente, lo firma y lo guarda como
 * versión inmutable con sus bytes exactos. El cliente lo descarga, verifica firma y huella, y lo
 * instala; si algo no cuadra, conserva lo que tenía.
 */
import { createHash, type KeyObject } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { audit, type AdminIdentity } from './session.ts';
import { signDescriptor } from './signing.ts';

export const CONTENT_SCHEMA_VERSION = 1;

type Row = Record<string, unknown>;
const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() !== '' ? value : undefined;
/** Quita las claves con `undefined`: el cliente rechaza `null` en los campos opcionales. */
function compact<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;
}

export async function publishProblems(db: Pool | PoolClient): Promise<string[]> {
  const problems: string[] = [];
  const view = await db.query<{ entity_type: string; entity_key: string; problem: string }>(
    'SELECT entity_type, entity_key, problem FROM content_publish_problems ORDER BY entity_type, entity_key',
  );
  for (const row of view.rows) problems.push(`${row.entity_type} ${row.entity_key}: ${row.problem}`);
  const help = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM content_help_entries WHERE status = 'published'");
  if ((help.rows[0]?.n ?? 0) === 0) problems.push('directorio: no hay ninguna línea publicada (la app quedaría sin teléfonos)');
  const guides = await db.query<{ n: number }>(
    "SELECT jsonb_array_length(data)::int AS n FROM content_static WHERE key = 'guides'",
  );
  if ((guides.rows[0]?.n ?? 0) === 0) problems.push('guías: no hay guías sembradas (correr el script de siembra)');
  const thresholds = await db.query<{ key: string }>(
    "SELECT key FROM content_modules WHERE status = 'published' AND (pass_threshold_pct IS NULL OR pass_threshold_pct < 1)",
  );
  for (const row of thresholds.rows) problems.push(`module ${row.key}: el puntaje para aprobar debe ser de 1 a 100`);
  return problems;
}

/** El manifiesto de una versión. Posiciones renumeradas desde 1 (como el contenido base: las rutas `/e1/N/L` usan la posición). */
export async function buildManifest(db: Pool | PoolClient, version: number, generatedAt: string) {
  const modules = await db.query<Row & { id: string }>(
    "SELECT id, key, title, summary, pass_threshold_pct FROM content_modules WHERE status = 'published' ORDER BY position, key",
  );
  const moduleDocs = [];
  for (const [moduleIndex, module] of modules.rows.entries()) {
    const lessons = await db.query<Row & { id: string }>(
      "SELECT id, key, title, is_basic FROM content_lessons WHERE module_id = $1 AND status = 'published' ORDER BY position, key",
      [module.id],
    );
    const lessonDocs = [];
    for (const [lessonIndex, lesson] of lessons.rows.entries()) {
      const sections = await db.query<Row>(
        'SELECT key, title, body_md FROM content_sections WHERE lesson_id = $1 ORDER BY position, key',
        [lesson.id],
      );
      lessonDocs.push({
        key: lesson.key as string,
        title: lesson.title as string,
        position: lessonIndex + 1,
        isBasic: lesson.is_basic as boolean,
        sections: sections.rows.map((section, sectionIndex) =>
          compact({ key: section.key as string, title: text(section.title), bodyMd: section.body_md as string, position: sectionIndex + 1 }),
        ),
      });
    }
    const questions = await db.query<Row & { id: string }>(
      "SELECT id, key, prompt, explanation FROM content_questions WHERE module_id = $1 AND status = 'published' ORDER BY position, key",
      [module.id],
    );
    const questionDocs = [];
    for (const [questionIndex, question] of questions.rows.entries()) {
      const options = await db.query<Row>(
        'SELECT key, text, is_correct FROM content_question_options WHERE question_id = $1 ORDER BY position, key',
        [question.id],
      );
      questionDocs.push(
        compact({
          key: question.key as string,
          prompt: question.prompt as string,
          explanation: text(question.explanation),
          position: questionIndex + 1,
          options: options.rows.map((option, optionIndex) => ({
            key: option.key as string,
            text: option.text as string,
            isCorrect: option.is_correct as boolean,
            position: optionIndex + 1,
          })),
        }),
      );
    }
    moduleDocs.push(
      compact({
        key: module.key as string,
        title: module.title as string,
        summary: text(module.summary),
        position: moduleIndex + 1,
        passThresholdPct: module.pass_threshold_pct as number,
        lessons: lessonDocs,
        questions: questionDocs,
      }),
    );
  }

  const help = await db.query<Row>(
    `SELECT key, name, description, phone, sms_number, whatsapp_number, web_url, availability, source,
            to_char(last_verified_at, 'YYYY-MM-DD') AS last_verified_at
       FROM content_help_entries WHERE status = 'published' ORDER BY position, key`,
  );
  const helpDirectory = help.rows.map((entry, index) =>
    compact({
      key: entry.key as string,
      name: entry.name as string,
      description: text(entry.description),
      phone: text(entry.phone),
      smsNumber: text(entry.sms_number),
      whatsappNumber: text(entry.whatsapp_number),
      webUrl: text(entry.web_url),
      availability: text(entry.availability),
      // D-18: "sin verificar" se declara con null en los dos campos; nunca se omiten.
      source: (text(entry.source) ?? null) as string | null,
      lastVerifiedAt: (text(entry.last_verified_at) ?? null) as string | null,
      position: index + 1,
    }),
  );

  const formats = await db.query<Row>(
    `SELECT key, name, description, is_free, price_coins, is_neutral, presentation
       FROM content_report_formats WHERE status = 'published' ORDER BY position, key`,
  );
  const reportFormats = formats.rows.map((format, index) =>
    compact({
      key: format.key as string,
      name: format.name as string,
      description: text(format.description),
      isFree: format.is_free as boolean,
      priceCoins: (format.price_coins ?? undefined) as number | undefined,
      isNeutral: format.is_neutral as boolean,
      presentation: format.presentation as Record<string, unknown>,
      position: index + 1,
    }),
  );

  const guides = await db.query<{ data: unknown[] }>("SELECT data FROM content_static WHERE key = 'guides'");

  return {
    schemaVersion: CONTENT_SCHEMA_VERSION,
    version,
    generatedAt,
    modules: moduleDocs,
    guides: guides.rows[0]?.data ?? [],
    helpDirectory,
    reportFormats,
  };
}

export class PublishBlocked extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super('publish-blocked');
    this.problems = problems;
  }
}

/** Publica una versión nueva. Lanza `PublishBlocked` con la lista si algo impediría instalarla. */
export async function publish(
  pool: Pool,
  admin: AdminIdentity,
  signingKey: KeyObject,
  notes: string | null,
): Promise<{ version: number; sha256: string }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Una publicación a la vez: el número de versión y lo publicado no se cruzan. Candado de
    // aplicación (no de tabla): el rol de la API en producción no es dueño de las tablas.
    await client.query("SELECT pg_advisory_xact_lock(hashtext('contigo-content-publish'))");
    const problems = await publishProblems(client);
    if (problems.length > 0) throw new PublishBlocked(problems);

    const next = await client.query<{ version: string }>(
      "SELECT nextval(pg_get_serial_sequence('content_releases', 'version')) AS version",
    );
    const version = Number(next.rows[0]?.version);
    const manifest = await buildManifest(client, version, new Date().toISOString());
    const packageBytes = Buffer.from(JSON.stringify(manifest), 'utf8');
    const digest = createHash('sha256').update(packageBytes).digest();
    const sha256 = digest.toString('hex');
    const descriptor = Buffer.from(
      JSON.stringify({ v: 1, version, schemaVersion: CONTENT_SCHEMA_VERSION, size: packageBytes.byteLength, sha256 }),
      'utf8',
    );
    const signature = signDescriptor(signingKey, descriptor);

    await client.query(
      `INSERT INTO content_releases (version, manifest, manifest_sha256, notes, published_by, package, descriptor, signature)
       OVERRIDING SYSTEM VALUE
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [version, JSON.stringify(manifest), digest, notes, admin.id, packageBytes, descriptor, signature],
    );
    await audit(client, admin, 'release.publish', 'release', String(version), { sha256 });
    await client.query('COMMIT');
    return { version, sha256 };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** La última versión publicada y firmada, para el cliente. */
export async function latestRelease(pool: Pool): Promise<{ version: number; descriptor: Buffer; signature: Buffer } | null> {
  const { rows } = await pool.query<{ version: number; descriptor: Buffer; signature: Buffer }>(
    `SELECT version, descriptor, signature FROM content_releases
      WHERE signature IS NOT NULL ORDER BY version DESC LIMIT 1`,
  );
  return rows[0] ?? null;
}

export async function releasePackage(pool: Pool, version: number): Promise<Buffer | null> {
  const { rows } = await pool.query<{ package: Buffer }>(
    'SELECT package FROM content_releases WHERE version = $1 AND package IS NOT NULL',
    [version],
  );
  return rows[0]?.package ?? null;
}
