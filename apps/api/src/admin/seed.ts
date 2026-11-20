/**
 * Siembra del contenido base del cliente en las tablas del panel (RF-37). Solo AGREGA lo que no
 * existe: correrla otra vez no pisa lo que el equipo ya editó. Todo entra como "published", igual
 * que está hoy en la app, para que la primera publicación del panel no le quite nada a nadie.
 */
import type { Pool } from 'pg';

export interface SeedManifest {
  guides: unknown[];
  helpDirectory: Array<{
    key: string;
    name: string;
    description?: string;
    phone?: string;
    smsNumber?: string;
    whatsappNumber?: string;
    webUrl?: string;
    availability?: string;
    source: string | null;
    lastVerifiedAt: string | null;
    position: number;
  }>;
  modules: Array<{
    key: string;
    title: string;
    summary?: string;
    position: number;
    passThresholdPct: number;
    lessons: Array<{
      key: string;
      title: string;
      position: number;
      isBasic: boolean;
      sections: Array<{ key: string; title?: string; bodyMd: string; position: number }>;
    }>;
    questions: Array<{
      key: string;
      prompt: string;
      explanation?: string;
      position: number;
      options: Array<{ key: string; text: string; isCorrect: boolean; position: number }>;
    }>;
  }>;
}

export interface SeedFormat {
  key: string;
  name: string;
  description: string;
  isFree: boolean;
  priceCoins: number | null;
  isNeutral: boolean;
  presentation: Record<string, unknown>;
  position: number;
}

/** Formatos del cliente (`apps/web/src/content/formats.ts`) en la forma de la tabla. */
export function formatsFromClient(
  free: ReadonlyArray<{ style: string; label: string; detail: string }>,
  paid: ReadonlyArray<{ key: string; style: string; label: string; detail: string; price: number }>,
): SeedFormat[] {
  return [
    ...free.map((format, index) => ({
      key: format.style,
      name: format.label,
      description: format.detail,
      isFree: true,
      priceCoins: null,
      isNeutral: format.style === 'neutral',
      presentation: { style: format.style },
      position: index,
    })),
    ...paid.map((format, index) => ({
      key: format.key,
      name: format.label,
      description: format.detail,
      isFree: false,
      priceCoins: format.price,
      isNeutral: false,
      presentation: { style: format.style },
      position: free.length + index,
    })),
  ];
}

export interface SeedReport {
  guides: boolean;
  help: number;
  modules: number;
  formats: number;
}

export async function seedContent(pool: Pool, manifest: SeedManifest, formats: readonly SeedFormat[]): Promise<SeedReport> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const guides = await client.query(
      `INSERT INTO content_static (key, data) VALUES ('guides', $1) ON CONFLICT (key) DO NOTHING`,
      [JSON.stringify(manifest.guides)],
    );

    let help = 0;
    for (const entry of manifest.helpDirectory) {
      const result = await client.query(
        `INSERT INTO content_help_entries
           (key, name, description, phone, sms_number, whatsapp_number, web_url, availability, source, last_verified_at,
            position, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11, 'published')
         ON CONFLICT (key) DO NOTHING`,
        [
          entry.key,
          entry.name,
          entry.description ?? null,
          entry.phone ?? null,
          entry.smsNumber ?? null,
          entry.whatsappNumber ?? null,
          entry.webUrl ?? null,
          entry.availability ?? null,
          entry.source,
          entry.lastVerifiedAt,
          entry.position,
        ],
      );
      help += result.rowCount ?? 0;
    }

    let modules = 0;
    for (const module of manifest.modules) {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO content_modules (key, title, summary, position, pass_threshold_pct, status)
         VALUES ($1, $2, $3, $4, $5, 'published') ON CONFLICT (key) DO NOTHING RETURNING id`,
        [module.key, module.title, module.summary ?? null, module.position, module.passThresholdPct],
      );
      const moduleId = inserted.rows[0]?.id;
      if (moduleId === undefined) continue;
      modules += 1;
      for (const lesson of module.lessons) {
        const savedLesson = await client.query<{ id: string }>(
          `INSERT INTO content_lessons (module_id, key, title, position, is_basic, status)
           VALUES ($1, $2, $3, $4, $5, 'published') RETURNING id`,
          [moduleId, lesson.key, lesson.title, lesson.position, lesson.isBasic],
        );
        for (const section of lesson.sections) {
          await client.query(
            'INSERT INTO content_sections (lesson_id, key, title, body_md, position) VALUES ($1, $2, $3, $4, $5)',
            [savedLesson.rows[0]?.id, section.key, section.title ?? null, section.bodyMd, section.position],
          );
        }
      }
      for (const question of module.questions) {
        const savedQuestion = await client.query<{ id: string }>(
          `INSERT INTO content_questions (module_id, key, prompt, explanation, position, status)
           VALUES ($1, $2, $3, $4, $5, 'published') RETURNING id`,
          [moduleId, question.key, question.prompt, question.explanation ?? null, question.position],
        );
        for (const option of question.options) {
          await client.query(
            'INSERT INTO content_question_options (question_id, key, text, is_correct, position) VALUES ($1, $2, $3, $4, $5)',
            [savedQuestion.rows[0]?.id, option.key, option.text, option.isCorrect, option.position],
          );
        }
      }
    }

    let formatCount = 0;
    for (const format of formats) {
      const result = await client.query(
        `INSERT INTO content_report_formats (key, name, description, is_free, price_coins, is_neutral, presentation, position, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'published') ON CONFLICT (key) DO NOTHING`,
        [
          format.key,
          format.name,
          format.description,
          format.isFree,
          format.priceCoins,
          format.isNeutral,
          JSON.stringify(format.presentation),
          format.position,
        ],
      );
      formatCount += result.rowCount ?? 0;
    }
    await client.query('COMMIT');
    return { guides: (guides.rowCount ?? 0) > 0, help, modules, formats: formatCount };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
