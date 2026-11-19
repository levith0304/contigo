/**
 * Fase 5 en Microsoft Edge real (emulación móvil), sobre el build con su CSP.
 *
 * AC-5.1 Solo se gana por lección completa y por aprobar; mejor puntaje, más monedas.
 * AC-5.2 La primera vez paga completo; repetir paga menos.
 * AC-5.3 Saldo = suma del historial; alterar el historial se detecta (y no se puede gastar).
 * AC-5.4 Sin monedas suficientes no se desbloquea; el contenido del formato de pago es idéntico.
 * AC-5.6 Se ven saldo, historial y formatos desbloqueados, y estos aparecen al preparar la denuncia.
 */
import { expect, test, type Page } from '@playwright/test';
import { ACADEMY_MODULES } from '../src/content/academy';
import { audit, open, openFormWithNewPin } from './helpers';

type Chunk = { length: number; toString(encoding: string): string };

async function download(page: Page, path: string): Promise<string> {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('a[download]').click()]);
  await file.saveAs(path);
  let text = '';
  for await (const chunk of (await file.createReadStream()) as AsyncIterable<Chunk>) text += chunk.toString('latin1');
  return text;
}

/** Texto de los operadores `x y Td (…) Tj`, sin el pie ("Página N de M…"), con espacios normalizados. */
function pdfBody(raw: string): string {
  return [...raw.matchAll(/ Td \(((?:\\.|[^\\)])*)\) Tj/g)]
    .map((match) => (match[1] ?? '').replace(/\\([\\()])/g, '$1'))
    .filter((line) => !line.startsWith('Página '))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function readLesson(page: Page, module: number, lesson: number): Promise<void> {
  // Desde la pantalla del tema, como una persona: ir a la misma dirección con `#` no recarga la lección.
  await open(page, `/e1/${module}`);
  const title = ACADEMY_MODULES[module - 1]!.lessons.find((item) => item.position === lesson)!.title;
  await page.getByRole('link', { name: new RegExp(`^${title}`) }).click();
  await expect(page.locator('h1')).toHaveText(title);
  while (await page.getByRole('button', { name: 'Siguiente' }).isVisible()) {
    await page.getByRole('button', { name: 'Siguiente' }).click();
  }
  await expect(page.getByText('Lección leída.', { exact: false })).toBeVisible();
}

async function passQuiz(page: Page, module: number, wrong = 0): Promise<void> {
  const questions = [...ACADEMY_MODULES[module - 1]!.questions].sort((a, b) => a.position - b.position);
  await open(page, `/e1/${module}/q`);
  for (const [index, question] of questions.entries()) {
    const option = index < wrong ? question.options.find((o) => !o.isCorrect)! : question.options.find((o) => o.isCorrect)!;
    await page.getByRole('group', { name: `${index + 1}. ${question.prompt}` }).getByRole('radio', { name: option.text, exact: true }).check();
  }
  await page.getByRole('button', { name: 'Ver mi resultado' }).click();
}

async function balance(page: Page): Promise<string> {
  await open(page, '/e2');
  return (await page.locator('.intro strong').textContent()) ?? '';
}

test.describe('Monedas (RF-25, RNF-4)', () => {
  test('AC-5.1 / AC-5.2: lección 10 una vez, repaso 2; evaluación 4 por acierto; reprobar 0', async ({ page }) => {
    await readLesson(page, 1, 1);
    await expect(page.getByText('Lección leída. Ganaste 10 monedas.')).toBeVisible();
    // Repasarla completa: 2 monedas.
    await readLesson(page, 1, 1);
    await expect(page.getByText('Lección leída. Ganaste 2 monedas.')).toBeVisible();

    // Reprobar no paga.
    await passQuiz(page, 1, 2);
    await expect(page.getByText('Aún no apruebas', { exact: false })).toBeVisible();
    await expect(page.getByText('Ganaste', { exact: false })).toHaveCount(0);
    // Aprobar con 4/5: 16. Volver a aprobar con 5/5: solo 2 (no se paga la diferencia).
    await page.getByRole('button', { name: 'Intentar otra vez' }).click();
    await passQuiz(page, 1, 1);
    await expect(page.getByText('Ganaste 16 monedas.', { exact: false })).toBeVisible();
    await page.getByRole('button', { name: 'Intentar otra vez' }).click();
    await passQuiz(page, 1, 0);
    await expect(page.getByText('Ganaste 2 monedas.', { exact: false })).toBeVisible();

    // AC-5.3: saldo = suma del historial, también tras recargar.
    expect(await balance(page)).toBe('30');
    await page.reload();
    await expect(page.locator('.intro strong')).toHaveText('30');
    const history = page.getByRole('heading', { name: 'Historial' }).locator('xpath=following-sibling::ul[1]/li');
    await expect(history).toHaveCount(4);
    await expect(history.first()).toContainText('Evaluación repasada: Qué es el ciberacoso');
    await expect(history.first()).toContainText('+2');
    await expect(history.last()).toContainText('Lección leída: Reconocer el ciberacoso');
  });
});

test.describe('Tienda de formatos (RF-26, RF-27)', () => {
  test('AC-5.4 / AC-5.6: sin saldo no se puede; con 50 se desbloquea y aparece en la denuncia con el mismo texto', async ({ page, context }, info) => {
    // 10 + 10 + 20 = 40: todavía no alcanza.
    // Antes de ir a Mis monedas se espera el aviso de cada recompensa: se guarda en segundo plano.
    await readLesson(page, 1, 1);
    await expect(page.getByText('Ganaste 10 monedas.', { exact: false })).toBeVisible();
    await readLesson(page, 1, 2);
    await expect(page.getByText('Ganaste 10 monedas.', { exact: false })).toBeVisible();
    await passQuiz(page, 1);
    await expect(page.getByText('Ganaste 20 monedas.', { exact: false })).toBeVisible();
    expect(await balance(page)).toBe('40');
    const unlockBand = page.getByRole('button', { name: 'Desbloquear por 50 monedas' }).first();
    await expect(unlockBand).toBeDisabled();
    await expect(page.getByText('Te faltan 10 monedas.').first()).toBeVisible();
    // Los gratuitos siguen disponibles.
    await expect(page.getByText('Gratis')).toHaveCount(3);

    await readLesson(page, 2, 1);
    await expect(page.getByText('Ganaste 10 monedas.', { exact: false })).toBeVisible();
    expect(await balance(page)).toBe('50');
    await unlockBand.click();
    await expect(page.getByText('¿Desbloquear «Con franja de color» por 50 monedas? No se puede deshacer.')).toBeVisible();
    await page.getByRole('button', { name: 'Sí, desbloquear' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Listo' })).toBeFocused();
    await expect(page.locator('.intro strong')).toHaveText('0');
    await expect(page.getByText('Desbloqueado.')).toHaveCount(1);
    await expect(page.getByText('Formato desbloqueado: Con franja de color', { exact: false })).toBeVisible();
    await audit(page, info, '/e2 con un formato desbloqueado');

    // AC-5.6: aparece al preparar la denuncia, junto a los gratuitos, y dice exactamente lo mismo.
    await openFormWithNewPin(page);
    await page.getByLabel('Fecha').fill('2026-11-03');
    await page.getByLabel('¿Qué pasó?').fill('Hecho para comparar formatos de pago.');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Guardado', { timeout: 30_000 });
    await page.getByRole('button', { name: 'Ver mi expediente' }).click();

    const bodies: Record<string, string> = {};
    for (const [key, label] of [
      ['formal', /^Formal/],
      ['band', /^Con franja de color/],
    ] as const) {
      if (key !== 'formal') await page.getByRole('button', { name: 'Volver a mi expediente' }).click();
      await page.getByRole('button', { name: 'Preparar denuncia' }).click();
      await expect(page.locator('h1')).toHaveText('Preparar denuncia');
      await expect(page.getByRole('radio')).toHaveCount(2 + 4); // 2 destinatarios + 3 gratis + 1 desbloqueado
      await expect(page.getByRole('radio', { name: /^Con marco/ })).toHaveCount(0);
      await page.waitForTimeout(300);
      await context.setOffline(true);
      await page.getByRole('radio', { name: label }).check();
      await page.getByRole('button', { name: 'Ver vista previa' }).click();
      await page.getByRole('button', { name: 'Entiendo. Crear la denuncia' }).click();
      await expect(page.locator('h1')).toHaveText('Tu denuncia está lista', { timeout: 60_000 });
      const raw = await download(page, info.outputPath(`denuncia-${key}.pdf`));
      bodies[key] = pdfBody(raw);
      if (key === 'band') expect(raw).toMatch(/ re f Q/);
      await context.setOffline(false);
    }
    expect(bodies.band).toBe(bodies.formal);
    expect(bodies.formal).toContain('Hecho para comparar formatos de pago.');
  });

  test('AC-5.3: si alguien cambia el historial a mano, la app lo detecta y no deja gastar', async ({ page }) => {
    await readLesson(page, 1, 1);
    await expect(page.getByText('Ganaste 10 monedas.', { exact: false })).toBeVisible();
    expect(await balance(page)).toBe('10');
    // Alguien con las herramientas del navegador se regala 500 monedas.
    await page.evaluate(
      () =>
        new Promise<void>((resolve, reject) => {
          const request = indexedDB.open('pwa-data');
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const store = db.transaction('coin_ledger', 'readwrite').objectStore('coin_ledger');
            const all = store.getAll();
            all.onsuccess = () => {
              const [entry] = all.result as Array<{ amount: number }>;
              store.put({ ...entry, amount: 500 }).onsuccess = () => {
                db.close();
                resolve();
              };
            };
          };
        }),
    );
    await page.reload();
    await expect(page.locator('.intro strong')).toHaveText('500');
    await expect(page.getByRole('alert')).toContainText('El historial de monedas fue modificado fuera de la app');
    for (const button of await page.getByRole('button', { name: 'Desbloquear por 50 monedas' }).all()) {
      await expect(button).toBeDisabled();
    }
  });

  test('accesibilidad de Mis monedas vacía', async ({ page }, info) => {
    await open(page, '/e2');
    await expect(page.getByText('Todavía no tienes movimientos', { exact: false })).toBeVisible();
    await audit(page, info, '/e2 vacía');
    await open(page, '/e1');
    await expect(page.getByRole('link', { name: /^Mis monedas/ })).toBeVisible();
  });
});
