/**
 * Fase 2, expediente, en Microsoft Edge real (emulación móvil), sobre el build con su CSP.
 *
 * AC-2.1  Fecha y descripción obligatorias; al guardar hay confirmación.
 * AC-2.2  En el IndexedDB REAL del navegador: 0 coincidencias de textos y bytes sembrados.
 * AC-2.3  Los flujos de registro hacen 0 solicitudes de red con datos del incidente.
 * AC-2.4  Formatos y tamaño de D-07; el resto se rechaza con un mensaje comprensible.
 * AC-2.11 Se pide almacenamiento persistente y se avisa que limpiar los datos borra el registro.
 */
import { expect, test, type Page, type Request } from '@playwright/test';
import { attachFiles, open, openFormWithNewPin, scanDatabase, TEST_PIN, typePin } from './helpers';

/** PNG válido de 1×1 px. */
const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const SEED = {
  description: 'Mensaje amenazante E2E ÑANDÚ-4417 con palabras exactas',
  platform: 'Plataforma-E2E-ZK31',
  username: 'agresor_e2e_prueba_77',
  link: 'https://ejemplo.test/perfil/agresor-e2e-19',
  evidenceUrl: 'https://ejemplo.test/publicacion/evidencia-e2e-2024',
  fileName: 'captura-e2e-secreta.png',
};

/** `navigator.storage.persist()` contado y negado, para que el resultado no dependa del navegador. */
async function stubPersist(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const counter = { persist: 0 };
    Object.defineProperty(window, '__persistCalls', { get: () => counter.persist });
    Object.defineProperty(navigator.storage, 'persist', {
      configurable: true,
      value: () => {
        counter.persist += 1;
        return Promise.resolve(false);
      },
    });
    Object.defineProperty(navigator.storage, 'persisted', {
      configurable: true,
      value: () => Promise.resolve(false),
    });
  });
}

const persistCalls = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __persistCalls: number }).__persistCalls);

const recordCount = (page: Page): Promise<number> =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const request = indexedDB.open('pwa-data');
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('secure_records')) {
            db.close();
            resolve(0);
            return;
          }
          const count = db.transaction('secure_records').objectStore('secure_records').count();
          count.onsuccess = () => {
            db.close();
            resolve(count.result);
          };
          count.onerror = () => reject(count.error);
        };
        request.onerror = () => reject(request.error);
      }),
  );

test.describe('Expediente cifrado', () => {
  test('guardar con PIN: obligatorios, D-07, confirmación, nada en claro y sin red', async ({ page }) => {
    await stubPersist(page);
    const requests: Request[] = [];
    page.on('request', (request) => requests.push(request));

    // D-02: el PIN se crea antes del primer registro, desde la propia pantalla de anotar.
    await openFormWithNewPin(page);
    expect(await persistCalls(page)).toBe(0);

    // AC-2.1: sin descripción y sin fecha, no se guarda.
    await page.getByLabel('Fecha').fill('');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.getByText('Escribe la fecha y la hora.')).toBeVisible();
    await expect(page.getByText('Escribe qué pasó.')).toBeVisible();
    await expect(page.getByLabel('Fecha')).toBeFocused();
    await expect(page.getByLabel('¿Qué pasó?')).toHaveAttribute('aria-invalid', 'true');
    expect(await recordCount(page)).toBe(0);

    // Fecha futura: se rechaza.
    await page.getByLabel('Fecha').fill('2099-01-01');
    await page.getByLabel('¿Qué pasó?').fill('x');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.getByText('Elige una fecha y hora que ya pasaron.')).toBeVisible();
    expect(await recordCount(page)).toBe(0);

    // AC-2.4: HEIC, GIF, video y una imagen de más de 5 MB se rechazan con su mensaje.
    await attachFiles(page, [
      { name: 'IMG_0001.HEIC', type: 'image/heic', head: [0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99], size: 64 },
      { name: 'animacion.gif', type: 'image/gif', head: [71, 73, 70, 56, 57, 97], size: 64 },
      { name: 'video.mp4', type: 'video/mp4', head: [0, 0, 0, 24, 102, 116, 121, 112, 105, 115, 111, 109], size: 64 },
      { name: 'grande.jpg', type: 'image/jpeg', head: [0xff, 0xd8, 0xff, 0xe0], size: 5 * 1024 * 1024 + 1 },
    ]);
    const alert = page.getByRole('alert').filter({ hasText: 'No se puede adjuntar' });
    await expect(alert).toContainText('«IMG_0001.HEIC»: es una foto HEIC');
    await expect(alert).toContainText('«animacion.gif»: solo se aceptan imágenes JPG, PNG y WebP');
    await expect(alert).toContainText('«video.mp4»: solo se aceptan imágenes JPG, PNG y WebP');
    await expect(alert).toContainText('«grande.jpg»: pesa más de 5 MB');
    await expect(page.locator('.evidence-list__item')).toHaveCount(0);

    // Datos válidos: textos sembrados, una imagen y un enlace.
    await page.getByLabel('Fecha').fill('2026-11-10');
    await page.getByLabel('Hora', { exact: true }).fill('23:40');
    await page.getByLabel('¿Qué pasó?').fill(SEED.description);
    await page.getByLabel(/¿Dónde pasó\?/).fill(SEED.platform);
    await page.getByLabel('Usuario o nombre').fill(SEED.username);
    await page.getByLabel('Enlace a su perfil').fill(SEED.link);
    await attachFiles(page, [{ name: SEED.fileName, type: 'image/png', base64: PNG_1X1 }]);
    await expect(page.locator('.evidence-list__item')).toHaveCount(1);
    await expect(page.locator('.evidence-list__thumb')).toHaveAttribute('src', /^blob:/);
    await page.getByLabel('Enlace a una publicación o mensaje').fill('javascript:alert(1)');
    await page.getByRole('button', { name: 'Agregar enlace' }).click();
    await expect(page.getByText('Escribe el enlace completo.', { exact: false })).toBeVisible();
    await page.getByLabel('Enlace a una publicación o mensaje').fill(SEED.evidenceUrl);
    await page.getByRole('button', { name: 'Agregar enlace' }).click();

    const beforeSave = requests.length;
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();

    // AC-2.1 y AC-2.11: confirmación y aviso reforzado (persistencia negada).
    await expect(page.locator('h1')).toHaveText('Guardado', { timeout: 30_000 });
    await expect(page.getByRole('status').filter({ hasText: 'quedó guardado' })).toBeVisible();
    await expect(page.locator('.notice--warn')).toContainText('si borras los datos del navegador');
    expect(await persistCalls(page)).toBe(1);

    // AC-2.2 en el IndexedDB real de Edge.
    const CONTROL = 'contigo/v1/kek'; // Está en claro en crypto_meta a propósito: prueba que el escaneo ve la base.
    const scan = await scanDatabase(page, [...Object.values(SEED), '23:40', 'image/png', CONTROL], PNG_1X1);
    expect(scan.stores.secure_records).toBe(3);
    for (const fields of scan.recordFields) expect(fields).toEqual(['ct', 'id', 'iv', 'kid', 'kind', 'v']);
    expect(scan.matches[CONTROL]).toBeGreaterThan(0);
    const { [CONTROL]: _control, ...seeded } = scan.matches;
    expect(seeded).toEqual(Object.fromEntries(Object.keys(seeded).map((key) => [key, 0])));
    expect(scan.imageWindows).toBe(0);

    // AC-2.3: ninguna solicitud lleva datos del incidente; tampoco hay envíos ni otros orígenes.
    const origin = new URL(page.url()).origin;
    for (const request of requests) {
      const body = request.postData() ?? '';
      const haystack = `${request.url()} ${body}`;
      for (const value of Object.values(SEED)) expect(haystack).not.toContain(value);
      expect(['GET', 'HEAD']).toContain(request.method());
      expect(request.url().startsWith(origin) || request.url().startsWith('blob:') || request.url().startsWith('data:')).toBe(
        true,
      );
    }
    expect(requests.slice(beforeSave).filter((request) => !request.url().startsWith('blob:'))).toEqual([]);

    // RF-07: línea de tiempo y detalle, descifrados en memoria.
    await page.getByRole('button', { name: 'Ver mi expediente' }).click();
    await expect(page.locator('.timeline .list__item')).toHaveCount(1);
    await expect(page.locator('.timeline')).toContainText('10 nov 2026, 11:40 p. m.');
    await expect(page.locator('.timeline')).toContainText(SEED.platform);
    await page.locator('.timeline .list__link').first().click();
    await expect(page.locator('.record-text')).toHaveText(SEED.description);
    await expect(page.getByText(SEED.link)).toBeVisible();
    await page.getByRole('button', { name: 'Ver evidencia 1' }).click();
    const image = page.locator('.evidence__image');
    await expect(image).toHaveAttribute('src', /^blob:/);
    expect(await image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1);
    await page.getByRole('button', { name: 'Ver evidencia 2' }).click();
    await expect(page.getByText(SEED.evidenceUrl)).toBeVisible();

    // Borrado individual: una evidencia, con confirmación.
    await page.getByRole('button', { name: 'Quitar evidencia 2' }).click();
    await page.getByRole('button', { name: 'Sí, quitar' }).click();
    await expect(page.getByText('Evidencia quitada.')).toBeVisible();
    await expect(page.locator('.evidence-cards > li')).toHaveCount(1);
    expect(await recordCount(page)).toBe(2);

    // Al recargar, la sesión se cierra: el expediente pide el PIN y no muestra nada.
    await page.reload();
    await open(page, '/d1');
    await expect(page.locator('h1')).toHaveText('Ingresa tu PIN');
    await expect(page.getByText(SEED.description)).toHaveCount(0);
    await typePin(page, TEST_PIN, 'Entrar');
    await expect(page.locator('h1')).toHaveText('Mi expediente', { timeout: 60_000 });

    // Borrar el registro completo: también borra su evidencia.
    await page.locator('.timeline .list__link').first().click();
    await page.getByRole('button', { name: 'Borrar este registro' }).click();
    await page.getByRole('button', { name: 'Cancelar' }).click();
    expect(await recordCount(page)).toBe(2);
    await page.getByRole('button', { name: 'Borrar este registro' }).click();
    await page.getByRole('button', { name: 'Sí, borrar' }).click();
    await expect(page.locator('h1')).toHaveText('Mi expediente');
    expect(await recordCount(page)).toBe(0);
  });

  test('la ayuda sigue sin PIN: /a5 bloqueado muestra orientación, no el formulario', async ({ page }) => {
    await open(page, '/a5');
    await expect(page.locator('h1')).toHaveText('Anotar lo que pasó');
    await expect(page.getByRole('button', { name: 'Guardar en mi expediente' })).toBeVisible();
    await expect(page.locator('form, textarea, input')).toHaveCount(0);
  });

  test('/d3 sin un registro elegido vuelve al expediente; tras recargar, primero pide el PIN', async ({ page }) => {
    await openFormWithNewPin(page);

    // Sesión abierta, sin selección en memoria: vuelve al expediente por reemplazo.
    await open(page, '/d3');
    await expect(page.locator('h1')).toHaveText('Mi expediente');

    // Recargar en /d3 cierra la sesión y olvida la selección: pide el PIN sin mostrar contenido.
    await page.evaluate(() => {
      window.location.hash = '#/d3';
    });
    await page.reload();
    await expect(page.locator('h1')).toHaveText('Ingresa tu PIN');
    await typePin(page, TEST_PIN, 'Entrar');
    await expect(page.locator('h1')).toHaveText('Mi expediente', { timeout: 60_000 });
  });
});
