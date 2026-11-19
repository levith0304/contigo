/**
 * Revisión de seguridad de la Fase 2, hallazgo 1: Salir y "Borrar mis datos" también cierran las
 * demás pestañas de la app. Antes, otra pestaña desbloqueada seguía mostrando el expediente.
 * Dos pestañas del mismo navegador (mismo contexto de Playwright = mismo perfil).
 */
import { expect, test, type Page } from '@playwright/test';
import { open, openFormWithNewPin } from './helpers';

const SECRET = 'Texto del registro abierto en otra pestaña';

async function openRecordInTab(page: Page): Promise<void> {
  await openFormWithNewPin(page);
  await page.getByLabel('¿Qué pasó?').fill(SECRET);
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('Guardado', { timeout: 30_000 });
  await page.getByRole('button', { name: 'Ver mi expediente' }).click();
  await page.locator('.timeline .list__link').first().click();
  await expect(page.locator('.record-text')).toHaveText(SECRET);
}

test.describe('Varias pestañas', () => {
  test('Salir en una pestaña saca también a la otra', async ({ page, context }) => {
    await openRecordInTab(page);

    const other = await context.newPage();
    await open(other, '/');
    await other.getByRole('button', { name: /Salir ahora/ }).click();
    await other.waitForURL('**/s/**');

    await page.waitForURL('**/s/**', { timeout: 5_000 });
    await expect(page.getByText(SECRET)).toHaveCount(0);
  });

  test('Borrar mis datos en una pestaña bloquea la otra antes de borrar', async ({ page, context }) => {
    await openRecordInTab(page);

    const other = await context.newPage();
    await open(other, '/d4');
    await other.getByRole('button', { name: 'Continuar' }).click();
    await other.getByLabel('Para confirmar, escribe BORRAR').fill('BORRAR');
    await other.getByRole('button', { name: 'Borrar todo' }).click();
    // Completo: la primera pestaña soltó la base (no hubo bloqueo de la eliminación).
    await expect(other.locator('h1')).toHaveText('Listo. Se borraron tus datos.', { timeout: 30_000 });

    // La primera pestaña ya no muestra el registro y pide PIN (o crear uno: ya no hay credencial).
    await expect(page.getByText(SECRET)).toHaveCount(0);
    await expect(page.locator('h1')).toHaveText(/Ingresa tu PIN|Crea tu PIN/);
  });
});

test.describe('Varias pestañas: tope de contactos', () => {
  test('dos pestañas que guardan el tercer contacto a la vez: solo una lo consigue', async ({ page, context }) => {
    // Pestaña A: crea el PIN y 2 contactos.
    await open(page, '/d2');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Crear PIN' }).click();
    for (const digit of '583920') await page.getByRole('button', { name: digit, exact: true }).click();
    await page.getByRole('button', { name: 'Seguir', exact: true }).click();
    for (const digit of '583920') await page.getByRole('button', { name: digit, exact: true }).click();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Listo. Ya tienes PIN.', { timeout: 60_000 });
    await page.getByRole('button', { name: 'Continuar' }).click();
    for (const [name, phone] of [['Uno', '5511110001'], ['Dos', '5511110002']]) {
      await page.getByRole('button', { name: 'Agregar contacto' }).click();
      await page.getByLabel('Nombre').fill(name!);
      await page.getByLabel('Teléfono').fill(phone!);
      await page.getByRole('button', { name: 'Guardar' }).click();
      await expect(page.getByRole('heading', { name: name! })).toBeVisible();
    }

    // Pestaña B: su propia sesión.
    const other = await context.newPage();
    await open(other, '/d2');
    await expect(other.locator('h1')).toHaveText('Ingresa tu PIN');
    for (const digit of '583920') await other.getByRole('button', { name: digit, exact: true }).click();
    await other.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(other.locator('h1')).toHaveText('Contactos', { timeout: 60_000 });

    // Las dos abren el formulario con 2 contactos y guardan casi al mismo tiempo.
    for (const [tab, name] of [[page, 'Tres-A'], [other, 'Tres-B']] as const) {
      await tab.getByRole('button', { name: 'Agregar contacto' }).click();
      await tab.getByLabel('Nombre').fill(name);
      await tab.getByLabel('Teléfono').fill('5511110003');
    }
    await Promise.all([
      page.getByRole('button', { name: 'Guardar' }).click(),
      other.getByRole('button', { name: 'Guardar' }).click(),
    ]);

    const rejected = [page, other].map((tab) => tab.getByText('Puedes guardar hasta 3 contactos.'));
    await expect.poll(async () => (await rejected[0]!.count()) + (await rejected[1]!.count())).toBe(1);
    await page.reload();
    await open(page, '/d2');
    for (const digit of '583920') await page.getByRole('button', { name: digit, exact: true }).click();
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Contactos', { timeout: 60_000 });
    await expect(page.locator('.card.contact')).toHaveCount(3);
  });
});
