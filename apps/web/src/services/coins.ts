/**
 * Puente entre el libro de monedas y la interfaz (RF-25 a RF-27). Sin PIN: el libro está en claro y
 * no tiene datos del caso. Si la base no abre, la Academia y la denuncia siguen funcionando: solo no
 * se acreditan monedas, y la pantalla lo dice (RNF-7).
 */
import { useCallback, useEffect, useState } from 'react';
import { balanceOf, dayOf, lessonReward, quizReward, spendCheck } from '../core/coins';
import { createCoinLedger, verifyChain, type CoinEntry } from '../core/storage';
import { paidFormat } from '../content/formats';
import { sessionInternals } from './access';

const ledger = createCoinLedger(sessionInternals.db);
const today = (): string => dayOf(new Date());

/** Monedas acreditadas (0 si no correspondía o si no se pudo guardar). */
async function credited(write: () => Promise<CoinEntry | null>): Promise<number> {
  try {
    return (await write())?.amount ?? 0;
  } catch {
    return 0;
  }
}

export type UnlockResult = 'unlocked' | 'owned' | 'insufficient' | 'tampered' | 'not-for-sale' | 'failed';

export const coins = {
  rewardLesson(lessonKey: string, repeat: boolean): Promise<number> {
    const day = today();
    return credited(() => ledger.append((entries) => lessonReward(entries, lessonKey, repeat, day), day));
  },

  rewardQuiz(moduleKey: string, correct: number, passed: boolean): Promise<number> {
    const day = today();
    return credited(() => ledger.append((entries) => quizReward(entries, moduleKey, correct, passed, day), day));
  },

  async unlock(formatKey: string): Promise<UnlockResult> {
    const format = paidFormat(formatKey);
    if (format === undefined) return 'not-for-sale';
    try {
      // Con el historial alterado no se gasta (AC-5.3: se detecta y se avisa).
      if (!(await verifyChain(await ledger.list())).ok) return 'tampered';
      let reason: UnlockResult = 'failed';
      const day = today();
      const entry = await ledger.unlock(
        formatKey,
        (entries) => {
          const check = spendCheck(entries, formatKey, format.price);
          if (check.ok) return check.draft;
          reason = check.reason;
          return null;
        },
        day,
      );
      return entry === null ? (reason === 'failed' ? 'owned' : reason) : 'unlocked';
    } catch {
      return 'failed';
    }
  },
};

export interface CoinsData {
  readonly entries: readonly CoinEntry[];
  readonly balance: number;
  readonly unlocked: ReadonlySet<string>;
  /** `null` mientras se comprueba. */
  readonly intact: boolean | null;
  readonly loaded: boolean;
  readonly unavailable: boolean;
  reload(): void;
}

export function useCoins(): CoinsData {
  const [state, setState] = useState<Omit<CoinsData, 'reload'>>({
    entries: [],
    balance: 0,
    unlocked: new Set(),
    intact: null,
    loaded: false,
    unavailable: false,
  });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.all([ledger.list(), ledger.listUnlocked()])
      .then(async ([entries, unlocked]) => {
        const check = await verifyChain(entries);
        if (alive) {
          setState({
            entries,
            balance: balanceOf(entries),
            unlocked: new Set(unlocked.map((item) => item.formatKey)),
            intact: check.ok,
            loaded: true,
            unavailable: false,
          });
        }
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
