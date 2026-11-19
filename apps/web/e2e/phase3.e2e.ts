/**
 * Fase 3, paso 1, en Microsoft Edge real (emulación móvil), sobre el build con su CSP.
 *
 * AC-3.1 La denuncia se genera sin conexión y sin cuenta a partir del expediente.
 * AC-3.2 El texto de los tres PDF (sin el pie) es el mismo; solo cambia la presentación.
 * AC-3.3 El formato neutro no menciona la marca (texto y metadatos).
 * AC-3.4 La guía de cómo denunciar funciona sin conexión y muestra "sin verificar" (borrador).
 * AC-3.5 Contactos: agregar, editar y quitar; el cuarto no se permite; cifrados en IndexedDB.
 * C-29   Los datos personales de la denuncia no quedan en IndexedDB.
 */
import { expect, test, type Page } from '@playwright/test';
import { open, openFormWithNewPin, scanDatabase } from './helpers';

const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

type Chunk = { length: number; toString(encoding: string): string };

async function download(page: Page, path: string): Promise<string> {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('a[download]').click()]);
  await file.saveAs(path);
  let text = '';
  for await (const chunk of (await file.createReadStream()) as AsyncIterable<Chunk>) text += chunk.toString('latin1');
  return text;
}

/**
 * Texto de los operadores `x y Td (…) Tj` de un PDF, sin el pie ("Página N de M…"), con espacios
 * normalizados. Anclado en `Td`: un "(" suelto dentro de los bytes de un JPEG no es texto.
 */
function pdfBody(raw: string): string {
  const strings = [...raw.matchAll(/ Td \(((?:\\.|[^\\)])*)\) Tj/g)].map((match) =>
    (match[1] ?? '').replace(/\\([\\()])/g, '$1'),
  );
  return strings
    .filter((line) => !line.startsWith('Página '))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

test.describe('Contactos de confianza (RF-13, AC-3.5)', () => {
  test('agregar hasta 3, editar, quitar y cifrados en la base', async ({ page }) => {
    await open(page, '/d2');
    // Sin PIN: el expediente y los contactos piden crearlo primero (D-02).
    await expect(page.locator('h1')).toHaveText('Crea tu PIN');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Crear PIN' }).click();
    for (const digit of '583920') await page.getByRole('button', { name: digit, exact: true }).click();
    await page.getByRole('button', { name: 'Seguir', exact: true }).click();
    for (const digit of '583920') await page.getByRole('button', { name: digit, exact: true }).click();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Listo. Ya tienes PIN.', { timeout: 60_000 });
    await page.getByRole('button', { name: 'Continuar' }).click();
    await expect(page.locator('h1')).toHaveText('Contactos');
    await expect(page.getByText('Todavía no agregas a nadie.')).toBeVisible();

    // Validación: sin nombre y con un teléfono corto, no guarda.
    await page.getByRole('button', { name: 'Agregar contacto' }).click();
    await page.getByLabel('Teléfono').fill('123');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Escribe el nombre, de hasta 60 caracteres.')).toBeVisible();
    await expect(page.getByText('Escribe un teléfono de 10 dígitos', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Cancelar' }).click();

    const people = [
      ['CONTACTO-UNO-QX', '55 1111 2222'],
      ['CONTACTO-DOS-QX', '55 3333 4444'],
      ['CONTACTO-TRES-QX', '+34 612 345 678'],
    ] as const;
    for (const [name, phone] of people) {
      await page.getByRole('button', { name: 'Agregar contacto' }).click();
      await page.getByLabel('Nombre').fill(name);
      await page.getByLabel('Teléfono').fill(phone);
      await page.getByRole('button', { name: 'Guardar' }).click();
      await expect(page.getByRole('heading', { name })).toBeVisible();
    }
    await expect(page.getByText('+52 55 1111 2222')).toBeVisible();

    // El cuarto no se permite.
    await expect(page.getByRole('button', { name: 'Agregar contacto' })).toHaveCount(0);
    await expect(page.getByText('Ya tienes 3 contactos, el máximo.', { exact: false })).toBeVisible();

    // Editar.
    await page.getByRole('button', { name: 'Editar a CONTACTO-DOS-QX' }).click();
    await page.getByLabel('Nombre').fill('CONTACTO-DOS-EDITADO');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('heading', { name: 'CONTACTO-DOS-EDITADO' })).toBeVisible();

    // Nada en claro en el IndexedDB real.
    const scan = await scanDatabase(page, ['CONTACTO-UNO-QX', 'CONTACTO-DOS-EDITADO', 'CONTACTO-TRES-QX', '5511112222', '612345678'], PNG_1X1);
    expect(scan.stores.secure_records).toBe(3);
    expect(scan.matches).toEqual(Object.fromEntries(Object.keys(scan.matches).map((key) => [key, 0])));

    // Quitar, con confirmación.
    await page.getByRole('button', { name: 'Quitar a CONTACTO-UNO-QX' }).click();
    await page.getByRole('button', { name: 'Sí, quitar' }).click();
    await expect(page.getByRole('heading', { name: 'CONTACTO-UNO-QX' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Agregar contacto' })).toBeVisible();
  });
});

test.describe('Cómo denunciar (RF-11, AC-3.4)', () => {
  test('las 6 guías se abren sin conexión y muestran que están sin verificar', async ({ page, context }) => {
    await open(page, '/');
    await context.setOffline(true);
    await page.getByRole('link', { name: 'Cómo denunciar' }).click();
    await expect(page.locator('h1')).toHaveText('Cómo denunciar');
    for (const title of ['Ante una autoridad', 'WhatsApp', 'Facebook', 'Instagram', 'TikTok', 'X']) {
      await page.getByRole('link', { name: new RegExp(`^${title}`) }).click();
      await expect(page.locator('h1')).toHaveText(title);
      await expect(page.getByText('Última verificación de los pasos: sin verificar.')).toBeVisible();
      await expect(page.getByText('Borrador. Falta la revisión de una persona.')).toBeVisible();
      await page.getByRole('button', { name: 'Ver otras guías' }).click();
    }
    await page.getByRole('link', { name: /^Ante una autoridad/ }).click();
    await expect(page.getByRole('button', { name: 'Preparar mi denuncia' })).toBeVisible();
    await context.setOffline(false);
  });
});

test.describe('Denuncia (RF-10, RF-12)', () => {
  test('sin conexión, mismo texto en los 3 formatos, neutro sin marca y datos personales sin guardar', async ({ page, context }, info) => {
    await openFormWithNewPin(page);
    await page.getByLabel('Fecha').fill('2026-11-03');
    await page.getByLabel('¿Qué pasó?').fill('Hecho para la denuncia con palabras exactas.');
    await page.getByLabel(/¿Dónde pasó\?/).fill('Plataforma-Denuncia');
    await page.getByLabel('Usuario o nombre').fill('agresor_denuncia');
    await page.locator('input[type="file"]').evaluate((input: HTMLInputElement, base64: string) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], 'captura.png', { type: 'image/png' }));
      input.files = transfer.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, PNG_1X1);
    await expect(page.locator('.evidence-list__item')).toHaveCount(1);
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Guardado', { timeout: 30_000 });
    await page.getByRole('button', { name: 'Ver mi expediente' }).click();

    const bodies: Record<string, string> = {};
    for (const [format, label] of [
      ['formal', /^Formal/],
      ['simple', /^Sencillo/],
      ['neutral', /^Neutro/],
    ] as const) {
      // Como una persona: desde Mi expediente (tras la primera, desde la pantalla de "lista").
      if (format !== 'formal') await page.getByRole('button', { name: 'Volver a mi expediente' }).click();
      await expect(page.locator('h1')).toHaveText('Mi expediente');
      await page.getByRole('button', { name: 'Preparar denuncia' }).click();
      await expect(page.locator('h1')).toHaveText('Preparar denuncia');
      await page.waitForTimeout(300); // precarga del generador
      await context.setOffline(true);

      await page.getByRole('radio', { name: label }).check();
      await page.getByLabel('Nombre completo').fill('NOMBRE-DENUNCIANTE-ZK');
      await page.getByLabel('Correo').fill('denunciante@ejemplo.test');
      await page.getByRole('button', { name: 'Ver vista previa' }).click();
      const preview = page.getByRole('region', { name: 'Vista previa del texto' });
      await expect(preview).toContainText('Denuncia por acoso digital');
      await expect(preview).toContainText('NOMBRE-DENUNCIANTE-ZK');
      await expect(preview).toContainText('Hecho para la denuncia con palabras exactas.');

      await page.getByRole('button', { name: 'Entiendo. Crear la denuncia' }).click();
      await expect(page.locator('h1')).toHaveText('Tu denuncia está lista', { timeout: 60_000 });
      const raw = await download(page, info.outputPath(`denuncia-${format}.pdf`));
      expect(raw.startsWith('%PDF-1.4')).toBe(true);
      bodies[format] = pdfBody(raw);

      if (format === 'neutral') expect(raw).not.toMatch(/contigo/i);
      else expect(raw).toContain('Elaborado con la app Contigo');
      expect(raw).not.toContain('/Encrypt');
      await context.setOffline(false);
    }

    // AC-3.2: mismo contenido y estructura; solo cambia la presentación.
    expect(bodies.simple).toBe(bodies.formal);
    expect(bodies.neutral).toBe(bodies.formal);
    for (const expected of ['NOMBRE-DENUNCIANTE-ZK', 'Plataforma-Denuncia', 'agresor_denuncia', 'Evidencia 1.1: imagen', '4. Petición']) {
      expect(bodies.formal).toContain(expected);
    }

    // C-29: los datos personales no quedaron en la base.
    const scan = await scanDatabase(page, ['NOMBRE-DENUNCIANTE-ZK', 'denunciante@ejemplo.test'], PNG_1X1);
    expect(scan.matches).toEqual({ 'NOMBRE-DENUNCIANTE-ZK': 0, 'denunciante@ejemplo.test': 0 });
  });
});

test.describe('Aviso por mensaje (RF-14, AC-3.6 parte automática)', () => {
  test('abre WhatsApp o SMS con un texto editable; la app no envía nada', async ({ page }) => {
    await open(page, '/d2');
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Crear PIN' }).click();
    for (const digit of '583920') await page.getByRole('button', { name: digit, exact: true }).click();
    await page.getByRole('button', { name: 'Seguir', exact: true }).click();
    for (const digit of '583920') await page.getByRole('button', { name: digit, exact: true }).click();
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Listo. Ya tienes PIN.', { timeout: 60_000 });
    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Agregar contacto' }).click();
    await page.getByLabel('Nombre').fill('Ana');
    await page.getByLabel('Teléfono').fill('55 1234 5678');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('heading', { name: 'Ana' })).toBeVisible();

    const recordsBefore = (await scanDatabase(page, [], PNG_1X1)).stores.secure_records;
    const requests: string[] = [];
    page.on('request', (request) => requests.push(`${request.method()} ${request.url()}`));

    await page.getByRole('button', { name: 'Avisar a Ana' }).click();
    const message = page.getByLabel('Mensaje para Ana');
    await expect(message).toHaveValue('Hola, ¿me puedes llamar cuando puedas? Es importante.');

    const whatsapp = page.getByRole('link', { name: 'Abrir WhatsApp' });
    const sms = page.getByRole('link', { name: 'Abrir mensajes (SMS)' });
    const encodedDefault = encodeURIComponent('Hola, ¿me puedes llamar cuando puedas? Es importante.');
    // Opción B: abre la app directamente; no pasa por el navegador ni por la web de WhatsApp.
    await expect(whatsapp).toHaveAttribute('href', `whatsapp://send?phone=525512345678&text=${encodedDefault}`);
    await expect(whatsapp).not.toHaveAttribute('target', /.+/);
    await expect(page.getByText('Si no tienes WhatsApp instalado, usa mensajes (SMS).')).toBeVisible();
    await expect(sms).toHaveAttribute('href', `sms:+525512345678?body=${encodedDefault}`);

    // Editable: los enlaces cambian con el texto.
    await message.fill('Estoy bien, pero llámame hoy & pronto');
    const encoded = encodeURIComponent('Estoy bien, pero llámame hoy & pronto');
    await expect(whatsapp).toHaveAttribute('href', `whatsapp://send?phone=525512345678&text=${encoded}`);
    await expect(sms).toHaveAttribute('href', `sms:+525512345678?body=${encoded}`);

    // La app no hizo ninguna solicitud ni guardó el texto.
    expect(requests).toEqual([]);
    expect((await scanDatabase(page, [], PNG_1X1)).stores.secure_records).toBe(recordsBefore);
    const scan = await scanDatabase(page, ['llámame hoy', 'Estoy bien'], PNG_1X1);
    expect(scan.matches).toEqual({ 'llámame hoy': 0, 'Estoy bien': 0 });

    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByLabel('Mensaje para Ana')).toHaveCount(0);
  });
});
