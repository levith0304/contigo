/**
 * Fase 7 en Microsoft Edge real (emulación móvil), sobre el build con su CSP.
 *
 * RF-33 Tamaño del texto y tema se eligen en Ajustes, persisten al recargar y no pierden contenido.
 * RF-34 Las preguntas frecuentes abren sin conexión.
 * RNF-9 Sin infracciones críticas o graves en Ajustes y en Preguntas frecuentes.
 */
import { expect, test } from '@playwright/test';
import { audit, open } from './helpers';

test.describe('Fase 7', () => {
  test('RF-33: el tamaño del texto y el tema persisten al recargar', async ({ page }) => {
    await open(page, '/c1');
    await page.getByLabel('Muy grande (150 %)').check();
    await page.getByLabel('Oscuro').check();
    await expect(page.locator('html')).toHaveAttribute('data-text', 'xlarge');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-text', 'xlarge');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByLabel('Muy grande (150 %)')).toBeChecked();
    await expect(page.getByLabel('Oscuro')).toBeChecked();

    await page.getByLabel('Normal').check();
    await page.getByLabel('Como mi teléfono').check();
    await expect(page.locator('html')).not.toHaveAttribute('data-text');
  });

  test('RF-34: las preguntas frecuentes abren sin conexión', async ({ page, context }) => {
    await open(page, '/c1');
    await context.setOffline(true);
    await page.getByRole('link', { name: 'Preguntas frecuentes', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Preguntas frecuentes');
    const first = page.locator('details').first();
    await first.locator('summary').click();
    await expect(first).toContainText('No. La ayuda');
    await context.setOffline(false);
  });

  test('RNF-9: Ajustes y Preguntas frecuentes sin infracciones críticas ni graves', async ({ page }, testInfo) => {
    await open(page, '/c1');
    await audit(page, testInfo, 'ajustes (accesibilidad)');
    await open(page, '/h1');
    await audit(page, testInfo, 'preguntas frecuentes');
  });
});
