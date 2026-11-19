/** Montaje común de las pruebas del controlador. Solo lo importan los `*.test.ts`. */
import { createCryptoMetaRepository, type CryptoMetaRepository } from '../storage/crypto-meta-repository';
import { openDataDb, type DataDb } from '../storage/db';
import { resetIndexedDb } from '../storage/test-fixtures';
import type { CryptoMetaV1 } from '../storage/types';
import { createAccessController, type AccessController } from './access-controller';
import { createTestClock, type TestClock } from './test-clock';

export const PIN = '284751';
export const WRONG = '139758';
export const SECOND = 1000;
export const MINUTE = 60 * SECOND;

export interface Harness {
  db: DataDb;
  repository: CryptoMetaRepository;
  clock: TestClock;
  controller: AccessController;
  make(repository?: CryptoMetaRepository): AccessController;
  stored(): Promise<CryptoMetaV1>;
  create(value?: string): ReturnType<AccessController['createCredential']>;
  /** Alta, y deja el controlador bloqueado como tras reiniciar la app. */
  setUpLocked(): Promise<void>;
  dispose(): void;
}

export async function createHarness(): Promise<Harness> {
  resetIndexedDb();
  const db = await openDataDb();
  const repository = createCryptoMetaRepository(() => Promise.resolve(db));
  const clock = createTestClock();
  const calibrate = (): Promise<number> => Promise.resolve(600_000);
  const make = (repo: CryptoMetaRepository = repository): AccessController =>
    createAccessController({ repository: repo, clock, calibrate });

  const harness: Harness = {
    db,
    repository,
    clock,
    controller: make(),
    make,
    stored: async () => (await repository.read()) as CryptoMetaV1,
    create: (value = PIN) =>
      harness.controller.createCredential({ secret: { mode: 'pin', value }, confirmation: value }),
    async setUpLocked() {
      await harness.create();
      harness.controller.dispose();
      harness.controller = make();
      await harness.controller.refresh();
    },
    dispose() {
      harness.controller.dispose();
      db.close();
    },
  };
  return harness;
}
