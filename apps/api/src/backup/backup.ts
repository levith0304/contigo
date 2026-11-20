/**
 * Respaldo de progreso, monedas y formatos (RF-31) con la política de fusión de `openapi.yaml`.
 * La base de datos ya tiene la forma correcta (migraciones 0001 y 0002); aquí están las reglas.
 *
 * - Fusión monótona: nunca se borra ni se reemplaza nada. Lo que llega se suma.
 * - Libro de monedas: solo se agregan asientos. Un `entry_id` repetido con el mismo contenido es un
 *   duplicado (inocuo); con contenido distinto se reporta como conflicto y se ignora.
 * - Un "primer" premio que llega de otro dispositivo, cuando ya hay uno de la misma lección o módulo,
 *   se convierte en repetición (el segundo cobro offline, `fase-5-decisiones.md`).
 * - El saldo nunca es negativo: un gasto que lo dejaría en negativo se rechaza (`insufficient_balance`).
 * - Las cantidades se validan contra las reglas del cliente (`core/coins`, `content/formats`).
 */
import type { Pool, PoolClient } from 'pg';

export const LEDGER_KINDS = ['earn_lesson_first', 'earn_lesson_repeat', 'earn_quiz_first', 'earn_quiz_repeat', 'spend_format'] as const;
export type LedgerKind = (typeof LEDGER_KINDS)[number];

/** Reglas de monedas (`apps/web/src/core/coins/index.ts`). Si cambian, cambian aquí y en el cliente. */
export const REWARDS = { lessonFirst: 10, lessonRepeat: 2, quizPerCorrect: 4, quizRepeat: 2 } as const;
/** Formatos de pago y su precio (`apps/web/src/content/formats.ts`). Los gratuitos no se registran. */
export const PAID_FORMAT_PRICE = 50;
export const PAID_FORMATS: readonly string[] = ['f1', 'f2', 'f3'];

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export interface LedgerIn {
  entry_id: string;
  kind: LedgerKind;
  amount: number;
  ref_key: string;
  occurred_on: string;
}
export interface LessonIn {
  lesson_key: string;
  sections_read: string[];
  completed: boolean;
}
export interface QuizIn {
  module_key: string;
  best_correct: number;
  best_total: number;
  attempts: number;
  passed: boolean;
}
export interface UnlockIn {
  format_key: string;
  ledger_entry_id: string;
}
export interface SnapshotIn {
  ledger: LedgerIn[];
  lesson_progress: LessonIn[];
  quiz_results: QuizIn[];
  unlocked_formats: UnlockIn[];
}

export interface BackupState {
  revision: number;
  balance: number;
  snapshot: {
    ledger: Array<LedgerIn>;
    lesson_progress: Array<{ lesson_key: string; sections_read: string[]; completed: boolean }>;
    quiz_results: Array<{ module_key: string; best_correct: number; best_total: number; best_score_pct: number; passed: boolean; attempts: number }>;
    unlocked_formats: UnlockIn[];
  };
  updated_at: string | null;
}

export interface MergeReport {
  ledger_accepted: number;
  ledger_duplicates: number;
  ledger_rejected: Array<{ id: string; reason: string }>;
  conflicts: Array<{ id: string; reason: string }>;
  converted: Array<{ id: string; to: LedgerKind }>;
  unlocks_rejected: number;
}

/** Validación de forma y de reglas de una entrada (sin mirar el saldo ni otras entradas). */
export function entryProblem(entry: LedgerIn): string | null {
  if (!DAY.test(entry.occurred_on)) return 'invalid-date';
  switch (entry.kind) {
    case 'earn_lesson_first':
      return entry.amount === REWARDS.lessonFirst ? null : 'invalid-amount';
    case 'earn_lesson_repeat':
      return entry.amount === REWARDS.lessonRepeat ? null : 'invalid-amount';
    case 'earn_quiz_first':
      // 4 por acierto, 1 a 5 aciertos (16 o 20 para aprobar; menos de 4 aciertos no aprueba).
      return entry.amount >= REWARDS.quizPerCorrect && entry.amount <= 5 * REWARDS.quizPerCorrect && entry.amount % REWARDS.quizPerCorrect === 0
        ? null
        : 'invalid-amount';
    case 'earn_quiz_repeat':
      return entry.amount === REWARDS.quizRepeat ? null : 'invalid-amount';
    case 'spend_format':
      if (!PAID_FORMATS.includes(entry.ref_key)) return 'not-a-paid-format';
      return entry.amount === -PAID_FORMAT_PRICE ? null : 'invalid-amount';
  }
}

const isFirst = (kind: LedgerKind): kind is 'earn_lesson_first' | 'earn_quiz_first' =>
  kind === 'earn_lesson_first' || kind === 'earn_quiz_first';
const repeatOf = (kind: 'earn_lesson_first' | 'earn_quiz_first'): LedgerKind =>
  kind === 'earn_lesson_first' ? 'earn_lesson_repeat' : 'earn_quiz_repeat';

/** Estado completo de la usuaria (lo que devuelve GET y el resultado de la fusión). */
export async function readState(db: Pool | PoolClient, userId: string): Promise<BackupState> {
  const rev = await db.query<{ revision: number; updated_at: Date }>(
    'SELECT revision, updated_at FROM backup_revisions WHERE user_id = $1',
    [userId],
  );
  const ledger = await db.query<LedgerIn & { amount: number }>(
    `SELECT entry_id, kind, amount, ref_key, to_char(occurred_on, 'YYYY-MM-DD') AS occurred_on
       FROM coin_ledger WHERE user_id = $1 ORDER BY occurred_on, entry_id`,
    [userId],
  );
  const lessons = await db.query<{ lesson_key: string; sections_read: string[]; completed: boolean }>(
    'SELECT lesson_key, sections_read, completed_at IS NOT NULL AS completed FROM lesson_progress WHERE user_id = $1 ORDER BY lesson_key',
    [userId],
  );
  const quizzes = await db.query<{ module_key: string; best_correct: number; best_total: number; best_score_pct: number; passed: boolean; attempts: number }>(
    `SELECT module_key, best_correct, best_total, best_score_pct, passed, attempts
       FROM quiz_results WHERE user_id = $1 ORDER BY module_key`,
    [userId],
  );
  const unlocks = await db.query<UnlockIn>(
    'SELECT format_key, ledger_entry_id FROM unlocked_formats WHERE user_id = $1 ORDER BY format_key',
    [userId],
  );
  const balance = ledger.rows.reduce((sum, row) => sum + Number(row.amount), 0);
  return {
    revision: Number(rev.rows[0]?.revision ?? 0),
    balance,
    snapshot: {
      ledger: ledger.rows.map(({ entry_id, kind, amount, ref_key, occurred_on }) => ({ entry_id, kind, amount, ref_key, occurred_on })),
      lesson_progress: lessons.rows,
      quiz_results: quizzes.rows,
      unlocked_formats: unlocks.rows,
    },
    updated_at: rev.rows[0]?.updated_at?.toISOString() ?? null,
  };
}

/** Fusiona el estado del dispositivo con el del servidor, en una sola transacción. */
export async function mergeSnapshot(pool: Pool, userId: string, input: SnapshotIn): Promise<{ state: BackupState; report: MergeReport }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Serializa las fusiones de la misma usuaria (y crea su contador si no existe).
    await client.query('INSERT INTO backup_revisions (user_id) VALUES ($1) ON CONFLICT (user_id) DO NOTHING', [userId]);
    await client.query('SELECT revision FROM backup_revisions WHERE user_id = $1 FOR UPDATE', [userId]);

    const report: MergeReport = {
      ledger_accepted: 0,
      ledger_duplicates: 0,
      ledger_rejected: [],
      conflicts: [],
      converted: [],
      unlocks_rejected: 0,
    };

    // ---- Libro de monedas ----
    const existing = await client.query<LedgerIn & { amount: number }>(
      `SELECT entry_id, kind, amount, ref_key, to_char(occurred_on, 'YYYY-MM-DD') AS occurred_on
         FROM coin_ledger WHERE user_id = $1`,
      [userId],
    );
    const byId = new Map(existing.rows.map((row) => [row.entry_id, row]));
    const firsts = new Set(existing.rows.filter((row) => isFirst(row.kind)).map((row) => `${row.kind}:${row.ref_key}`));
    const spentFormats = new Set(existing.rows.filter((row) => row.kind === 'spend_format').map((row) => row.ref_key));
    let balance = existing.rows.reduce((sum, row) => sum + Number(row.amount), 0);
    const seenInRequest = new Map<string, LedgerIn>();
    const accepted: LedgerIn[] = [];

    // Orden: por día y, dentro del día, primero los ingresos (un gasto no se adelanta a su ingreso).
    const sorted = [...input.ledger].sort(
      (a, b) => a.occurred_on.localeCompare(b.occurred_on) || Number(a.amount < 0) - Number(b.amount < 0),
    );
    for (const entry of sorted) {
      const prior = byId.get(entry.entry_id) ?? seenInRequest.get(entry.entry_id);
      if (prior !== undefined) {
        const same = prior.kind === entry.kind && Number(prior.amount) === entry.amount && prior.ref_key === entry.ref_key && prior.occurred_on === entry.occurred_on;
        if (same) report.ledger_duplicates += 1;
        else report.conflicts.push({ id: entry.entry_id, reason: 'different-content' });
        continue;
      }
      const problem = entryProblem(entry);
      if (problem !== null) {
        report.ledger_rejected.push({ id: entry.entry_id, reason: problem });
        continue;
      }
      let kind: LedgerKind = entry.kind;
      let amount = entry.amount;
      if (isFirst(kind) && firsts.has(`${kind}:${entry.ref_key}`)) {
        // Segundo cobro offline de la misma lección o módulo: pasa a repetición.
        const to = repeatOf(kind);
        report.converted.push({ id: entry.entry_id, to });
        kind = to;
        amount = kind === 'earn_lesson_repeat' ? REWARDS.lessonRepeat : REWARDS.quizRepeat;
      }
      if (kind === 'spend_format') {
        if (spentFormats.has(entry.ref_key)) {
          report.ledger_rejected.push({ id: entry.entry_id, reason: 'already-owned' });
          continue;
        }
        if (balance + amount < 0) {
          report.ledger_rejected.push({ id: entry.entry_id, reason: 'insufficient_balance' });
          continue;
        }
        spentFormats.add(entry.ref_key);
      }
      balance += amount;
      if (isFirst(kind)) firsts.add(`${kind}:${entry.ref_key}`);
      const row: LedgerIn = { entry_id: entry.entry_id, kind, amount, ref_key: entry.ref_key, occurred_on: entry.occurred_on };
      seenInRequest.set(entry.entry_id, row);
      accepted.push(row);
    }
    for (const row of accepted) {
      await client.query(
        `INSERT INTO coin_ledger (entry_id, user_id, kind, amount, ref_key, occurred_on, occurred_at)
         VALUES ($1, $2, $3, $4, $5, $6::date, ($6::date + interval '12 hours') AT TIME ZONE 'America/Mexico_City')`,
        [row.entry_id, userId, row.kind, row.amount, row.ref_key, row.occurred_on],
      );
    }
    report.ledger_accepted = accepted.length;

    // ---- Progreso de lecciones: unión de secciones; la completada se queda completada ----
    for (const lesson of input.lesson_progress) {
      await client.query(
        `INSERT INTO lesson_progress (user_id, lesson_key, sections_read, completed_at)
         VALUES ($1, $2, $3, CASE WHEN $4 THEN now() ELSE NULL END)
         ON CONFLICT (user_id, lesson_key) DO UPDATE SET
           sections_read = ARRAY(SELECT DISTINCT s FROM unnest(lesson_progress.sections_read || EXCLUDED.sections_read) AS s),
           completed_at = COALESCE(lesson_progress.completed_at, EXCLUDED.completed_at)`,
        [userId, lesson.lesson_key, lesson.sections_read, lesson.completed && lesson.sections_read.length > 0],
      );
    }

    // ---- Resultados de evaluación: mejor porcentaje, intentos máximos, aprobado si alguna vez ----
    for (const quiz of input.quiz_results) {
      await client.query(
        `INSERT INTO quiz_results (user_id, module_key, best_correct, best_total, passed, attempts, best_at, last_attempt_at)
         VALUES ($1, $2, $3, $4, $5, $6, now(), now())
         ON CONFLICT (user_id, module_key) DO UPDATE SET
           best_correct = CASE WHEN EXCLUDED.best_correct::numeric / EXCLUDED.best_total > quiz_results.best_correct::numeric / quiz_results.best_total
                               THEN EXCLUDED.best_correct ELSE quiz_results.best_correct END,
           best_total = CASE WHEN EXCLUDED.best_correct::numeric / EXCLUDED.best_total > quiz_results.best_correct::numeric / quiz_results.best_total
                             THEN EXCLUDED.best_total ELSE quiz_results.best_total END,
           best_at = CASE WHEN EXCLUDED.best_correct::numeric / EXCLUDED.best_total > quiz_results.best_correct::numeric / quiz_results.best_total
                          THEN now() ELSE quiz_results.best_at END,
           attempts = GREATEST(quiz_results.attempts, EXCLUDED.attempts),
           passed = quiz_results.passed OR EXCLUDED.passed,
           last_attempt_at = CASE WHEN EXCLUDED.attempts > quiz_results.attempts THEN now() ELSE quiz_results.last_attempt_at END`,
        [userId, quiz.module_key, quiz.best_correct, quiz.best_total, quiz.passed, quiz.attempts],
      );
    }

    // ---- Formatos desbloqueados: solo si su asiento de gasto existe (aceptado ahora o antes) ----
    const spendEntries = new Map<string, string>();
    for (const row of existing.rows) if (row.kind === 'spend_format') spendEntries.set(row.entry_id, row.ref_key);
    for (const row of accepted) if (row.kind === 'spend_format') spendEntries.set(row.entry_id, row.ref_key);
    for (const unlock of input.unlocked_formats) {
      if (spendEntries.get(unlock.ledger_entry_id) !== unlock.format_key) {
        report.unlocks_rejected += 1;
        continue;
      }
      await client.query(
        `INSERT INTO unlocked_formats (user_id, format_key, ledger_entry_id, unlocked_at)
         VALUES ($1, $2, $3, now()) ON CONFLICT DO NOTHING`,
        [userId, unlock.format_key, unlock.ledger_entry_id],
      );
    }

    // ---- Revisión: sube en cada fusión con datos ----
    const hasData = input.ledger.length + input.lesson_progress.length + input.quiz_results.length + input.unlocked_formats.length > 0;
    if (hasData) {
      await client.query('UPDATE backup_revisions SET revision = revision + 1, updated_at = now() WHERE user_id = $1', [userId]);
    }

    const state = await readState(client, userId);
    await client.query('COMMIT');
    return { state, report };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
