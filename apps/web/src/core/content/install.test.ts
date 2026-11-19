/** AC-1.10: rechazado no se instala y se conserva el anterior. */
import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { createContentRepository } from '../storage/content-repository';
import { openDataDb } from '../storage/db';
import { makeManifest, resetIndexedDb } from '../storage/test-fixtures';
import { flip, generatePair, makeRelease } from './test-support';
import { verifyContentPackage } from './verify';

it('flujo completo con el repositorio', async () => {
  resetIndexedDb();
  const pair = await generatePair();
  const db = await openDataDb();
  const repository = createContentRepository(() => Promise.resolve(db));
  const install = async (parts: Awaited<ReturnType<typeof makeRelease>>): Promise<boolean> => {
    const result = await verifyContentPackage(parts, [pair.publicKey]);
    if (!result.ok) return false;
    const manifest = result.manifest as ReturnType<typeof makeManifest>;
    await repository.savePending({ manifest, sha256: result.sha256 });
    await repository.activatePending({ version: result.version, sha256: result.sha256 });
    return true;
  };

  await expect(install(await makeRelease(pair.privateKey, 2))).resolves.toBe(true);
  const good = await makeRelease(pair.privateKey, 3);
  await expect(install({ ...good, signature: flip(good.signature) })).resolves.toBe(false);
  await expect(install({ ...good, packageBytes: flip(good.packageBytes, 20) })).resolves.toBe(false);

  expect((await repository.readActive())?.version).toBe(2);
  await expect(repository.readPending()).resolves.toBeUndefined();
  await expect(install(good)).resolves.toBe(true);
  expect((await repository.readActive())?.version).toBe(3);
  db.close();
});
