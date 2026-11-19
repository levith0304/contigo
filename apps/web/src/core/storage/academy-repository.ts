/**
 * Repositorio de la Academia (RF-21, RF-22; `indexeddb-schema.md` §3.2 y §3.3). En claro: no
 * guarda datos del caso, solo claves opacas de contenido y puntajes.
 *
 * Cada escritura lee y escribe en UNA transacción `readwrite`: dos pestañas que marcan secciones
 * a la vez no se pisan, porque IndexedDB ordena las transacciones que tocan el mismo almacén.
 */
import type { DbSource } from './db';
import { commit } from './transaction';
import type { AcademyProgress, QuizResult } from './types';

export interface QuizAttempt {
  moduleKey: string;
  correct: number;
  total: number;
  /** Aprobó ESTE intento (lo decide `core/academy`, con el umbral del contenido). */
  passed: boolean;
  contentVersion: number;
}

export interface AcademyRepository {
  listProgress(): Promise<AcademyProgress[]>;
  /**
   * Marca una sección como vista. `allSectionKeys` son las secciones de la lección según el
   * contenido: la lección queda leída solo cuando las contiene todas (RF-22).
   */
  markSectionRead(input: {
    moduleKey: string;
    lessonKey: string;
    sectionKey: string;
    allSectionKeys: readonly string[];
  }): Promise<AcademyProgress>;
  listQuizResults(): Promise<QuizResult[]>;
  /** Suma un intento y conserva el mejor puntaje (D-13: reintentos ilimitados). */
  recordQuizAttempt(attempt: QuizAttempt): Promise<QuizResult>;
}

function percent(correct: number, total: number): number {
  return total === 0 ? 0 : Math.round((100 * correct) / total);
}

export function createAcademyRepository(getDb: DbSource): AcademyRepository {
  return {
    async listProgress() {
      const db = await getDb();
      return db.getAll('academy_progress');
    },

    async markSectionRead({ moduleKey, lessonKey, sectionKey, allSectionKeys }) {
      if (!allSectionKeys.includes(sectionKey)) throw new RangeError('La sección no es de esta lección.');
      const db = await getDb();
      const transaction = db.transaction('academy_progress', 'readwrite');
      const store = transaction.objectStore('academy_progress');
      return commit(transaction, async () => {
        const current = await store.get(lessonKey);
        const read = new Set(current?.sectionsRead ?? []);
        read.add(sectionKey);
        const next: AcademyProgress = {
          lessonKey,
          moduleKey,
          sectionsRead: [...read].sort(),
          completed: current?.completed === true || allSectionKeys.every((key) => read.has(key)),
        };
        await store.put(next);
        return next;
      });
    },

    async listQuizResults() {
      const db = await getDb();
      return db.getAll('quiz_results');
    },

    async recordQuizAttempt({ moduleKey, correct, total, passed, contentVersion }) {
      if (!Number.isInteger(correct) || !Number.isInteger(total) || total <= 0 || correct < 0 || correct > total) {
        throw new RangeError('Puntaje inválido.');
      }
      const db = await getDb();
      const transaction = db.transaction('quiz_results', 'readwrite');
      const store = transaction.objectStore('quiz_results');
      return commit(transaction, async () => {
        const current = await store.get(moduleKey);
        const pct = percent(correct, total);
        const better = current === undefined || pct > current.bestScorePct;
        const next: QuizResult = {
          moduleKey,
          bestCorrect: better ? correct : current.bestCorrect,
          bestTotal: better ? total : current.bestTotal,
          bestScorePct: better ? pct : current.bestScorePct,
          passed: current?.passed === true || passed,
          attempts: (current?.attempts ?? 0) + 1,
          contentVersion: better ? contentVersion : current.contentVersion,
        };
        await store.put(next);
        return next;
      });
    },
  };
}
