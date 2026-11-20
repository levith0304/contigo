/**
 * Puente entre el libro de monedas y la interfaz (RF-25 a RF-27). Sin PIN: el libro está en claro y
 * no tiene datos del caso. Si la base no abre, la Academia y la denuncia siguen funcionando: solo no
 * se acreditan monedas, y la pantalla lo dice (RNF-7).
 */
import { useCallback, useEffect, useState } from 'react';
import { balanceOf, dayOf, lessonReward, quizReward, spendCheck } from '../core/coins';
import { createCoinLedger, verifyChain, type CoinEntry, type CoinKind } from '../core/storage';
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

/** Lectura del libro para el respaldo de la cuenta (Fase 6). Solo lee; nunca escribe. */
export const coinsStore = {
  list: (): Promise<CoinEntry[]> => ledger.list(),
  listUnlocked: () => ledger.listUnlocked(),
};

export interface ImportedCoin {
  readonly kind: CoinKind;
  readonly amount: number;
  readonly refKey: string;
  /** `AAAA-MM-DD` del movimiento original, no el de hoy. */
  readonly occurredOn: string;
}

/**
 * Restaura movimientos del respaldo que este dispositivo no tiene (RF-31). Solo AGREGA: nunca cambia
 * ni borra un asiento. Un primer premio ya cobrado aquí no se duplica; un formato ya pagado tampoco.
 * Los gastos van después de los ingresos y solo se aceptan si el saldo local alcanza.
 * Devuelve cuántos asientos se agregaron. Si el historial local está alterado, no toca nada.
 */
export async function importCoins(items: readonly ImportedCoin[]): Promise<number> {
  if (!(await verifyChain(await ledger.list())).ok) throw new Error('tampered');
  const sorted = [...items].sort((a, b) => a.occurredOn.localeCompare(b.occurredOn) || Number(a.amount < 0) - Number(b.amount < 0));
  let added = 0;
  for (const item of sorted) {
    const unique = item.kind === 'earn_lesson_first' || item.kind === 'earn_quiz_first' || item.kind === 'spend_format';
    const draft = { kind: item.kind, amount: item.amount, refKey: item.refKey, unique };
    if (item.kind === 'spend_format') {
      const entry = await ledger.unlock(
        item.refKey,
        (entries) => {
          if (entries.some((e) => e.kind === 'spend_format' && e.refKey === item.refKey)) return null;
          const balance = entries.reduce((sum, e) => sum + e.amount, 0);
          return balance + item.amount < 0 ? null : draft;
        },
        item.occurredOn,
      );
      if (entry !== null) added += 1;
      continue;
    }
    const entry = await ledger.append(
      (entries) => {
        const same = entries.some(
          (e) => e.kind === item.kind && e.refKey === item.refKey && (unique || (e.occurredOn === item.occurredOn && e.amount === item.amount)),
        );
        return same ? null : draft;
      },
      item.occurredOn,
    );
    if (entry !== null) added += 1;
  }
  return added;
}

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
