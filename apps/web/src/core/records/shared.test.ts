/** Revisión de seguridad de la Fase 3, hallazgo 2: escrituras en serie también entre pestañas. */
import { describe, expect, it } from 'vitest';
import { createQueue, WRITE_LOCK_NAME, type LockManagerLike } from './shared';

function fakeLocks() {
  const names: string[] = [];
  let held = false;
  let overlaps = 0;
  const locks: LockManagerLike = {
    async request<T>(name: string, callback: () => Promise<T>): Promise<T> {
      names.push(name);
      if (held) overlaps += 1;
      held = true;
      try {
        return await callback();
      } finally {
        held = false;
      }
    },
  };
  return { locks, names, overlaps: () => overlaps };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('cola de escrituras', () => {
  it('cada tarea toma el candado de nombre neutro, de una en una y en orden', async () => {
    const fake = fakeLocks();
    const run = createQueue(fake.locks);
    const order: number[] = [];
    await Promise.all(
      [30, 1, 10].map((ms, index) =>
        run(async () => {
          await sleep(ms);
          order.push(index);
        }),
      ),
    );
    expect(order).toEqual([0, 1, 2]);
    expect(fake.names).toEqual([WRITE_LOCK_NAME, WRITE_LOCK_NAME, WRITE_LOCK_NAME]);
    expect(WRITE_LOCK_NAME).toBe('p.w');
    expect(fake.overlaps()).toBe(0);
  });

  it('un error no detiene la cola y se entrega a quien llamó', async () => {
    const run = createQueue(fakeLocks().locks);
    const failed = run(async () => {
      throw new Error('falla');
    });
    await expect(failed).rejects.toThrow('falla');
    await expect(run(async () => 'sigue')).resolves.toBe('sigue');
  });

  it('sin Web Locks funciona como antes (solo dentro de la pestaña)', async () => {
    const run = createQueue(null);
    const order: number[] = [];
    await Promise.all([20, 1].map((ms, index) => run(async () => {
      await sleep(ms);
      order.push(index);
    })));
    expect(order).toEqual([0, 1]);
  });

  it('dos colas distintas (dos pestañas) con el mismo candado tampoco se intercalan', async () => {
    const fake = fakeLocks();
    // Candado real de exclusión: espera a que se libere.
    let tail: Promise<unknown> = Promise.resolve();
    const exclusive: LockManagerLike = {
      request<T>(name: string, callback: () => Promise<T>): Promise<T> {
        fake.names.push(name);
        const next = tail.then(callback, callback);
        tail = next.catch(() => undefined);
        return next;
      },
    };
    const tabA = createQueue(exclusive);
    const tabB = createQueue(exclusive);
    let inside = 0;
    let maxInside = 0;
    const task = async () => {
      inside += 1;
      maxInside = Math.max(maxInside, inside);
      await sleep(5);
      inside -= 1;
    };
    await Promise.all([tabA(task), tabB(task), tabA(task), tabB(task)]);
    expect(maxInside).toBe(1);
  });
});
