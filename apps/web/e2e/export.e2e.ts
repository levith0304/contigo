/**
 * RF-09 Exportar PDF (D-10, AC-2.7) en Microsoft Edge real.
 *
 * AC-2.7: se genera SIN CONEXIÓN, incluye la fecha de generación y solo los incidentes
 * seleccionados; abre en un lector estándar (se valida aparte con `pdftotext` de Poppler sobre
 * los archivos que guarda esta prueba); con 20 imágenes de ~3 MB no falla.
 */
import { expect, test, type Page } from '@playwright/test';
import { attachFiles, openFormWithNewPin } from './helpers';

/** PNG válido de 1×1 px. */
const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const GPS_MARK = 'GPS-SECRETO-E2E-19.4326N';

async function newIncident(page: Page, date: string, description: string): Promise<void> {
  await page.getByLabel('Fecha').fill(date);
  await page.getByLabel('¿Qué pasó?').fill(description);
}

async function save(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.locator('h1')).toHaveText('Guardado', { timeout: 120_000 });
}

/** JPEG real (de canvas) con un segmento EXIF falso que lleva una marca de "ubicación". */
async function attachJpegWithExif(page: Page): Promise<void> {
  await page.locator('input[type="file"]').evaluate(async (input: HTMLInputElement, mark: string) => {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 48;
    const context = canvas.getContext('2d');
    if (context === null) throw new Error('sin canvas');
    context.fillStyle = '#3366cc';
    context.fillRect(0, 0, 64, 48);
    const jpeg = new Uint8Array(await (await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg'))).arrayBuffer());
    const payload = new TextEncoder().encode(`Exif\0\0${mark}`);
    const app1 = new Uint8Array(4 + payload.length);
    app1.set([0xff, 0xe1, ((payload.length + 2) >> 8) & 0xff, (payload.length + 2) & 0xff]);
    app1.set(payload, 4);
    const withExif = new Uint8Array(jpeg.length + app1.length);
    withExif.set(jpeg.subarray(0, 2));
    withExif.set(app1, 2);
    withExif.set(jpeg.subarray(2), 2 + app1.length);
    const transfer = new DataTransfer();
    transfer.items.add(new File([withExif], 'foto-con-ubicacion.jpg', { type: 'image/jpeg' }));
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, GPS_MARK);
}

type Chunk = { length: number; toString(encoding: string): string };

/**
 * Descarga el PDF con el botón "Guardar el PDF" (descarga real), lo guarda para validarlo con un
 * lector externo y lo devuelve como texto Latin-1. No se usa `fetch(blob:)`: la CSP de la app lo
 * bloquea (`connect-src 'self'`), y así debe seguir.
 */
async function downloadPdf(page: Page, path: string): Promise<{ text: string; size: number; name: string }> {
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('a[download]').click()]);
  await download.saveAs(path);
  let text = '';
  let size = 0;
  for await (const chunk of (await download.createReadStream()) as AsyncIterable<Chunk>) {
    text += chunk.toString('latin1');
    size += chunk.length;
  }
  return { text, size, name: download.suggestedFilename() };
}

test.describe('Exportar PDF (RF-09, AC-2.7)', () => {
  test('sin conexión, solo los elegidos, con fecha, aviso D-10 y sin metadatos de ubicación', async ({ page, context }, info) => {
    await openFormWithNewPin(page);
    await newIncident(page, '2026-11-01', 'Primer incidente: mensaje con acentos áéíóú y ñ (incluido)');
    await page.getByLabel(/¿Dónde pasó\?/).fill('Plataforma-Incluida');
    await attachFiles(page, [{ name: 'captura.png', type: 'image/png', base64: PNG_1X1 }]);
    await attachJpegWithExif(page);
    await expect(page.locator('.evidence-list__item')).toHaveCount(2);
    await page.getByLabel('Enlace a una publicación o mensaje').fill('https://ejemplo.test/publicacion-incluida');
    await page.getByRole('button', { name: 'Agregar enlace' }).click();
    await save(page);

    await page.getByRole('button', { name: 'Anotar otra cosa' }).click();
    await newIncident(page, '2026-11-05', 'SEGUNDO-NO-ELEGIDO no debe salir en el PDF');
    await save(page);

    await page.getByRole('button', { name: 'Ver mi expediente' }).click();
    await page.getByRole('button', { name: 'Exportar PDF' }).click();
    await expect(page.locator('h1')).toHaveText('Exportar PDF');

    // D-10: aviso explícito antes de crear.
    await expect(page.getByText('El PDF no está cifrado.')).toBeVisible();
    await expect(page.getByText('Tampoco se puede volver a cargar en la app', { exact: false })).toBeVisible();

    // Sin ninguno elegido, no crea nada.
    const incidentBoxes = page.locator('fieldset .check input');
    await expect(incidentBoxes).toHaveCount(2);
    for (const box of await incidentBoxes.all()) await box.uncheck();
    await page.getByRole('button', { name: 'Entiendo. Crear el PDF' }).click();
    await expect(page.getByText('Elige al menos un registro.')).toBeVisible();

    // Solo el primero (el más antiguo aparece primero en la lista).
    await page.locator('fieldset .check input').first().check();

    // AC-2.7: sin conexión desde aquí.
    await page.waitForTimeout(500);
    await context.setOffline(true);
    const requestsWhileOffline: string[] = [];
    page.on('request', (request) => requestsWhileOffline.push(request.url()));

    await page.getByRole('button', { name: 'Entiendo. Crear el PDF' }).click();
    await expect(page.locator('h1')).toHaveText('Tu PDF está listo', { timeout: 60_000 });
    await expect(page.getByText('Incluye 1 registro')).toBeVisible();
    expect(requestsWhileOffline.filter((url) => !url.startsWith('blob:'))).toEqual([]);

    const link = page.locator('a[download]');
    await expect(link).toHaveAttribute('download', /^documento-\d{4}-\d{2}-\d{2}\.pdf$/);
    await expect(link).toHaveAttribute('href', /^blob:/);

    const { text, name } = await downloadPdf(page, info.outputPath('export-elegidos.pdf'));
    expect(name).toMatch(/^documento-.*\.pdf$/);
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    // Latin-1 = WinAnsi para estos caracteres; los paréntesis van escapados en el PDF.
    expect(text).toContain('Primer incidente: mensaje con acentos áéíóú y ñ \\(incluido\\)');
    expect(text).toContain('Plataforma-Incluida');
    expect(text).toContain('https://ejemplo.test/publicacion-incluida');
    expect(text).not.toContain('SEGUNDO-NO-ELEGIDO');
    expect(text).toMatch(/Generado el \d{1,2} [a-z]{3} \d{4}/);
    expect(text.match(/\/Subtype \/Image/g)?.length).toBe(2);
    expect(text).not.toContain('/Encrypt');
    // Metadatos de ubicación del JPEG original: no pasan al PDF.
    expect(text).not.toContain(GPS_MARK);
    expect(text).not.toContain('Exif');
    await context.setOffline(false);
  });

  test('20 imágenes de ~3 MB: el PDF se genera sin fallar', async ({ page }, info) => {
    test.setTimeout(600_000);
    await openFormWithNewPin(page);
    await newIncident(page, '2026-11-02', 'Incidente con 20 imágenes grandes');

    // 20 PNG de ruido (incompresibles) de 1000×1000: ~2.9 MB cada uno.
    const sizes = await page.locator('input[type="file"]').evaluate(async (input: HTMLInputElement) => {
      const transfer = new DataTransfer();
      const result: number[] = [];
      const canvas = document.createElement('canvas');
      canvas.width = 1000;
      canvas.height = 1000;
      const context = canvas.getContext('2d');
      if (context === null) throw new Error('sin canvas');
      for (let index = 0; index < 20; index += 1) {
        const pixels = context.createImageData(1000, 1000);
        crypto.getRandomValues(pixels.data.subarray(0, 65_536));
        for (let offset = 65_536; offset < pixels.data.length; offset += 65_536) {
          crypto.getRandomValues(pixels.data.subarray(offset, Math.min(offset + 65_536, pixels.data.length)));
        }
        for (let alpha = 3; alpha < pixels.data.length; alpha += 4) pixels.data[alpha] = 255;
        context.putImageData(pixels, 0, 0);
        const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
        result.push(blob.size);
        transfer.items.add(new File([blob], `ruido-${index + 1}.png`, { type: 'image/png' }));
      }
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return result;
    });
    for (const size of sizes) expect(size).toBeGreaterThan(2.5 * 1024 * 1024);
    await expect(page.locator('.evidence-list__item')).toHaveCount(20, { timeout: 60_000 });
    await save(page);

    await page.getByRole('button', { name: 'Ver mi expediente' }).click();
    await page.getByRole('button', { name: 'Exportar PDF' }).click();
    const started = Date.now();
    await page.getByRole('button', { name: 'Entiendo. Crear el PDF' }).click();
    await expect(page.locator('h1')).toHaveText('Tu PDF está listo', { timeout: 300_000 });
    const seconds = (Date.now() - started) / 1000;
    await expect(page.locator('.notice--warn').filter({ hasText: 'no se pudo' })).toHaveCount(0);

    const { text, size } = await downloadPdf(page, info.outputPath('export-20-imagenes.pdf'));
    expect(text.match(/\/Subtype \/Image/g)?.length).toBe(20);
    const description = `20 imágenes: ${seconds.toFixed(1)} s, PDF de ${(size / 1024 / 1024).toFixed(1)} MB (Edge de escritorio, no el dispositivo de referencia)`;
    info.annotations.push({ type: 'medición', description });
    console.log(`[medición] ${description}`);
  });
});
