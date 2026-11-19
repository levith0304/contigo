/** Progreso y resultados de la Academia (RF-21, RF-22) sobre IndexedDB simulado. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { createAcademyRepository } from './academy-repository';
import { openDataDb } from './db';
import { resetIndexedDb } from './test-fixtures';

beforeEach(resetIndexedDb);

const repo = () => createAcademyRepository(openDataDb);
const SECTIONS = ['s1', 's2', 's3'];

describe('progreso de lectura (RF-22, AC-4.3)', () => {
  it('la lección queda leída solo cuando se vieron TODAS sus secciones', async () => {
    const academy = repo();
    const mark = (sectionKey: string) =>
      academy.markSectionRead({ moduleKey: 'm1', lessonKey: 'm1-l1', sectionKey, allSectionKeys: SECTIONS });

    expect((await mark('s1')).completed).toBe(false);
    // Se salta s2.
    expect((await mark('s3')).completed).toBe(false);
    expect((await mark('s3')).sectionsRead).toEqual(['s1', 's3']);
    expect((await mark('s2')).completed).toBe(true);
  });

  it('una vez leída, queda leída aunque el contenido agregue una sección', async () => {
    const academy = repo();
    await academy.markSectionRead({ moduleKey: 'm1', lessonKey: 'm1-l1', sectionKey: 's1', allSectionKeys: ['s1'] });
    const after = await academy.markSectionRead({
      moduleKey: 'm1',
      lessonKey: 'm1-l1',
      sectionKey: 's1',
      allSectionKeys: ['s1', 's2'],
    });
    expect(after.completed).toBe(true);
  });

  it('rechaza una sección que no es de la lección', async () => {
    await expect(
      repo().markSectionRead({ moduleKey: 'm1', lessonKey: 'm1-l1', sectionKey: 'x9', allSectionKeys: SECTIONS }),
    ).rejects.toBeInstanceOf(RangeError);
    await expect(repo().listProgress()).resolves.toEqual([]);
  });

  it('persiste entre aperturas de la base (equivale a recargar)', async () => {
    await repo().markSectionRead({ moduleKey: 'm2', lessonKey: 'm2-l1', sectionKey: 's1', allSectionKeys: ['s1'] });
    const reopened = createAcademyRepository(openDataDb);
    await expect(reopened.listProgress()).resolves.toEqual([
      { lessonKey: 'm2-l1', moduleKey: 'm2', sectionsRead: ['s1'], completed: true },
    ]);
  });

  it('marcas simultáneas de la misma lección no se pierden', async () => {
    const academy = repo();
    await Promise.all(
      SECTIONS.map((sectionKey) =>
        academy.markSectionRead({ moduleKey: 'm1', lessonKey: 'm1-l1', sectionKey, allSectionKeys: SECTIONS }),
      ),
    );
    await expect(academy.listProgress()).resolves.toEqual([
      { lessonKey: 'm1-l1', moduleKey: 'm1', sectionsRead: SECTIONS, completed: true },
    ]);
  });

  it('no guarda fechas en claro (hallazgo 3 de la Fase 2)', async () => {
    const saved = await repo().markSectionRead({ moduleKey: 'm1', lessonKey: 'm1-l1', sectionKey: 's1', allSectionKeys: SECTIONS });
    expect(Object.keys(saved).sort()).toEqual(['completed', 'lessonKey', 'moduleKey', 'sectionsRead']);
  });
});

describe('resultados de la evaluación (RF-21, D-13)', () => {
  const attempt = (correct: number, passed: boolean) => ({ moduleKey: 'm1', correct, total: 5, passed, contentVersion: 1 });

  it('cuenta intentos ilimitados y conserva el mejor puntaje', async () => {
    const academy = repo();
    expect(await academy.recordQuizAttempt(attempt(2, false))).toMatchObject({ bestScorePct: 40, passed: false, attempts: 1 });
    expect(await academy.recordQuizAttempt(attempt(4, true))).toMatchObject({ bestCorrect: 4, bestScorePct: 80, passed: true, attempts: 2 });
    // Un intento peor no baja el mejor ni quita el aprobado.
    const after = await academy.recordQuizAttempt(attempt(1, false));
    expect(after).toEqual({
      moduleKey: 'm1',
      bestCorrect: 4,
      bestTotal: 5,
      bestScorePct: 80,
      passed: true,
      attempts: 3,
      contentVersion: 1,
    });
    await expect(academy.listQuizResults()).resolves.toEqual([after]);
  });

  it('rechaza puntajes imposibles', async () => {
    await expect(repo().recordQuizAttempt({ moduleKey: 'm1', correct: 6, total: 5, passed: true, contentVersion: 1 })).rejects.toBeInstanceOf(
      RangeError,
    );
    await expect(repo().recordQuizAttempt({ moduleKey: 'm1', correct: 0, total: 0, passed: false, contentVersion: 1 })).rejects.toBeInstanceOf(
      RangeError,
    );
  });
});
