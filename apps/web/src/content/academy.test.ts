/**
 * Contenido de la Academia (RF-20, RF-21, AC-4.1) y reglas de `core/academy` (D-13), más el
 * verificador de perfiles (RF-23).
 */
import { describe, expect, it } from 'vitest';
import { lessonState, moduleSummary, parseBody, scoreQuiz } from '../core/academy';
import { collectManifestIssues } from '../core/storage';
import { ACADEMY_MODULES, ACADEMY_REVIEW, lessonWordCount, PASS_THRESHOLD_PCT } from './academy';
import { BASELINE_CONTENT } from './baseline';
import { evaluateProfile, PROFILE_DISCLAIMER, PROFILE_SIGNALS } from './profile-check';

const GENDERED = /\b(sola|solo una|lista|segura|tranquila|víctima|acompañada|atenta|cansada|culpable)\b/i;

describe('contenido de la Academia (AC-4.1)', () => {
  it('tiene los 5 temas del documento original, en orden', () => {
    expect(ACADEMY_MODULES.map((module) => module.title)).toEqual([
      'Qué es el ciberacoso',
      'Perfiles falsos',
      'Privacidad',
      'Evidencias',
      'Denuncia',
    ]);
  });

  it('va en el paquete empaquetado y el manifiesto es válido (sin conexión, D-16)', () => {
    expect(BASELINE_CONTENT.modules).toEqual(ACADEMY_MODULES);
    expect(collectManifestIssues(BASELINE_CONTENT)).toEqual([]);
  });

  it('cada lección tiene como máximo 600 palabras', () => {
    for (const module of ACADEMY_MODULES) {
      for (const lesson of module.lessons) {
        const words = lessonWordCount(lesson);
        expect({ lesson: lesson.key, ok: words > 0 && words <= 600 }).toEqual({ lesson: lesson.key, ok: true });
      }
    }
  });

  it('usa claves opacas que no revelan el tema', () => {
    for (const module of ACADEMY_MODULES) {
      expect(module.key).toMatch(/^m\d+$/);
      for (const lesson of module.lessons) expect(lesson.key).toMatch(/^m\d+-l\d+$/);
    }
  });

  it('cada módulo termina en una evaluación de 5 preguntas con explicación y una sola correcta', () => {
    for (const module of ACADEMY_MODULES) {
      expect(module.passThresholdPct).toBe(70);
      expect(module.questions).toHaveLength(5);
      for (const question of module.questions) {
        expect(question.explanation).toBeTruthy();
        expect(question.options.filter((option) => option.isCorrect)).toHaveLength(1);
      }
    }
  });

  it('es borrador sin verificar hasta la revisión de D-18', () => {
    expect(ACADEMY_REVIEW).toEqual({ status: 'pending', reviewedAt: null });
  });

  it('el texto no marca género gramatical', () => {
    expect(JSON.stringify(ACADEMY_MODULES)).not.toMatch(GENDERED);
    expect(JSON.stringify(PROFILE_SIGNALS) + PROFILE_DISCLAIMER).not.toMatch(GENDERED);
  });
});

describe('puntaje de la evaluación (RF-21, D-13)', () => {
  const module = ACADEMY_MODULES[0]!;
  const correctAnswers = Object.fromEntries(
    module.questions.map((question) => [question.key, question.options.find((option) => option.isCorrect)!.key]),
  );
  const wrongKey = (questionKey: string) =>
    module.questions.find((question) => question.key === questionKey)!.options.find((option) => !option.isCorrect)!.key;
  const withWrong = (count: number) => {
    const answers = { ...correctAnswers };
    for (const question of module.questions.slice(0, count)) answers[question.key] = wrongKey(question.key);
    return answers;
  };

  it('4 de 5 (80 %) aprueba; 3 de 5 (60 %) no', () => {
    expect(scoreQuiz(module.questions, withWrong(1), PASS_THRESHOLD_PCT)).toMatchObject({ correct: 4, pct: 80, passed: true });
    expect(scoreQuiz(module.questions, withWrong(2), PASS_THRESHOLD_PCT)).toMatchObject({ correct: 3, pct: 60, passed: false });
  });

  it('el umbral exacto aprueba, sin errores de redondeo', () => {
    const questions = ACADEMY_MODULES.flatMap((item) => item.questions.map((question) => ({ ...question, key: `${item.key}${question.key}` })));
    const answers = Object.fromEntries(questions.map((question) => [question.key, question.options.find((option) => option.isCorrect)!.key]));
    for (const question of questions.slice(0, 7)) answers[question.key] = question.options.find((option) => !option.isCorrect)!.key;
    // 25 preguntas: 18 correctas = 72 %; con 70 % de umbral, aprueba. 17 (68 %) no.
    expect(scoreQuiz(questions, answers, 70)).toMatchObject({ correct: 18, passed: true });
    answers[questions[7]!.key] = questions[7]!.options.find((option) => !option.isCorrect)!.key;
    expect(scoreQuiz(questions, answers, 70)).toMatchObject({ correct: 17, passed: false });
  });

  it('la retroalimentación dice la elegida y la correcta de cada pregunta', () => {
    const score = scoreQuiz(module.questions, withWrong(1), PASS_THRESHOLD_PCT);
    expect(score.feedback).toHaveLength(5);
    expect(score.feedback[0]).toMatchObject({ isCorrect: false, correctKey: correctAnswers.q1 });
  });

  it('exige responder todas', () => {
    const { q1: _omit, ...partial } = correctAnswers;
    expect(() => scoreQuiz(module.questions, partial, PASS_THRESHOLD_PCT)).toThrow(RangeError);
  });
});

describe('estado de lecciones y módulos (RF-22)', () => {
  const module = ACADEMY_MODULES[0]!;
  const lesson = module.lessons[0]!;

  it('sin leer, en progreso y leída', () => {
    expect(lessonState(lesson, undefined)).toEqual({ status: 'unread' });
    expect(
      lessonState(lesson, { lessonKey: lesson.key, moduleKey: module.key, sectionsRead: ['s1'], completed: false }),
    ).toEqual({ status: 'in-progress', read: 1, total: lesson.sections.length });
    expect(lessonState(lesson, { lessonKey: lesson.key, moduleKey: module.key, sectionsRead: [], completed: true })).toEqual({
      status: 'read',
    });
  });

  it('el avance del módulo cuenta solo lecciones completas', () => {
    const summary = moduleSummary(
      module,
      [
        { lessonKey: 'm1-l1', moduleKey: 'm1', sectionsRead: ['s1', 's2', 's3'], completed: true },
        { lessonKey: 'm1-l2', moduleKey: 'm1', sectionsRead: ['s1'], completed: false },
      ],
      [],
    );
    expect(summary).toEqual({ lessonsRead: 1, lessonsTotal: 2, quiz: undefined });
  });

  it('el cuerpo se divide en párrafos y listas, sin HTML', () => {
    expect(parseBody('Uno\ndos.\n\n- a\n- b\n\n<b>tres</b>')).toEqual([
      { kind: 'p', text: 'Uno dos.' },
      { kind: 'ul', items: ['a', 'b'] },
      { kind: 'p', text: '<b>tres</b>' },
    ]);
  });
});

describe('verificador de perfiles (RF-23)', () => {
  const all = (answer: 'yes' | 'no' | 'unknown') => Object.fromEntries(PROFILE_SIGNALS.map((signal) => [signal.key, answer]));

  it('sin señales: pocas; nada respondido cuenta como "no sé"', () => {
    expect(evaluateProfile(all('no')).level).toBe('few');
    expect(evaluateProfile({}).level).toBe('few');
    expect(evaluateProfile(all('unknown'))).toMatchObject({ level: 'few', yesCount: 0 });
  });

  it('señales leves suman; una grave basta para "muchas"', () => {
    expect(evaluateProfile({ k1: 'yes', k3: 'yes', k4: 'yes' }).level).toBe('some');
    expect(evaluateProfile({ k6: 'yes' }).level).toBe('many');
    expect(evaluateProfile(all('yes'))).toMatchObject({ level: 'many', yesCount: PROFILE_SIGNALS.length });
  });

  it('siempre trae recomendaciones, y las específicas de cada señal marcada', () => {
    expect(evaluateProfile({}).recommendations.length).toBeGreaterThan(0);
    const result = evaluateProfile({ k11: 'yes' });
    expect(result.recommendations[0]).toContain('códigos');
  });
});
