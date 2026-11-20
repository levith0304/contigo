/**
 * Restaurar monedas del respaldo en este dispositivo (RF-31): solo agrega, no duplica premios
 * ni formatos, respeta el saldo y deja el libro íntegro. Usa IndexedDB simulado.
 */
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { coinsStore, importCoins } from './coins';

describe('importCoins (restaurar el libro desde el respaldo)', () => {
  it('agrega movimientos nuevos, no duplica el primer premio y cobra un formato solo si alcanza', async () => {
    const added = await importCoins([
      { kind: 'earn_lesson_first', amount: 10, refKey: 'm1-l1', occurredOn: '2026-11-01' },
      { kind: 'earn_lesson_first', amount: 10, refKey: 'm1-l1', occurredOn: '2026-11-02' },
      { kind: 'spend_format', amount: -50, refKey: 'f1', occurredOn: '2026-11-03' },
      { kind: 'earn_quiz_first', amount: 20, refKey: 'm1', occurredOn: '2026-11-03' },
      { kind: 'earn_quiz_first', amount: 20, refKey: 'm2', occurredOn: '2026-11-03' },
      { kind: 'earn_quiz_first', amount: 20, refKey: 'm3', occurredOn: '2026-11-03' },
      { kind: 'spend_format', amount: -50, refKey: 'f1', occurredOn: '2026-11-04' },
    ]);
    // Primer premio de m1-l1 (1), repetidos de ese premio no existen; m1, m2, m3 (3); f1 una sola vez (1).
    // Entradas: 10 (m1-l1) + 20 x3 + el gasto de f1. El segundo f1 y el segundo m1-l1 no se agregan.
    expect(added).toBe(5);
    const entries = await coinsStore.list();
    const balance = entries.reduce((sum, entry) => sum + entry.amount, 0);
    expect(balance).toBe(10 + 60 - 50);
    expect((await coinsStore.listUnlocked()).map((unlock) => unlock.formatKey)).toEqual(['f1']);
  });

  it('importar otra vez lo mismo no agrega nada', async () => {
    const again = await importCoins([
      { kind: 'earn_lesson_first', amount: 10, refKey: 'm1-l1', occurredOn: '2026-11-01' },
      { kind: 'spend_format', amount: -50, refKey: 'f1', occurredOn: '2026-11-03' },
    ]);
    expect(again).toBe(0);
  });
});
