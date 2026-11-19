/** Contrato §9: `iter` bajo se puede leer, se avisa y se recalibra tras desbloquear (E-11). */
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { encodeUtf8, randomBytes } from '../crypto/bytes';
import { deriveKek } from '../crypto/kdf';
import { wrapWithDeviceKey, wrapWithKek } from '../crypto/wrap';
import type { CryptoMetaV1 } from '../storage/types';
import { createHarness, PIN, WRONG, type Harness } from './test-harness';

let h: Harness;
const LOW_ITER = 1000;

beforeEach(async () => {
  h = await createHarness();
  await h.setUpLocked();
  // Registro con `iter` bajo pero envoltura coherente, como si viniera de un error de versión.
  const meta = await h.stored();
  const salt = randomBytes(32);
  const kek = await deriveKek(encodeUtf8(PIN), salt, LOW_ITER);
  const wrapped = await wrapWithDeviceKey(meta.dk as CryptoKey, await wrapWithKek(kek, randomBytes(32), 1), 1);
  const low: CryptoMetaV1 = {
    ...meta,
    kdf: { ...meta.kdf, iter: LOW_ITER, salt },
    deks: [{ kid: 1, state: 'active', wrapped }],
  };
  await h.db.put('crypto_meta', low);
});
afterEach(() => {
  vi.restoreAllMocks();
  h.dispose();
});

it('abre, recalibra y lo informa para el aviso E-11', async () => {
  await expect(h.controller.unlock(PIN)).resolves.toEqual({ status: 'unlocked', kdfUpgraded: true });
  const after = await h.stored();
  expect(after.kdf.iter).toBeGreaterThanOrEqual(600_000);
  expect(after.lockout.fails).toBe(0);

  h.controller.lock();
  await expect(h.controller.unlock(WRONG)).resolves.toEqual({ status: 'incorrect' });
  await expect(h.controller.unlock(PIN)).resolves.toEqual({ status: 'unlocked', kdfUpgraded: false });
});

it('con el PIN incorrecto no recalibra nada', async () => {
  await expect(h.controller.unlock(WRONG)).resolves.toEqual({ status: 'incorrect' });
  expect((await h.stored()).kdf.iter).toBe(LOW_ITER);
});

it('si no se puede escribir, abre igual y lo reintenta en el siguiente desbloqueo', async () => {
  const target = h.make({ ...h.repository, replace: () => Promise.reject(new Error('sin espacio')) });
  await expect(target.unlock(PIN)).resolves.toEqual({ status: 'unlocked', kdfUpgraded: false });
  expect((await h.stored()).kdf.iter).toBe(LOW_ITER);
  target.dispose();
});

it('recalibrar no envía el conteo de intentos', async () => {
  const replace = vi.spyOn(h.repository, 'replace');
  const target = h.make(h.repository);
  await target.unlock(PIN);
  expect(replace).toHaveBeenCalledTimes(1);
  expect(replace.mock.calls[0]?.[0]).not.toHaveProperty('lockout');
  target.dispose();
});
