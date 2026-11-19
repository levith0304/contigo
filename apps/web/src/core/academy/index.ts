/**
 * Reglas de la Academia (RF-21, RF-22, D-13), sin interfaz ni almacenamiento.
 */
import type { AcademyProgress, ContentModule, QuizResult } from '../storage';

type Question = ContentModule['questions'][number];

export interface QuestionFeedback {
  questionKey: string;
  chosenKey: string;
  correctKey: string;
  isCorrect: boolean;
}

export interface QuizScore {
  correct: number;
  total: number;
  /** Entero 0-100, para mostrar. */
  pct: number;
  passed: boolean;
  feedback: QuestionFeedback[];
}

/**
 * Corrige un intento. `answers`: clave de pregunta → clave de opción elegida; todas deben estar
 * respondidas. Se aprueba con `correct / total ≥ umbral` en aritmética entera, sin redondeos: con
 * 5 preguntas y 70 %, 4 aprueban (80 %) y 3 no (60 %).
 */
export function scoreQuiz(
  questions: readonly Question[],
  answers: Readonly<Record<string, string>>,
  passThresholdPct: number,
): QuizScore {
  const ordered = [...questions].sort((a, b) => a.position - b.position);
  const feedback = ordered.map((question) => {
    const chosenKey = answers[question.key];
    if (chosenKey === undefined) throw new RangeError('Falta responder una pregunta.');
    if (!question.options.some((option) => option.key === chosenKey)) throw new RangeError('Opción inválida.');
    const correctKey = question.options.find((option) => option.isCorrect)?.key;
    if (correctKey === undefined) throw new RangeError('Pregunta sin respuesta correcta.');
    return { questionKey: question.key, chosenKey, correctKey, isCorrect: chosenKey === correctKey };
  });
  const correct = feedback.filter((item) => item.isCorrect).length;
  const total = feedback.length;
  return {
    correct,
    total,
    pct: total === 0 ? 0 : Math.round((100 * correct) / total),
    passed: total > 0 && correct * 100 >= passThresholdPct * total,
    feedback,
  };
}

export type LessonState =
  | { status: 'unread' }
  | { status: 'in-progress'; read: number; total: number }
  | { status: 'read' };

export function lessonState(lesson: ContentModule['lessons'][number], progress: AcademyProgress | undefined): LessonState {
  if (progress?.completed === true) return { status: 'read' };
  const keys = new Set(lesson.sections.map((section) => section.key));
  const read = (progress?.sectionsRead ?? []).filter((key) => keys.has(key)).length;
  return read === 0 ? { status: 'unread' } : { status: 'in-progress', read, total: keys.size };
}

export interface ModuleSummary {
  lessonsRead: number;
  lessonsTotal: number;
  quiz: QuizResult | undefined;
}

export function moduleSummary(
  module: ContentModule,
  progress: readonly AcademyProgress[],
  results: readonly QuizResult[],
): ModuleSummary {
  const byLesson = new Map(progress.map((item) => [item.lessonKey, item]));
  return {
    lessonsRead: module.lessons.filter((lesson) => byLesson.get(lesson.key)?.completed === true).length,
    lessonsTotal: module.lessons.length,
    quiz: results.find((result) => result.moduleKey === module.key),
  };
}

/** Párrafos y listas de `bodyMd` (ver `content/academy.ts`). Se pinta como texto, nunca HTML. */
export type Block = { kind: 'p'; text: string } | { kind: 'ul'; items: string[] };

export function parseBody(bodyMd: string): Block[] {
  const blocks: Block[] = [];
  for (const chunk of bodyMd.split(/\n\s*\n/)) {
    const lines = chunk.split('\n').map((line) => line.trim()).filter((line) => line !== '');
    if (lines.length === 0) continue;
    if (lines.every((line) => line.startsWith('- '))) {
      blocks.push({ kind: 'ul', items: lines.map((line) => line.slice(2)) });
    } else {
      blocks.push({ kind: 'p', text: lines.join(' ') });
    }
  }
  return blocks;
}
