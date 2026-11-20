/**
 * Edición del contenido desde el panel (RF-37). Escribe en las tablas de TRABAJO; el cliente no las
 * ve nunca: solo ve lo que se publica (`publish.ts`).
 *
 * - Directorio de ayuda: crear, editar, archivar.
 * - Módulo: se guarda entero (lecciones con sus secciones, preguntas con sus opciones) en una sola
 *   transacción. Lo que ya no viene se ARCHIVA (lecciones, preguntas); las secciones y opciones de lo
 *   que viene se reemplazan. Nada publicado se pierde: cada versión publicada es inmutable.
 * - Formatos: solo nombre, descripción, posición y estado. Precio, gratuidad y neutralidad no se
 *   tocan desde aquí (las reglas de monedas del servidor y del cliente dependen de ellos).
 */
import type { Pool, PoolClient } from 'pg';

export type Status = 'draft' | 'published' | 'archived';

export interface HelpEntryInput {
  name: string;
  description?: string | null;
  phone?: string | null;
  sms_number?: string | null;
  whatsapp_number?: string | null;
  web_url?: string | null;
  availability?: string | null;
  source?: string | null;
  last_verified_at?: string | null;
  position: number;
  status: Status;
}

export interface ModuleInput {
  title: string;
  summary?: string | null;
  position: number;
  pass_threshold_pct: number;
  status: Status;
  lessons: Array<{
    key: string;
    title: string;
    position: number;
    is_basic: boolean;
    status: Status;
    sections: Array<{ key: string; title?: string | null; body_md: string; position: number }>;
  }>;
  questions: Array<{
    key: string;
    prompt: string;
    explanation?: string | null;
    position: number;
    status: Status;
    options: Array<{ key: string; text: string; is_correct: boolean; position: number }>;
  }>;
}

export interface FormatInput {
  name: string;
  description?: string | null;
  position: number;
  status: Status;
}

export class ContentConflict extends Error {}

const PHONE = /^\+?[0-9][0-9 ]*$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const blank = (value: string | null | undefined): string | null =>
  value === undefined || value === null || value.trim() === '' ? null : value.trim();

/** Problemas de una línea del directorio, con las mismas reglas que valida el cliente. */
export function helpEntryProblems(input: HelpEntryInput): string[] {
  const problems: string[] = [];
  for (const [field, value] of [
    ['phone', input.phone],
    ['sms_number', input.sms_number],
    ['whatsapp_number', input.whatsapp_number],
  ] as const) {
    const text = blank(value);
    if (text !== null && !PHONE.test(text)) problems.push(`${field}: número inválido`);
  }
  const web = blank(input.web_url);
  if (web !== null && !/^https?:\/\//.test(web)) problems.push('web_url: solo http o https');
  if ([input.phone, input.sms_number, input.whatsapp_number, input.web_url].every((value) => blank(value) === null)) {
    problems.push('requiere al menos un canal (teléfono, SMS, WhatsApp o web)');
  }
  const source = blank(input.source);
  const date = blank(input.last_verified_at);
  if ((source === null) !== (date === null)) problems.push('fuente y fecha de verificación van juntas, o ninguna');
  if (date !== null && (!DAY.test(date) || Number.isNaN(Date.parse(`${date}T00:00:00Z`)))) {
    problems.push('last_verified_at: fecha AAAA-MM-DD');
  }
  return problems;
}

/** Problemas de un módulo antes de guardarlo (los de publicar los revisa `publish.ts`). */
export function moduleProblems(input: ModuleInput): string[] {
  const problems: string[] = [];
  const lessonKeys = new Set<string>();
  for (const lesson of input.lessons) {
    if (lessonKeys.has(lesson.key)) problems.push(`lección ${lesson.key}: clave repetida`);
    lessonKeys.add(lesson.key);
    const sectionKeys = new Set(lesson.sections.map((section) => section.key));
    if (sectionKeys.size !== lesson.sections.length) problems.push(`lección ${lesson.key}: secciones con clave repetida`);
  }
  const questionKeys = new Set<string>();
  for (const question of input.questions) {
    if (questionKeys.has(question.key)) problems.push(`pregunta ${question.key}: clave repetida`);
    questionKeys.add(question.key);
    if (question.options.filter((option) => option.is_correct).length > 1) {
      problems.push(`pregunta ${question.key}: solo una opción puede ser la correcta`);
    }
    const optionKeys = new Set(question.options.map((option) => option.key));
    if (optionKeys.size !== question.options.length) problems.push(`pregunta ${question.key}: opciones con clave repetida`);
  }
  return problems;
}

// ---------------- Lectura ----------------

export async function listHelp(pool: Pool) {
  const { rows } = await pool.query(
    `SELECT key, name, description, phone, sms_number, whatsapp_number, web_url, availability, source,
            to_char(last_verified_at, 'YYYY-MM-DD') AS last_verified_at, position, status
       FROM content_help_entries ORDER BY position, key`,
  );
  return rows;
}

export async function listFormats(pool: Pool) {
  const { rows } = await pool.query(
    `SELECT key, name, description, is_free, price_coins, is_neutral, position, status
       FROM content_report_formats ORDER BY position, key`,
  );
  return rows;
}

export async function listModules(pool: Pool) {
  const modules = await pool.query<{ id: string; key: string }>(
    'SELECT id, key, title, summary, position, pass_threshold_pct, status FROM content_modules ORDER BY position, key',
  );
  const result = [];
  for (const module of modules.rows) {
    const lessons = await pool.query<{ id: string }>(
      'SELECT id, key, title, position, is_basic, status FROM content_lessons WHERE module_id = $1 ORDER BY position, key',
      [module.id],
    );
    const lessonDocs = [];
    for (const lesson of lessons.rows) {
      const sections = await pool.query(
        'SELECT key, title, body_md, position FROM content_sections WHERE lesson_id = $1 ORDER BY position, key',
        [lesson.id],
      );
      const { id: _lessonId, ...rest } = lesson as Record<string, unknown>;
      lessonDocs.push({ ...rest, sections: sections.rows });
    }
    const questions = await pool.query<{ id: string }>(
      'SELECT id, key, prompt, explanation, position, status FROM content_questions WHERE module_id = $1 ORDER BY position, key',
      [module.id],
    );
    const questionDocs = [];
    for (const question of questions.rows) {
      const options = await pool.query(
        'SELECT key, text, is_correct, position FROM content_question_options WHERE question_id = $1 ORDER BY position, key',
        [question.id],
      );
      const { id: _questionId, ...rest } = question as Record<string, unknown>;
      questionDocs.push({ ...rest, options: options.rows });
    }
    const { id: _moduleId, ...rest } = module as Record<string, unknown>;
    result.push({ ...rest, lessons: lessonDocs, questions: questionDocs });
  }
  return result;
}

// ---------------- Escritura ----------------

export async function saveHelp(pool: Pool, key: string, input: HelpEntryInput, adminId: string): Promise<void> {
  await pool.query(
    `INSERT INTO content_help_entries
       (key, name, description, phone, sms_number, whatsapp_number, web_url, availability, source, last_verified_at,
        position, status, updated_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::date, $11, $12, $13)
     ON CONFLICT (key) DO UPDATE SET
       name = EXCLUDED.name, description = EXCLUDED.description, phone = EXCLUDED.phone,
       sms_number = EXCLUDED.sms_number, whatsapp_number = EXCLUDED.whatsapp_number, web_url = EXCLUDED.web_url,
       availability = EXCLUDED.availability, source = EXCLUDED.source, last_verified_at = EXCLUDED.last_verified_at,
       position = EXCLUDED.position, status = EXCLUDED.status, updated_by = EXCLUDED.updated_by`,
    [
      key,
      input.name.trim(),
      blank(input.description),
      blank(input.phone),
      blank(input.sms_number),
      blank(input.whatsapp_number),
      blank(input.web_url),
      blank(input.availability),
      blank(input.source),
      blank(input.last_verified_at),
      input.position,
      input.status,
      adminId,
    ],
  );
}

export async function saveFormat(pool: Pool, key: string, input: FormatInput, adminId: string): Promise<boolean> {
  const result = await pool.query(
    `UPDATE content_report_formats
        SET name = $2, description = $3, position = $4, status = $5, updated_by = $6
      WHERE key = $1`,
    [key, input.name.trim(), blank(input.description), input.position, input.status, adminId],
  );
  return (result.rowCount ?? 0) > 0;
}

export async function saveModule(pool: Pool, key: string, input: ModuleInput, adminId: string): Promise<void> {
  const client: PoolClient = await pool.connect();
  try {
    await client.query('BEGIN');
    const module = await client.query<{ id: string }>(
      `INSERT INTO content_modules (key, title, summary, position, pass_threshold_pct, status, updated_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (key) DO UPDATE SET title = EXCLUDED.title, summary = EXCLUDED.summary, position = EXCLUDED.position,
         pass_threshold_pct = EXCLUDED.pass_threshold_pct, status = EXCLUDED.status, updated_by = EXCLUDED.updated_by
       RETURNING id`,
      [key, input.title.trim(), blank(input.summary), input.position, input.pass_threshold_pct, input.status, adminId],
    );
    const moduleId = module.rows[0]?.id as string;

    // Lecciones: la clave es única en toda la Academia; no puede ser de otro módulo.
    for (const lesson of input.lessons) {
      const owner = await client.query<{ module_id: string }>('SELECT module_id FROM content_lessons WHERE key = $1', [lesson.key]);
      if (owner.rows[0] !== undefined && owner.rows[0].module_id !== moduleId) {
        throw new ContentConflict(`La lección ${lesson.key} pertenece a otro módulo.`);
      }
      const saved = await client.query<{ id: string }>(
        `INSERT INTO content_lessons (module_id, key, title, position, is_basic, status, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (key) DO UPDATE SET title = EXCLUDED.title, position = EXCLUDED.position,
           is_basic = EXCLUDED.is_basic, status = EXCLUDED.status, updated_by = EXCLUDED.updated_by
         RETURNING id`,
        [moduleId, lesson.key, lesson.title.trim(), lesson.position, lesson.is_basic, lesson.status, adminId],
      );
      const lessonId = saved.rows[0]?.id as string;
      await client.query('DELETE FROM content_sections WHERE lesson_id = $1', [lessonId]);
      for (const section of lesson.sections) {
        await client.query(
          `INSERT INTO content_sections (lesson_id, key, title, body_md, position, updated_by)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [lessonId, section.key, blank(section.title), section.body_md, section.position, adminId],
        );
      }
    }
    await client.query(
      `UPDATE content_lessons SET status = 'archived', updated_by = $3
        WHERE module_id = $1 AND NOT (key = ANY($2::text[])) AND status <> 'archived'`,
      [moduleId, input.lessons.map((lesson) => lesson.key), adminId],
    );

    for (const question of input.questions) {
      const saved = await client.query<{ id: string }>(
        `INSERT INTO content_questions (module_id, key, prompt, explanation, position, status, updated_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         ON CONFLICT (module_id, key) DO UPDATE SET prompt = EXCLUDED.prompt, explanation = EXCLUDED.explanation,
           position = EXCLUDED.position, status = EXCLUDED.status, updated_by = EXCLUDED.updated_by
         RETURNING id`,
        [moduleId, question.key, question.prompt.trim(), blank(question.explanation), question.position, question.status, adminId],
      );
      const questionId = saved.rows[0]?.id as string;
      await client.query('DELETE FROM content_question_options WHERE question_id = $1', [questionId]);
      for (const option of question.options) {
        await client.query(
          `INSERT INTO content_question_options (question_id, key, text, is_correct, position)
           VALUES ($1, $2, $3, $4, $5)`,
          [questionId, option.key, option.text.trim(), option.is_correct, option.position],
        );
      }
    }
    await client.query(
      `UPDATE content_questions SET status = 'archived', updated_by = $3
        WHERE module_id = $1 AND NOT (key = ANY($2::text[])) AND status <> 'archived'`,
      [moduleId, input.questions.map((question) => question.key), adminId],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
