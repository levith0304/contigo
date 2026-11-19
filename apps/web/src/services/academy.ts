/**
 * Puente entre el progreso de la Academia y la interfaz (RF-21, RF-22). No pide PIN: el progreso
 * está en claro y no contiene datos del caso.
 *
 * Si la base local no abre (modo privado, cuota), la Academia se puede leer igual: solo no se
 * guarda el avance, y la pantalla lo dice (RNF-7).
 */
import { useCallback, useEffect, useState } from 'react';
import { createAcademyRepository, type AcademyProgress, type QuizResult } from '../core/storage';
import { sessionInternals } from './access';

export const academyStore = createAcademyRepository(sessionInternals.db);

export interface AcademyData {
  readonly progress: readonly AcademyProgress[];
  readonly results: readonly QuizResult[];
  readonly loaded: boolean;
  /** No se pudo leer ni escribir el avance. */
  readonly unavailable: boolean;
  reload(): void;
}

export function useAcademyData(): AcademyData {
  const [state, setState] = useState<{
    progress: readonly AcademyProgress[];
    results: readonly QuizResult[];
    loaded: boolean;
    unavailable: boolean;
  }>({ progress: [], results: [], loaded: false, unavailable: false });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.all([academyStore.listProgress(), academyStore.listQuizResults()])
      .then(([progress, results]) => {
        if (alive) setState({ progress, results, loaded: true, unavailable: false });
      })
      .catch(() => {
        if (alive) setState((current) => ({ ...current, loaded: true, unavailable: true }));
      });
    return () => {
      alive = false;
    };
  }, [version]);

  const reload = useCallback(() => setVersion((value) => value + 1), []);
  return { ...state, reload };
}
