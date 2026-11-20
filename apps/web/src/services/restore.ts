/**
 * Restaurar el respaldo de la cuenta en ESTE dispositivo (RF-31: "recuperarlos al iniciar sesión en
 * otro dispositivo"). Solo agrega lo que aquí falta; nunca borra ni cambia lo que ya hay.
 *
 * - Progreso de lecciones: se unen las secciones vistas. Si el servidor la tiene completa, queda leída.
 * - Evaluaciones: si este dispositivo no tiene resultado de ese módulo, se copia el mejor. El número
 *   de intentos no se copia (el servidor lo conserva): aquí queda en 1.
 * - Monedas y formatos: cada asiento se agrega con su día original, en el libro local (`coins.ts`).
 */
import { fetchBackup, type AccountResult } from './account';
import { importCoins, type ImportedCoin } from './coins';
import { academyStore } from './academy';
import type { CoinKind } from '../core/storage';

export interface RestoreOutcome {
  readonly coinsAdded: number;
  readonly lessonsUpdated: number;
  readonly resultsAdded: number;
}

/** Módulo de una lección: su clave empieza por el módulo (`m1-l2` → `m1`). */
export function moduleOfLesson(lessonKey: string): string {
  return lessonKey.split('-')[0] ?? lessonKey;
}

/** Versión de contenido con la que se copia un resultado. El servidor no la guarda. */
const RESTORED_CONTENT_VERSION = 1;

export async function restoreFromAccount(): Promise<AccountResult<RestoreOutcome>> {
  const fetched = await fetchBackup();
  if (!fetched.ok) return fetched;
  const backup = fetched.data;

  let coinsAdded: number;
  try {
    const coins: ImportedCoin[] = backup.snapshot.ledger.map((entry) => ({
      kind: entry.kind as CoinKind,
      amount: entry.amount,
      refKey: entry.ref_key,
      occurredOn: entry.occurred_on,
    }));
    coinsAdded = await importCoins(coins);
  } catch {
    return { ok: false, status: 0, code: 'local', message: 'No se pudo restaurar en este dispositivo. Tu respaldo sigue en la cuenta.' };
  }

  let lessonsUpdated = 0;
  for (const lesson of backup.snapshot.lesson_progress) {
    if (lesson.sections_read.length === 0) continue;
    // Si el servidor la tiene completa, todas sus secciones cuentan; si no, una clave que nunca aparece
    // impide que quede leída (RF-22: solo cuenta si se vieron todas).
    const all = lesson.completed ? lesson.sections_read : [...lesson.sections_read, '__pendiente__'];
    for (const section of lesson.sections_read) {
      await academyStore.markSectionRead({
        moduleKey: moduleOfLesson(lesson.lesson_key),
        lessonKey: lesson.lesson_key,
        sectionKey: section,
        allSectionKeys: all,
      });
    }
    lessonsUpdated += 1;
  }

  let resultsAdded = 0;
  const local = await academyStore.listQuizResults();
  const have = new Set(local.map((result) => result.moduleKey));
  for (const result of backup.snapshot.quiz_results) {
    if (have.has(result.module_key)) continue;
    await academyStore.recordQuizAttempt({
      moduleKey: result.module_key,
      correct: result.best_correct,
      total: result.best_total,
      passed: result.passed,
      contentVersion: RESTORED_CONTENT_VERSION,
    });
    resultsAdded += 1;
  }

  return { ok: true, data: { coinsAdded, lessonsUpdated, resultsAdded } };
}
