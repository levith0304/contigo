/**
 * Reglas de las monedas (RF-25, RF-26, RNF-4; `fase-5-decisiones.md`, D-13). Funciones puras:
 * reciben el libro y devuelven el borrador del asiento, o `null` si no corresponde nada.
 *
 * - Solo se gana por lección leída completa o por aprobar la evaluación (RNF-4).
 * - La primera vez paga completo y una sola vez; repetir paga 2 con tope de 10 al día.
 * - Sin dinero real, sin compra de monedas, sin nada aleatorio (AC-5.5).
 */
import type { CoinDraft, CoinEntry } from '../storage';

export const REWARDS = {
  lessonFirst: 10,
  lessonRepeat: 2,
  quizPerCorrect: 4,
  quizRepeat: 2,
  /** Tope diario SOLO para repeticiones. */
  dailyRepeatCap: 10,
} as const;

export const TIME_ZONE = 'America/Mexico_City';

/** `AAAA-MM-DD` del día en Ciudad de México. */
export function dayOf(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function balanceOf(entries: readonly CoinEntry[]): number {
  return entries.reduce((total, entry) => total + entry.amount, 0);
}

const isRepeat = (entry: CoinEntry): boolean => entry.kind === 'earn_lesson_repeat' || entry.kind === 'earn_quiz_repeat';

/** Cuánto queda del tope diario de repeticiones. */
export function repeatRoomToday(entries: readonly CoinEntry[], today: string): number {
  const used = entries.filter((entry) => isRepeat(entry) && entry.occurredOn === today).reduce((total, entry) => total + entry.amount, 0);
  return Math.max(0, REWARDS.dailyRepeatCap - used);
}

const has = (entries: readonly CoinEntry[], kind: CoinEntry['kind'], refKey: string): boolean =>
  entries.some((entry) => entry.kind === kind && entry.refKey === refKey);

function repeatDraft(entries: readonly CoinEntry[], today: string, kind: 'earn_lesson_repeat' | 'earn_quiz_repeat', refKey: string, amount: number): CoinDraft | null {
  const credited = Math.min(amount, repeatRoomToday(entries, today));
  return credited > 0 ? { kind, amount: credited, refKey, unique: false } : null;
}

/**
 * Lección leída completa. `repeat`: en esta visita se volvieron a ver todas las partes de una lección
 * que ya estaba leída antes de empezarla.
 */
export function lessonReward(entries: readonly CoinEntry[], lessonKey: string, repeat: boolean, today: string): CoinDraft | null {
  if (!repeat) {
    return has(entries, 'earn_lesson_first', lessonKey) ? null : { kind: 'earn_lesson_first', amount: REWARDS.lessonFirst, refKey: lessonKey, unique: true };
  }
  // Una repetición exige que la primera vez ya se haya pagado.
  if (!has(entries, 'earn_lesson_first', lessonKey)) return null;
  return repeatDraft(entries, today, 'earn_lesson_repeat', lessonKey, REWARDS.lessonRepeat);
}

/** Resultado de una evaluación. Reprobar no paga nada. */
export function quizReward(
  entries: readonly CoinEntry[],
  moduleKey: string,
  correct: number,
  passed: boolean,
  today: string,
): CoinDraft | null {
  if (!passed || !Number.isInteger(correct) || correct <= 0) return null;
  if (!has(entries, 'earn_quiz_first', moduleKey)) {
    return { kind: 'earn_quiz_first', amount: REWARDS.quizPerCorrect * correct, refKey: moduleKey, unique: true };
  }
  return repeatDraft(entries, today, 'earn_quiz_repeat', moduleKey, REWARDS.quizRepeat);
}

export type SpendCheck = { ok: true; draft: CoinDraft } | { ok: false; reason: 'owned' | 'insufficient' | 'not-for-sale' };

/** Gasto para desbloquear un formato de pago. Nunca deja el saldo negativo. */
export function spendCheck(entries: readonly CoinEntry[], formatKey: string, price: number): SpendCheck {
  if (!Number.isInteger(price) || price <= 0) return { ok: false, reason: 'not-for-sale' };
  if (has(entries, 'spend_format', formatKey)) return { ok: false, reason: 'owned' };
  if (balanceOf(entries) < price) return { ok: false, reason: 'insufficient' };
  return { ok: true, draft: { kind: 'spend_format', amount: -price, refKey: formatKey, unique: true } };
}
