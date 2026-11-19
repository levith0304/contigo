/** Libro de monedas (RF-25 a RF-27, RNF-4, AC-5.1 a AC-5.3) sobre IndexedDB simulado. */
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { balanceOf, dayOf, lessonReward, quizReward, REWARDS, spendCheck } from '../coins';
import { createCoinLedger, entryHash, GENESIS_HASH, verifyChain } from './coin-ledger';
import { openDataDb } from './db';
import { resetIndexedDb } from './test-fixtures';
import type { CoinEntry } from './types';

beforeEach(resetIndexedDb);

const TODAY = '2026-11-18';
const TOMORROW = '2026-11-19';
const ledger = () => createCoinLedger(openDataDb);

describe('reglas de ganancia (AC-5.1, AC-5.2)', () => {
  it('lección: 10 la primera vez y una sola vez; repetir paga 2', async () => {
    const book = ledger();
    expect(await book.append((e) => lessonReward(e, 'm1-l1', false, TODAY), TODAY)).toMatchObject({ kind: 'earn_lesson_first', amount: 10 });
    expect(await book.append((e) => lessonReward(e, 'm1-l1', false, TODAY), TODAY)).toBeNull();
    expect(await book.append((e) => lessonReward(e, 'm1-l1', true, TODAY), TODAY)).toMatchObject({ kind: 'earn_lesson_repeat', amount: 2 });
    expect(balanceOf(await book.list())).toBe(12);
  });

  it('no hay repetición sin una primera vez pagada', async () => {
    expect(await ledger().append((e) => lessonReward(e, 'm1-l1', true, TODAY), TODAY)).toBeNull();
  });

  it('evaluación: 4 por acierto la primera vez que se aprueba; mejor puntaje, más monedas', async () => {
    expect(quizReward([], 'm1', 5, true, TODAY)).toMatchObject({ amount: 20 });
    expect(quizReward([], 'm1', 4, true, TODAY)).toMatchObject({ amount: 16 });
    // Reprobar nunca paga.
    expect(quizReward([], 'm1', 3, false, TODAY)).toBeNull();
    const book = ledger();
    await book.append((e) => quizReward(e, 'm1', 4, true, TODAY), TODAY);
    // Mejorar después no paga la diferencia: es una repetición.
    expect(await book.append((e) => quizReward(e, 'm1', 5, true, TODAY), TODAY)).toMatchObject({ kind: 'earn_quiz_repeat', amount: 2 });
  });

  it('tope diario de 10 por repeticiones; al día siguiente vuelve; la primera vez no tiene tope', async () => {
    const book = ledger();
    await book.append((e) => lessonReward(e, 'm1-l1', false, TODAY), TODAY);
    const repeat = () => book.append((e) => lessonReward(e, 'm1-l1', true, TODAY), TODAY);
    for (let i = 0; i < 5; i += 1) expect(await repeat()).toMatchObject({ amount: 2 });
    expect(await repeat()).toBeNull();
    // Primera vez de otra lección: sin tope.
    expect(await book.append((e) => lessonReward(e, 'm1-l2', false, TODAY), TODAY)).toMatchObject({ amount: 10 });
    expect(await book.append((e) => lessonReward(e, 'm1-l1', true, TOMORROW), TOMORROW)).toMatchObject({ amount: 2 });
  });

  it('el día es el de Ciudad de México (reloj simulado)', () => {
    // 2026-11-19 03:00 UTC = 2026-11-18 21:00 en Ciudad de México.
    expect(dayOf(new Date(Date.UTC(2026, 10, 19, 3)))).toBe('2026-11-18');
    expect(dayOf(new Date(Date.UTC(2026, 10, 19, 7)))).toBe('2026-11-19');
  });

  it('el máximo de la primera vez es 200 (10 lecciones × 10 + 5 temas × 20)', async () => {
    const book = ledger();
    for (let m = 1; m <= 5; m += 1) {
      for (let l = 1; l <= 2; l += 1) await book.append((e) => lessonReward(e, `m${m}-l${l}`, false, TODAY), TODAY);
      await book.append((e) => quizReward(e, `m${m}`, 5, true, TODAY), TODAY);
    }
    expect(balanceOf(await book.list())).toBe(200);
    expect(REWARDS.lessonFirst * 10 + REWARDS.quizPerCorrect * 5 * 5).toBe(200);
  });
});

describe('gasto y desbloqueo (RF-26, AC-5.4)', () => {
  async function earn(amount: number) {
    const book = ledger();
    let lesson = 0;
    while (balanceOf(await book.list()) < amount) {
      lesson += 1;
      await book.append((e) => lessonReward(e, `m9-l${lesson}`, false, TODAY), TODAY);
    }
    return book;
  }

  it('con saldo suficiente: gasto y desbloqueo juntos; el mismo formato no se compra dos veces', async () => {
    const book = await earn(60);
    const spent = await book.unlock('f1', (e) => { const c = spendCheck(e, 'f1', 50); return c.ok ? c.draft : null; }, TODAY);
    expect(spent).toMatchObject({ kind: 'spend_format', amount: -50, refKey: 'f1' });
    expect(await book.listUnlocked()).toEqual([{ formatKey: 'f1', ledgerEntryId: spent!.entryId }]);
    expect(balanceOf(await book.list())).toBe(10);
    expect(spendCheck(await book.list(), 'f1', 50)).toEqual({ ok: false, reason: 'owned' });
  });

  it('sin saldo suficiente no se desbloquea ni se escribe nada', async () => {
    const book = await earn(40);
    expect(spendCheck(await book.list(), 'f1', 50)).toEqual({ ok: false, reason: 'insufficient' });
    const before = await book.list();
    expect(await book.unlock('f1', (e) => { const c = spendCheck(e, 'f1', 50); return c.ok ? c.draft : null; }, TODAY)).toBeNull();
    expect(await book.list()).toEqual(before);
    expect(await book.listUnlocked()).toEqual([]);
  });

  it('dos pestañas a la vez: el saldo nunca queda negativo y cada formato se paga una vez', async () => {
    const book = await earn(60);
    const tabA = createCoinLedger(openDataDb);
    const tabB = createCoinLedger(openDataDb);
    const buy = (tab: typeof book, key: string) => tab.unlock(key, (e) => { const c = spendCheck(e, key, 50); return c.ok ? c.draft : null; }, TODAY);
    const results = await Promise.all([buy(tabA, 'f1'), buy(tabB, 'f2'), buy(tabA, 'f1')]);
    expect(results.filter((r) => r !== null)).toHaveLength(1);
    const entries = await book.list();
    expect(balanceOf(entries)).toBe(10);
    expect(await verifyChain(entries)).toEqual({ ok: true });
  });
});

describe('cadena de hashes (AC-5.3)', () => {
  async function filled(): Promise<CoinEntry[]> {
    const book = ledger();
    await book.append((e) => lessonReward(e, 'm1-l1', false, TODAY), TODAY);
    await book.append((e) => quizReward(e, 'm1', 5, true, TODAY), TODAY);
    await book.append((e) => lessonReward(e, 'm1-l1', true, TODAY), TODAY);
    return book.list();
  }

  it('saldo = suma del historial; la cadena es válida y empieza en el génesis', async () => {
    const entries = await filled();
    expect(entries.map((e) => e.seq)).toEqual([1, 2, 3]);
    expect(entries[0]!.prevHash).toBe(GENESIS_HASH);
    expect(entries[1]!.prevHash).toBe(entries[0]!.hash);
    expect(balanceOf(entries)).toBe(32);
    expect(await verifyChain(entries)).toEqual({ ok: true });
  });

  it.each<[string, (entries: CoinEntry[]) => CoinEntry[]]>([
    ['cambiar un monto', (e) => e.map((x) => (x.seq === 2 ? { ...x, amount: 999 } : x))],
    ['cambiar un monto y recalcular SU hash', (e) => e.map((x) => (x.seq === 1 ? { ...x, amount: 500 } : x))],
    ['borrar un asiento del medio', (e) => e.filter((x) => x.seq !== 2)],
    ['agregar un asiento inventado al final', (e) => [...e, { ...e[2]!, seq: 4, entryId: 'x', prevHash: e[2]!.hash }]],
    ['cambiar el día', (e) => e.map((x) => (x.seq === 3 ? { ...x, occurredOn: '2020-01-01' } : x))],
    ['convertir un gasto en ganancia (signo)', (e) => e.map((x) => (x.seq === 1 ? { ...x, kind: 'spend_format' as const } : x))],
    ['quitar la marca de una sola vez', (e) => e.map((x) => (x.seq === 1 ? (({ uniq: _u, ...rest }) => rest)(x) : x))],
  ])('detecta: %s', async (_name, tamper) => {
    const entries = await filled();
    let changed = tamper(entries);
    if (_name.includes('recalcular')) {
      changed = await Promise.all(changed.map(async (x) => (x.seq === 1 ? { ...x, hash: await entryHash(x) } : x)));
    }
    expect((await verifyChain(changed)).ok).toBe(false);
  });

  it('solo agregar: el repositorio no tiene forma de cambiar ni borrar asientos', () => {
    expect(Object.keys(ledger()).sort()).toEqual(['append', 'list', 'listUnlocked', 'unlock']);
  });

  it('los asientos no guardan la hora: solo el día', async () => {
    const [entry] = await filled();
    expect(Object.keys(entry!).sort()).toEqual(['amount', 'entryId', 'hash', 'kind', 'occurredOn', 'prevHash', 'refKey', 'seq', 'uniq']);
    expect(entry!.occurredOn).toBe(TODAY);
  });
});
