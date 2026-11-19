/**
 * Fase 4, paso 2, en Microsoft Edge real (emulación móvil), sobre el build con su CSP.
 *
 * AC-4.1 Los 5 temas, en español, sin cuenta y sin conexión (D-16).
 * AC-4.2 Cada módulo termina en una evaluación con puntaje y retroalimentación; 70 % (D-13).
 * AC-4.3 Una lección solo queda leída si se vieron TODAS sus partes; el avance persiste al recargar.
 * AC-4.4 El verificador de perfiles da un resultado orientativo y no guarda nada.
 */
import { expect, test, type Page } from '@playwright/test';
import { ACADEMY_MODULES } from '../src/content/academy';
import { audit, open } from './helpers';

const MODULE = ACADEMY_MODULES[0]!;

/** Todo lo que el navegador guarda para este sitio, serializado (para comparar antes y después). */
function snapshotStorage(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const out: Record<string, unknown> = {};
    const databases = (await indexedDB.databases()).map((info) => info.name ?? '').sort();
    out.databases = databases;
    for (const name of databases) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      for (const store of Array.from(db.objectStoreNames).sort()) {
        const all = await new Promise<unknown[]>((resolve, reject) => {
          const request = db.transaction(store).objectStore(store).getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        // Las llaves `CryptoKey` y los binarios no se pueden serializar: se cuentan.
        out[`${name}/${store}`] = JSON.stringify(all, (_key, value: unknown) =>
          value instanceof ArrayBuffer || ArrayBuffer.isView(value) || value instanceof CryptoKey ? '[binario]' : value,
        );
      }
      db.close();
    }
    out.localStorage = Object.entries(localStorage).sort();
    out.sessionStorage = Object.entries(sessionStorage).sort();
    const cacheEntries: string[] = [];
    for (const name of await caches.keys()) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) cacheEntries.push(`${name} ${request.url}`);
    }
    out.caches = cacheEntries.sort();
    out.cookie = document.cookie;
    return JSON.stringify(out);
  });
}

async function readProgress(page: Page): Promise<unknown[]> {
  return page.evaluate(
    () =>
      new Promise<unknown[]>((resolve, reject) => {
        const request = indexedDB.open('pwa-data');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const all = db.transaction('academy_progress').objectStore('academy_progress').getAll();
          all.onsuccess = () => {
            db.close();
            resolve(all.result);
          };
          all.onerror = () => reject(all.error);
        };
      }),
  );
}

test.describe('Academia (RF-20 a RF-22)', () => {
  test('AC-4.1: los 5 temas abren sin conexión y sin cuenta, marcados como borrador', async ({ page, context }) => {
    await open(page, '/');
    await context.setOffline(true);
    await page.getByRole('link', { name: 'Aprender' }).click();
    await expect(page.locator('h1')).toHaveText('Aprender');
    for (const module of ACADEMY_MODULES) {
      await page.locator('main').getByRole('link', { name: new RegExp(`^${module.title}`) }).click();
      await expect(page.locator('h1')).toHaveText(module.title);
      await expect(page.getByText('Borrador. Falta la revisión de una persona.')).toBeVisible();
      for (const lesson of module.lessons) {
        await page.getByRole('link', { name: new RegExp(`^${lesson.title}`) }).click();
        await expect(page.locator('h1')).toHaveText(lesson.title);
        await expect(page.getByText(`Parte 1 de ${lesson.sections.length}`)).toBeVisible();
        await page.goBack();
      }
      await page.goBack();
    }
    await context.setOffline(false);
  });

  test('AC-4.3: saltarse una parte no marca la lección; terminarla sí, y persiste al recargar', async ({ page }) => {
    const lesson = MODULE.lessons[0]!;
    const total = lesson.sections.length;
    expect(total).toBeGreaterThan(2);

    // Lee hasta la penúltima parte y se va: la lección NO queda leída.
    await open(page, '/e1/1/1');
    for (let part = 1; part < total - 1; part += 1) {
      await page.getByRole('button', { name: 'Siguiente' }).click();
      await expect(page.getByText(`Parte ${part + 1} de ${total}`)).toBeVisible();
    }
    await page.getByRole('button', { name: 'Atrás' }).first().click();
    await expect(page.locator('h1')).toHaveText(MODULE.title);
    await expect(page.getByText(`Vas en ${total - 1} de ${total} partes.`)).toBeVisible();
    await page.reload();
    await expect(page.getByText(`Vas en ${total - 1} de ${total} partes.`)).toBeVisible();
    await expect(page.getByText('0 de 2 lecciones leídas.')).toBeVisible();
    expect(await readProgress(page)).toEqual([
      { lessonKey: 'm1-l1', moduleKey: 'm1', sectionsRead: lesson.sections.slice(0, total - 1).map((s) => s.key), completed: false },
    ]);

    // Al volver, retoma en la primera parte sin leer (la última) y lo dice; "Anterior" sigue disponible.
    await page.getByRole('link', { name: new RegExp(`^${lesson.title}`) }).click();
    await expect(page.getByText(`Parte ${total} de ${total}`)).toBeVisible();
    await expect(page.getByText('Sigues donde te quedaste.', { exact: false })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Anterior' })).toBeVisible();
    await expect(page.getByText('Lección leída.')).toBeVisible();
    await page.getByRole('button', { name: 'Terminar lección' }).click();
    await expect(page.locator('h1')).toHaveText(MODULE.title);
    await page.reload();
    await expect(page.getByText('1 de 2 lecciones leídas.')).toBeVisible();
    await expect(page.getByRole('link', { name: new RegExp(`^${lesson.title}.*Leída\\.`) })).toBeVisible();
  });

  test('AC-4.2: evaluación con puntaje y explicación; reprueba con 60 %, aprueba al reintentar', async ({ page }) => {
    const questions = [...MODULE.questions].sort((a, b) => a.position - b.position);
    const answer = async (wrong: number) => {
      for (const [index, question] of questions.entries()) {
        const option = index < wrong ? question.options.find((o) => !o.isCorrect)! : question.options.find((o) => o.isCorrect)!;
        await page.getByRole('group', { name: `${index + 1}. ${question.prompt}` }).getByRole('radio', { name: option.text, exact: true }).check();
      }
      await page.getByRole('button', { name: 'Ver mi resultado' }).click();
    };

    await open(page, '/e1/1/q');
    // Sin responder: avisa y no califica.
    await page.getByRole('button', { name: 'Ver mi resultado' }).click();
    await expect(page.getByRole('alert')).toHaveText('Faltan responder 5 preguntas.');

    await answer(2);
    await expect(page.getByRole('heading', { name: 'Acertaste 3 de 5 (60 %)' })).toBeFocused();
    await expect(page.getByText('Aún no apruebas. Se necesita 70 %.', { exact: false })).toBeVisible();
    await expect(page.getByText(`Respuesta correcta: ${questions[0]!.options.find((o) => o.isCorrect)!.text}`)).toBeVisible();
    await expect(page.getByText(questions[0]!.explanation!)).toBeVisible();

    await page.getByRole('button', { name: 'Intentar otra vez' }).click();
    await answer(1);
    await expect(page.getByRole('heading', { name: 'Acertaste 4 de 5 (80 %)' })).toBeVisible();
    await expect(page.getByText('Aprobaste. Se necesita 70 %.')).toBeVisible();

    await page.getByRole('button', { name: 'Volver al tema' }).click();
    await page.reload();
    await expect(page.getByText('Mejor resultado: 80 %. Aprobada.')).toBeVisible();
  });
});

test.describe('Revisar un perfil sospechoso (RF-23)', () => {
  test('AC-4.4: resultado orientativo y ningún rastro en el almacenamiento', async ({ page }) => {
    await open(page, '/');
    // Abre la base local antes, para comparar con el estado normal de la app.
    await open(page, '/e1');
    await open(page, '/');
    const before = await snapshotStorage(page);

    await page.getByRole('link', { name: 'Revisar un perfil sospechoso' }).click();
    await expect(page.locator('h1')).toHaveText('Revisar un perfil sospechoso');
    const groups = page.getByRole('group');
    const count = await groups.count();
    expect(count).toBeGreaterThan(5);
    for (let index = 0; index < count; index += 1) {
      await groups.nth(index).getByRole('radio', { name: index % 2 === 0 ? 'Sí' : 'No', exact: true }).check();
    }
    await page.getByRole('button', { name: 'Ver resultado' }).click();
    await expect(page.getByRole('heading', { name: 'Muchas señales de alerta' })).toBeFocused();
    await expect(page.getByText('Es una orientación, no una certeza.', { exact: false })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Qué puedes hacer' })).toBeVisible();

    expect(await snapshotStorage(page)).toBe(before);
    // Tampoco quedan en la URL ni en el historial de la pestaña.
    expect(page.url()).toMatch(/#\/a7$/);

    // Al salir y volver, empieza vacío.
    await page.getByRole('button', { name: 'Atrás' }).first().click();
    await page.getByRole('link', { name: 'Revisar un perfil sospechoso' }).click();
    await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
    expect(await snapshotStorage(page)).toBe(before);
  });
});

test.describe('Accesibilidad de la Fase 4 (RNF-9)', () => {
  test('Academia y verificador sin infracciones críticas ni graves', async ({ page }, info) => {
    for (const route of ['/e1', '/e1/1', '/e1/1/1', '/e1/1/q', '/a7']) {
      await open(page, route);
      await audit(page, info, route);
    }
    await open(page, '/e1/1/q');
    for (const [index, question] of MODULE.questions.entries()) {
      await page.getByRole('group', { name: `${index + 1}. ${question.prompt}` }).getByRole('radio').first().check();
    }
    await page.getByRole('button', { name: 'Ver mi resultado' }).click();
    await audit(page, info, '/e1/1/q resultado');
    await open(page, '/a7');
    await page.getByRole('button', { name: 'Ver resultado' }).click();
    await audit(page, info, '/a7 resultado');
  });
});

// ---------- Paso 3: verificador de enlaces en la app (RF-24) ----------

async function checkInApp(page: Page, link: string): Promise<void> {
  await page.getByLabel('Enlace').fill(link);
  await page.getByRole('button', { name: 'Revisar enlace' }).click();
}

test.describe('Revisar un enlace (RF-24), contra la API real con Google simulado', () => {
  test('AC-4.5 / AC-4.11: 3 estados, aviso antes de enviar, solo el mismo origen y nada guardado', async ({ page }) => {
    const origins = new Set<string>();
    const bodies: string[] = [];
    page.on('request', (request) => {
      origins.add(new URL(request.url()).origin);
      if (request.method() === 'POST') bodies.push(`${new URL(request.url()).pathname} ${request.postData() ?? ''}`);
    });
    await open(page, '/');
    await open(page, '/e1');
    await open(page, '/');
    const before = await snapshotStorage(page);

    await page.getByRole('link', { name: 'Revisar un enlace' }).click();
    await expect(page.locator('h1')).toHaveText('Revisar un enlace');
    // AC-4.11: antes de enviar, dice que pasa por el servidor y llega a Google.
    await expect(page.getByText('el enlace se envía a nuestro servidor y de ahí a Google Safe Browsing', { exact: false })).toBeVisible();

    // Sin amenazas conocidas: SIEMPRE con el aviso de que no garantiza nada.
    await checkInApp(page, 'https://ejemplo.mx/pagina');
    await expect(page.getByRole('heading', { name: 'Resultado' })).toBeFocused();
    await expect(page.getByText('Sin amenazas conocidas')).toBeVisible();
    await expect(page.getByText('No encontrar amenazas conocidas no garantiza que el enlace sea seguro.', { exact: false })).toBeVisible();
    await expect(page.getByText('https://ejemplo.mx/pagina')).toBeVisible();
    // El enlace se muestra como texto: no se puede abrir desde la app.
    await expect(page.locator('a[href*="ejemplo.mx"]')).toHaveCount(0);

    // Amenaza detectada.
    await page.getByRole('button', { name: 'Revisar otro enlace' }).click();
    await expect(page.getByLabel('Enlace')).toHaveValue('');
    await checkInApp(page, 'https://phishing.ejemplo.mx/');
    await expect(page.getByText('Amenaza detectada')).toBeVisible();
    await expect(page.getByText('Posible sitio engañoso (suplantación o phishing)')).toBeVisible();

    // Google no responde: error, nunca "seguro" (AC-4.7).
    await page.getByRole('button', { name: 'Revisar otro enlace' }).click();
    await checkInApp(page, 'https://ejemplo.mx/simular-error');
    await expect(page.getByText('No pudimos verificar este enlace', { exact: true })).toBeVisible();
    await expect(page.getByText('Eso NO significa que sea seguro', { exact: false })).toBeVisible();
    await expect(page.getByText('Sin amenazas conocidas')).toHaveCount(0);

    // Otro esquema: error comprensible del servidor, junto al campo.
    await page.getByRole('button', { name: 'Revisar otro enlace' }).click();
    await checkInApp(page, 'ftp://ejemplo.mx/archivo');
    await expect(page.getByRole('alert')).toHaveText('Solo se pueden verificar enlaces que empiecen con http:// o https://.');
    await expect(page.getByLabel('Enlace')).toBeFocused();

    // AC-1.9: ninguna petición a otro origen. Los enlaces solo viajaron en el cuerpo de los POST.
    expect([...origins]).toEqual(['http://localhost:4173']);
    expect(bodies.every((body) => body.startsWith('/v1/links/check {"url":'))).toBe(true);
    expect(bodies).toHaveLength(4);
    expect(page.url()).toMatch(/#\/a8$/);
    expect(await snapshotStorage(page)).toBe(before);
  });
});

test.describe('Revisar un enlace (RF-24): fallos de red', () => {
  test('API apagada o que tarda: "no pudimos verificar", nunca "sin amenazas"', async ({ page }) => {
    await open(page, '/a8');
    await page.route('**/v1/links/check', (route) => route.abort('connectionrefused'));
    await checkInApp(page, 'https://ejemplo.mx/');
    await expect(page.getByText('No pudimos verificar este enlace', { exact: true })).toBeVisible();
    await page.unroute('**/v1/links/check');

    // Respuesta 200 con forma rara (por ejemplo, un proxy que devuelve HTML): error.
    await page.route('**/v1/links/check', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<html>ok</html>' }));
    await page.getByRole('button', { name: 'Revisar otro enlace' }).click();
    await checkInApp(page, 'https://ejemplo.mx/');
    await expect(page.getByText('No pudimos verificar este enlace', { exact: true })).toBeVisible();
    await expect(page.getByText('Sin amenazas conocidas')).toHaveCount(0);
  });

  test('límite de tasa: pide esperar', async ({ page }) => {
    await open(page, '/a8');
    await page.route('**/v1/links/check', (route) =>
      route.fulfill({
        status: 429,
        contentType: 'application/problem+json',
        headers: { 'Retry-After': '40' },
        body: JSON.stringify({ code: 'rate-limited', retry_after_seconds: 40 }),
      }),
    );
    await checkInApp(page, 'https://ejemplo.mx/');
    await expect(page.getByText('Espera 40 segundos y vuelve a intentarlo.')).toBeVisible();
  });

  test('sin internet: no envía nada y lo dice', async ({ page, context }) => {
    let sent = 0;
    await open(page, '/a8');
    await page.route('**/v1/links/check', (route) => {
      sent += 1;
      return route.abort();
    });
    await context.setOffline(true);
    await page.getByLabel('Enlace').fill('https://ejemplo.mx/');
    await expect(page.getByRole('button', { name: 'Revisar enlace' })).toBeDisabled();
    await expect(page.getByText('Sin internet no se puede revisar. Las guías siguen disponibles.')).toBeVisible();
    await context.setOffline(false);
    expect(sent).toBe(0);
  });

  test('accesibilidad: formulario y los 3 estados', async ({ page }, info) => {
    await open(page, '/a8');
    await audit(page, info, '/a8');
    const replies: Array<[string, unknown]> = [
      ['sin amenazas', { result: 'no_known_threats', threats: [], normalized_url: 'https://ejemplo.mx/', provider: 'Google Safe Browsing' }],
      ['amenaza', { result: 'threat_detected', threats: [{ type: 'MALWARE', label: 'x' }], normalized_url: 'https://ejemplo.mx/', provider: 'Google Safe Browsing' }],
      ['error', { result: 'error' }],
    ];
    for (const [label, body] of replies) {
      await page.route('**/v1/links/check', (route) =>
        route.fulfill({ status: label === 'error' ? 503 : 200, contentType: 'application/json', body: JSON.stringify(body) }),
      );
      await checkInApp(page, 'https://ejemplo.mx/');
      await expect(page.getByRole('heading', { name: 'Resultado' })).toBeVisible();
      await audit(page, info, `/a8 ${label}`);
      await page.unroute('**/v1/links/check');
      await page.getByRole('button', { name: 'Revisar otro enlace' }).click();
    }
    // Error del campo.
    await page.getByRole('button', { name: 'Revisar enlace' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await audit(page, info, '/a8 campo vacío');
  });
});

test.describe('Navegación (reporte del responsable, 2026-11-18)', () => {
  test('el botón Inicio lleva al inicio en un toque desde una pantalla profunda; no aparece en Inicio', async ({ page }, info) => {
    await open(page, '/');
    await expect(page.getByRole('link', { name: 'Inicio', exact: true })).toHaveCount(0);
    await open(page, '/e1/1/1');
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await audit(page, info, 'barra con Inicio');
    await page.getByRole('link', { name: 'Inicio', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Hola. Aquí tienes apoyo.');
    // También desde una pantalla con PIN pendiente o desde la tienda.
    await open(page, '/e2');
    await page.getByRole('link', { name: 'Inicio', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Hola. Aquí tienes apoyo.');
  });
});
