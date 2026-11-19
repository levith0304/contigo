/**
 * RF-19 / AC-2.10 en Microsoft Edge real: el aviso de privacidad se abre desde el 100 % de las
 * rutas de la app (barra global) y funciona sin conexión.
 * La pantalla de salida `/s/` queda fuera a propósito: no tiene controles (RF-04).
 */
import { expect, test } from '@playwright/test';
import { ROUTES } from '../src/app/routes';
import { open } from './helpers';

const ALL_ROUTES = [...Object.keys(ROUTES), '/ruta-que-no-existe'];

test.describe('Aviso de privacidad (RF-19, AC-2.10)', () => {
  test('se abre desde la barra en todas las rutas', async ({ page }) => {
    const missing: string[] = [];
    for (const route of ALL_ROUTES) {
      await open(page, route);
      // Exacto: en /e1 hay un tema llamado «Privacidad».
      const link = page.getByRole('link', { name: 'Privacidad', exact: true });
      if ((await link.count()) !== 1) {
        missing.push(route);
        continue;
      }
      await link.click();
      await expect(page.locator('h1')).toHaveText('Privacidad');
      await expect(page.getByRole('heading', { name: 'En pocas palabras' })).toBeVisible();
    }
    expect(missing).toEqual([]);
    expect(ALL_ROUTES.length).toBe(Object.keys(ROUTES).length + 1);
  });

  test('muestra los temas obligatorios, sin conexión y sin PIN', async ({ page, context }) => {
    await open(page, '/');
    await context.setOffline(true);
    await page.getByRole('link', { name: 'Privacidad' }).click();
    for (const heading of ['Qué se guarda', 'Dónde se guarda', 'Cómo se protege', 'Lo que la protección no cubre', 'Funciones que todavía no existen']) {
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    }
    await expect(page.getByText('Borrador. Falta la revisión jurídica.')).toBeVisible();
    await page.getByRole('button', { name: 'Borrar mis datos' }).click();
    await expect(page.locator('h1')).toHaveText('Borrar mis datos');
    await context.setOffline(false);
  });
});
