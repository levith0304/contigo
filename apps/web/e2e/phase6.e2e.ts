/**
 * Fase 6 (primer tramo de interfaz) en Microsoft Edge real, sobre el build con su CSP.
 *
 * - AC-6.1 Con el servidor de cuentas apagado, la ayuda sigue igual y la pantalla de cuenta lo dice.
 * - Recuperación: la pantalla avisa antes de crear la cuenta que no hay correo de recuperación (D-14).
 * - Ajustes enlaza a "Mi cuenta".
 * - AC-1.12 / RNF-9: sin infracciones críticas o graves en la pantalla de cuenta.
 *
 * En estas pruebas la API corre SIN base de datos (`webServer` de playwright.config.ts): las rutas
 * de cuenta responden 503, que es justo el caso que se prueba aquí.
 */
import { expect, test } from '@playwright/test';
import { audit, open } from './helpers';

test.describe('cuenta opcional (Fase 6)', () => {
  test('Ajustes enlaza a Mi cuenta', async ({ page }) => {
    await open(page, '/c1');
    await page.getByRole('link', { name: 'Mi cuenta', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Mi cuenta');
  });

  test('avisa antes de crear la cuenta que no hay correo de recuperación', async ({ page }) => {
    await open(page, '/c2');
    await expect(page.getByText('No hay correo de recuperación', { exact: false })).toBeVisible();
  });

  test('sin servidor de cuentas, la pantalla lo dice y la ayuda sigue funcionando', async ({ page }) => {
    await open(page, '/c2');
    await page.getByLabel('Correo').fill('prueba@example.com');
    await page.getByLabel('Contraseña').fill('contraseña-de-prueba-1');
    await page.locator('form button[type="submit"]').click();
    await expect(page.getByRole('status')).toContainText('no están disponibles');
    await open(page, '/a1');
    await expect(page.locator('h1')).toBeVisible();
  });

  test('accesibilidad: la pantalla de cuenta no tiene infracciones críticas ni graves', async ({ page }, testInfo) => {
    await open(page, '/c2');
    await audit(page, testInfo, 'cuenta: crear o iniciar sesión');
  });
});
