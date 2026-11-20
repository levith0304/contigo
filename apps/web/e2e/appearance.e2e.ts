/**
 * RF-15 modo discreto (D-05, AC-2.8; ADR-004) en Microsoft Edge real.
 *
 * - Chromium analiza el manifiesto enlazado en cada modo y no reporta errores (CDP).
 * - Los íconos cargan con el tamaño que declaran.
 * - El modo se cambia desde Ajustes, persiste al recargar y cambia la pantalla de salida.
 * - En modo calculadora ninguna pantalla principal muestra "Contigo" (ni título ni texto ni alt).
 *
 * No cubre la instalación real ni cómo la muestra cada sistema: eso es el spike manual (AC-1.11).
 */
import { expect, test, type Page } from '@playwright/test';
import { open } from './helpers';

interface ManifestReport {
  url: string;
  errors: Array<{ message: string; critical: number }>;
  name: string;
  icons: Array<{ src: string; sizes: string }>;
  installability: string[];
}

async function chromiumManifest(page: Page): Promise<ManifestReport> {
  const session = await page.context().newCDPSession(page);
  const manifest = (await session.send('Page.getAppManifest')) as {
    url: string;
    errors: Array<{ message: string; critical: number }>;
    data?: string;
  };
  const installability = (await session.send('Page.getInstallabilityErrors')) as {
    installabilityErrors: Array<{ errorId: string }>;
  };
  await session.detach();
  const data = JSON.parse(manifest.data ?? '{}') as { name: string; icons: Array<{ src: string; sizes: string }> };
  return {
    url: manifest.url,
    errors: manifest.errors,
    name: data.name,
    icons: data.icons,
    installability: installability.installabilityErrors.map((error) => error.errorId),
  };
}

/** Carga cada ícono como imagen y devuelve su tamaño real. */
function iconSizes(page: Page, icons: Array<{ src: string }>): Promise<string[]> {
  return page.evaluate(
    (sources) =>
      Promise.all(
        sources.map(
          (src) =>
            new Promise<string>((resolve) => {
              const image = new Image();
              image.onload = () => resolve(`${image.naturalWidth}x${image.naturalHeight}`);
              image.onerror = () => resolve('error');
              image.src = src;
            }),
        ),
      ),
    icons.map((icon) => icon.src),
  );
}

async function expectValidManifest(page: Page, file: string, name: string): Promise<void> {
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', `/m/${file}`);
  // CDP (`Page.getAppManifest`) solo existe en Chromium (Edge y Chrome). En Firefox y WebKit se
  // comprueban el enlace y el tamaño real de los íconos, que sirven en cualquier navegador.
  if (page.context().browser()?.browserType().name() !== 'chromium') {
    const manifestUrl = await page.locator('link[rel="manifest"]').getAttribute('href');
    const json = (await (await page.request.get(manifestUrl ?? '')).json()) as { name: string; icons: Array<{ src: string; sizes: string }> };
    expect(json.name).toBe(name);
    expect(await iconSizes(page, json.icons)).toEqual(json.icons.map((icon) => icon.sizes));
    return;
  }
  const report = await chromiumManifest(page);
  expect(report.url).toMatch(new RegExp(`/m/${file.replace('.', '\\.')}$`));
  expect(report.errors).toEqual([]);
  expect(report.name).toBe(name);
  expect(await iconSizes(page, report.icons)).toEqual(report.icons.map((icon) => icon.sizes));
  // Errores de instalabilidad que solo vienen del entorno de prueba: el perfil de Playwright es
  // efímero (Chromium lo trata como incógnito, donde nunca se instala) y el SW está bloqueado.
  // Cualquier otro (manifiesto, íconos, start_url) hace fallar la prueba.
  const unrelated = report.installability.filter((id) => !/^in-incognito$|service-worker|fetch-handler/.test(id));
  expect(unrelated).toEqual([]);
  test.info().annotations.push({ type: 'instalabilidad', description: `${file}: ${JSON.stringify(report.installability)}` });
}

test.describe('Modo discreto (RF-15, AC-2.8)', () => {
  test('por defecto calculadora; se cambia en Ajustes, persiste y cambia la salida', async ({ page }) => {
    await open(page, '/');
    await expect(page).toHaveTitle('Inicio');
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'camouflaged');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#20262B');
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/icons/calc.svg');
    await expectValidManifest(page, 'calc.webmanifest', 'Calculadora');

    await page.getByRole('link', { name: 'Ajustes e instalación' }).click();
    await expect(page.locator('h1')).toHaveText('Ajustes');
    await expect(page.getByRole('radio', { name: /Calculadora/ })).toBeChecked();

    await page.getByRole('radio', { name: /Nombre original/ }).check();
    await expect(page.getByRole('status').filter({ hasText: 'nombre original' })).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'transparent');
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', '/icons/contigo-180.png');
    await expectValidManifest(page, 'contigo.webmanifest', 'Contigo');

    // Persiste al recargar (localStorage, leído antes de pintar).
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'transparent');
    await expect(page.getByRole('radio', { name: /Nombre original/ })).toBeChecked();

    // La salida usa el modo guardado.
    await page.getByRole('button', { name: /Salir ahora/ }).click();
    await page.waitForURL('**/s/**');
    await expect(page.locator('.exit__message')).toHaveText('Sesión cerrada por seguridad');

    // De vuelta a calculadora: la salida ya no muestra texto.
    await open(page, '/c1');
    await page.getByRole('radio', { name: /Calculadora/ }).check();
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/m/calc.webmanifest');
    await page.getByRole('button', { name: /Salir ahora/ }).click();
    await page.waitForURL('**/s/**');
    await expect(page.locator('#exit')).toHaveClass(/exit--camouflaged/);
    await expect(page.locator('.exit__message')).toHaveCount(0);
    await expect(page).toHaveTitle('Calculadora');
  });

  test('en modo calculadora ninguna pantalla principal muestra "Contigo"', async ({ page }) => {
    const routes = ['/', '/a1', '/a2', '/a2/1', '/a2/2', '/a2/3', '/a2/4', '/a4', '/a5', '/p1', '/i1', '/c1', '/d4'];
    const leaks: string[] = [];
    for (const route of routes) {
      await open(page, route);
      const visible = await page.evaluate(() => {
        const alts = Array.from(document.images, (image) => image.alt).join(' ');
        const labels = Array.from(document.querySelectorAll('[aria-label]'), (el) => el.getAttribute('aria-label')).join(' ');
        return `${document.title} ${document.body.innerText} ${alts} ${labels}`;
      });
      if (/contigo/i.test(visible)) leaks.push(route);
      await expect(page.locator('html')).toHaveAttribute('data-appearance', 'camouflaged');
    }
    await page.goto('/s/');
    const exitText = await page.evaluate(() => `${document.title} ${document.body.innerText}`);
    if (/contigo/i.test(exitText)) leaks.push('/s/');
    expect(leaks).toEqual([]);
  });
});
