/**
 * Libro de monedas (RF-25, RF-26, RF-27, RNF-4; `indexeddb-schema.md` §3.4, §3.5 y §12).
 *
 * - **Solo agregar:** este repositorio usa únicamente `add()`. Nunca `put()` ni `delete()` sobre el
 *   libro. Borrarlo todo solo lo hace "Borrar mis datos" (borra la base entera).
 * - **Cadena de hashes (AC-5.3):** cada asiento lleva `seq`, `prevHash` y `hash`. `verifyChain` detecta
 *   cualquier cambio, inserción o borrado hecho por fuera de la app. Detecta, no impide (C-07).
 * - **Concurrencia entre pestañas:** el hash se calcula con WebCrypto, que no puede esperarse dentro de
 *   una transacción de IndexedDB. Por eso: se lee el libro, se decide y se calcula el hash, y en la
 *   transacción de escritura se comprueba que el último `seq` siga siendo el mismo. Si otra pestaña
 *   escribió en medio, se reintenta con el libro nuevo. El índice único de `seq` es la red de seguridad.
 * - **Una sola vez:** el índice único parcial `uniq` impide dos "primera vez" iguales o dos gastos del
 *   mismo formato, aunque dos pestañas lo intenten a la vez.
 */
import type { DbSource } from './db';
import { StorageError } from './errors';
import { commit } from './transaction';
import type { CoinEntry, CoinKind, UnlockedFormat } from './types';

export const GENESIS_HASH = '0'.repeat(64);
const MAX_ATTEMPTS = 5;

/** Lo que decide la regla de negocio. El repositorio pone `seq`, `prevHash`, `hash` y el id. */
export interface CoinDraft {
  kind: CoinKind;
  amount: number;
  refKey: string;
  /** Pone `uniq` (`earn_*_first` y `spend_format`). */
  unique: boolean;
}

function hex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** SHA-256 de los campos del asiento, en un orden fijo (v1). */
export async function entryHash(entry: Omit<CoinEntry, 'hash' | 'uniq'>): Promise<string> {
  const canonical = JSON.stringify([
    1,
    entry.seq,
    entry.entryId,
    entry.kind,
    entry.amount,
    entry.refKey,
    entry.occurredOn,
    entry.prevHash,
  ]);
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical)));
}

const SIGN: Readonly<Record<CoinKind, 1 | -1>> = {
  earn_lesson_first: 1,
  earn_lesson_repeat: 1,
  earn_quiz_first: 1,
  earn_quiz_repeat: 1,
  spend_format: -1,
};
const UNIQUE_KINDS: ReadonlySet<CoinKind> = new Set(['earn_lesson_first', 'earn_quiz_first', 'spend_format']);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type ChainCheck = { ok: true } | { ok: false; atSeq: number };

/**
 * Comprueba la cadena completa: `seq` 1..n sin huecos, cada `prevHash` igual al `hash` anterior, cada
 * `hash` correcto, signo y forma de cada asiento. `entries` en cualquier orden.
 */
export async function verifyChain(entries: readonly CoinEntry[]): Promise<ChainCheck> {
  const sorted = [...entries].sort((a, b) => a.seq - b.seq);
  let previous = GENESIS_HASH;
  for (const [index, entry] of sorted.entries()) {
    const expectedSeq = index + 1;
    const sign = SIGN[entry.kind];
    const wellFormed =
      entry.seq === expectedSeq &&
      sign !== undefined &&
      Number.isSafeInteger(entry.amount) &&
      entry.amount !== 0 &&
      Math.sign(entry.amount) === sign &&
      typeof entry.refKey === 'string' &&
      typeof entry.occurredOn === 'string' &&
      DAY.test(entry.occurredOn) &&
      entry.prevHash === previous &&
      (UNIQUE_KINDS.has(entry.kind) ? entry.uniq === `${entry.kind}:${entry.refKey}` : entry.uniq === undefined);
    if (!wellFormed || (await entryHash(entry)) !== entry.hash) return { ok: false, atSeq: entry.seq ?? expectedSeq };
    previous = entry.hash;
  }
  return { ok: true };
}

export interface CoinLedger {
  list(): Promise<CoinEntry[]>;
  listUnlocked(): Promise<UnlockedFormat[]>;
  /**
   * Agrega un asiento. `decide` recibe el libro actual (ordenado por `seq`) y devuelve el borrador, o
   * `null` si no corresponde nada. Devuelve el asiento guardado, o `null` si no se guardó nada (la
   * regla dijo que no, o ya existía ese "una sola vez").
   */
  append(decide: (entries: readonly CoinEntry[]) => CoinDraft | null, today: string): Promise<CoinEntry | null>;
  /**
   * Gasto + desbloqueo en UNA transacción (§3.5). `decide` comprueba saldo y precio con el libro
   * actual. Devuelve el asiento de gasto o `null`.
   */
  unlock(formatKey: string, decide: (entries: readonly CoinEntry[]) => CoinDraft | null, today: string): Promise<CoinEntry | null>;
}

export function createCoinLedger(getDb: DbSource): CoinLedger {
  async function readLedger(): Promise<CoinEntry[]> {
    const db = await getDb();
    const entries = await db.getAllFromIndex('coin_ledger', 'seq');
    return entries;
  }

  async function build(draft: CoinDraft, entries: readonly CoinEntry[], today: string): Promise<CoinEntry> {
    if (!DAY.test(today)) throw new RangeError('Día inválido.');
    if (!Number.isSafeInteger(draft.amount) || draft.amount === 0 || Math.sign(draft.amount) !== SIGN[draft.kind]) {
      throw new RangeError('Monto inválido.');
    }
    if (draft.unique !== UNIQUE_KINDS.has(draft.kind)) throw new RangeError('Unicidad incoherente con el tipo.');
    const last = entries[entries.length - 1];
    const base = {
      entryId: crypto.randomUUID(),
      seq: (last?.seq ?? 0) + 1,
      kind: draft.kind,
      amount: draft.amount,
      refKey: draft.refKey,
      occurredOn: today,
      prevHash: last?.hash ?? GENESIS_HASH,
    };
    const hash = await entryHash(base);
    return { ...base, hash, ...(draft.unique ? { uniq: `${draft.kind}:${draft.refKey}` } : {}) };
  }

  /** Escribe si el libro no cambió desde que se leyó. `retry`: otra pestaña escribió en medio. */
  async function write(entry: CoinEntry, unlocked: UnlockedFormat | null): Promise<'saved' | 'retry' | 'duplicate'> {
    const db = await getDb();
    const transaction = db.transaction(['coin_ledger', 'unlocked_formats'], 'readwrite');
    const ledger = transaction.objectStore('coin_ledger');
    try {
      return await commit(transaction, async () => {
        const cursor = await ledger.index('seq').openCursor(null, 'prev');
        // Sin escribir nada: la transacción termina vacía y se vuelve a leer el libro.
        if ((cursor?.value.seq ?? 0) !== entry.seq - 1) return 'retry' as const;
        if (entry.uniq !== undefined && (await ledger.index('uniq').count(entry.uniq)) > 0) return 'duplicate' as const;
        await ledger.add(entry);
        if (unlocked !== null) await transaction.objectStore('unlocked_formats').add(unlocked);
        return 'saved' as const;
      });
    } catch (error) {
      // Carrera con otra pestaña en un índice único (`seq` o `uniq`): se reintenta con el libro nuevo.
      const cause = error instanceof StorageError ? error.cause : error;
      if (cause instanceof Error && cause.name === 'ConstraintError') return 'retry';
      throw error;
    }
  }

  async function run(
    decide: (entries: readonly CoinEntry[]) => CoinDraft | null,
    today: string,
    formatKey: string | null,
  ): Promise<CoinEntry | null> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const entries = await readLedger();
      const draft = decide(entries);
      if (draft === null) return null;
      const entry = await build(draft, entries, today);
      const result = await write(entry, formatKey === null ? null : { formatKey, ledgerEntryId: entry.entryId });
      if (result === 'saved') return entry;
      if (result === 'duplicate') return null;
    }
    throw new Error('El libro de monedas cambió demasiadas veces seguidas.');
  }

  return {
    list: readLedger,
    async listUnlocked() {
      const db = await getDb();
      return db.getAll('unlocked_formats');
    },
    append: (decide, today) => run(decide, today, null),
    unlock(formatKey, decide, today) {
      return run(
        (entries) => {
          const draft = decide(entries);
          if (draft === null) return null;
          if (draft.kind !== 'spend_format' || draft.refKey !== formatKey) throw new RangeError('Gasto incoherente con el formato.');
          return draft;
        },
        today,
        formatKey,
      );
    },
  };
}
