/**
 * RF-18 "Borrar mis datos" (D-09 modo A, AC-2.9) en Microsoft Edge real, sobre el build.
 *
 * AC-2.9: doble confirmación; después, IndexedDB y almacenamiento local quedan vacíos.
 * Modo A: se conserva el precaché (Cache Storage) y el service worker, para que la ayuda siga sin
 * internet. El SW está bloqueado en estas pruebas, así que su permanencia NO se verifica aquí.
 */
import { expect, test, type Page } from '@playwright/test';
import { open, openFormWithNewPin } from './helpers';

const PRECACHE = 'workbox-precache-v2-prueba';
const RUNTIME = 'cache-con-datos-prueba';

async function saveIncident(page: Page): Promise<void> {
  await page.getByLabel('¿Qué pasó?').fill('Registro que se va a borrar');
  await page.getByLabel('Enlace a una publicación o mensaje').fill('https://ejemplo.test/borrar');
  await page.getByRole('button', { name: 'Agregar enlace' }).click();
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('Guardado', { timeout: 30_000 });
}

/** Preferencias, sesión y dos cachés: una de precaché (se conserva) y otra que debe borrarse. */
async function seedBrowserState(page: Page): Promise<void> {
  await page.evaluate(
    async ({ precache, runtime }) => {
      localStorage.setItem('p.a', 't');
      sessionStorage.setItem('s.prueba', '1');
      await (await caches.open(precache)).put('/precache-prueba', new Response('shell'));
      await (await caches.open(runtime)).put('/datos-prueba', new Response('dato'));
    },
    { precache: PRECACHE, runtime: RUNTIME },
  );
}

interface BrowserState {
  databases: string[];
  stores: Record<string, number>;
  cryptoMeta: boolean;
  local: number;
  session: number;
  caches: string[];
}

/** Enumera TODO lo que la app puede guardar en el navegador (AC-2.9). */
function inspect(page: Page): Promise<BrowserState> {
  return page.evaluate(async () => {
    const databases = (await indexedDB.databases()).map((database) => database.name ?? '');
    const stores: Record<string, number> = {};
    let cryptoMeta = false;
    if (databases.includes('pwa-data')) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('pwa-data');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      for (const name of Array.from(db.objectStoreNames)) {
        stores[name] = await new Promise<number>((resolve, reject) => {
          const request = db.transaction(name).objectStore(name).count();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      }
      cryptoMeta = (stores.crypto_meta ?? 0) > 0;
      db.close();
    }
    return {
      databases,
      stores,
      cryptoMeta,
      local: localStorage.length,
      session: sessionStorage.length,
      caches: (await caches.keys()).sort(),
    };
  });
}

async function confirmWipe(page: Page): Promise<void> {
  await expect(page.locator('h1')).toHaveText('Borrar mis datos');
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.locator('h1')).toHaveText('¿Seguro que quieres borrar todo?');

  // Segunda confirmación: sin la palabra, no borra.
  await page.getByRole('button', { name: 'Borrar todo' }).click();
  await expect(page.getByText('Escribe BORRAR para confirmar.')).toBeVisible();
  await expect(page.getByLabel('Para confirmar, escribe BORRAR')).toBeFocused();
  expect((await inspect(page)).cryptoMeta).toBe(true);

  await page.getByLabel('Para confirmar, escribe BORRAR').fill('borrar');
  await page.getByRole('button', { name: 'Borrar todo' }).click();
  await expect(page.locator('h1')).toHaveText('Listo. Se borraron tus datos.', { timeout: 30_000 });
}

function expectWiped(state: BrowserState): void {
  // La app vuelve a abrir la base vacía al releer el acceso: puede existir, pero sin nada.
  expect(state.cryptoMeta).toBe(false);
  for (const [name, count] of Object.entries(state.stores)) expect({ name, count }).toEqual({ name, count: 0 });
  expect(state.local).toBe(0);
  expect(state.session).toBe(0);
  expect(state.caches).toEqual([PRECACHE]);
}

test.describe('Borrar mis datos (RF-18, AC-2.9)', () => {
  test('con la sesión abierta, desde Mi expediente', async ({ page }) => {
    await openFormWithNewPin(page);
    await saveIncident(page);
    await seedBrowserState(page);
    const before = await inspect(page);
    expect(before.cryptoMeta).toBe(true);
    expect(before.stores.secure_records).toBe(2);
    expect(before.caches).toEqual([RUNTIME, PRECACHE].sort());

    await page.getByRole('button', { name: 'Ver mi expediente' }).click();
    await page.getByRole('button', { name: 'Borrar mis datos' }).click();

    // Primera confirmación: Cancelar vuelve atrás sin borrar.
    await expect(page.locator('h1')).toHaveText('Borrar mis datos');
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.locator('h1')).toHaveText('Mi expediente');
    expect((await inspect(page)).stores.secure_records).toBe(2);

    await page.getByRole('button', { name: 'Borrar mis datos' }).click();
    await confirmWipe(page);
    expectWiped(await inspect(page));

    // Ya no hay PIN: el expediente pide crear uno nuevo.
    await open(page, '/d1');
    await expect(page.locator('h1')).toHaveText('Crea tu PIN');
  });

  test('sin PIN, desde "Olvidé mi PIN"', async ({ page }) => {
    await openFormWithNewPin(page);
    await saveIncident(page);
    await seedBrowserState(page);
    // Fase 4: también hay avance en Aprender, que el borrado debe llevarse (RF-18).
    await open(page, '/e1/1/1');
    await expect.poll(async () => (await inspect(page)).stores.academy_progress).toBe(1);

    await page.reload();
    await open(page, '/d1');
    await expect(page.locator('h1')).toHaveText('Ingresa tu PIN');
    await page.getByRole('button', { name: 'Olvidé mi PIN' }).click();
    await expect(page.locator('h1')).toHaveText('Olvidé mi PIN');
    await expect(page.getByText('Perderás tus registros y evidencias.')).toBeVisible();

    // "Intentar otra vez" vuelve al teclado; el PIN sigue sirviendo.
    await page.getByRole('button', { name: 'Intentar otra vez' }).click();
    await expect(page.locator('h1')).toHaveText('Ingresa tu PIN');
    await page.getByRole('button', { name: 'Olvidé mi PIN' }).click();

    await page.getByRole('button', { name: 'Borrar todo y empezar de nuevo' }).click();
    await confirmWipe(page);
    expectWiped(await inspect(page));

    // Empezar de nuevo: el PIN anterior ya no existe y se puede crear otro.
    await page.getByRole('button', { name: 'Ir al inicio' }).click();
    await open(page, '/d1');
    await expect(page.locator('h1')).toHaveText('Crea tu PIN');
  });

  test('el PIN anterior ya no abre nada después de borrar', async ({ page }) => {
    await openFormWithNewPin(page);
    await saveIncident(page);
    await open(page, '/d4');
    await confirmWipe(page);
    await open(page, '/p2');
    // Sin credencial, Ingresar PIN redirige a crearlo: no hay nada que abrir con el PIN viejo.
    await expect(page.locator('h1')).toHaveText('Crea tu PIN');
    await expect(page.getByRole('button', { name: '5', exact: true })).toHaveCount(0);
  });
});
