/**
 * AC-1.12: cero infracciones críticas de axe-core en las pantallas de la Fase 1.
 * Esta suite también falla con infracciones graves (`serious`), que incluyen el contraste AA.
 * Las moderadas y menores se registran en el reporte, pero no hacen fallar la suite.
 *
 * Reglas: WCAG 2.0, 2.1 y 2.2 niveles A y AA (incluye 2.5.8, tamaño mínimo del objetivo) y
 * las buenas prácticas de axe.
 */
import { expect, test } from '@playwright/test';
import { attachFiles, audit, open, openFormWithNewPin, TEST_PIN, typePin, WRONG_PIN } from './helpers';

/** PNG válido de 1×1 px. */
const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test.describe('Ayuda pública (sin PIN)', () => {
  test('Inicio', async ({ page }, info) => {
    await open(page, '/');
    await audit(page, info, 'Inicio');
    await page.getByText('Cómo funciona Salir').click();
    await audit(page, info, 'Inicio con "Cómo funciona Salir" abierto');
  });

  test('Guía inmediata y Anotar lo que pasó', async ({ page }, info) => {
    await open(page, '/');
    await page.getByRole('button', { name: /Me están acosando/ }).click();
    await expect(page.locator('h1')).toHaveText('Respira. Vamos paso a paso.');
    await audit(page, info, 'Guía inmediata (/a1)');
    await page.getByRole('button', { name: 'Anotar lo que pasó' }).click();
    await expect(page.locator('h1')).toHaveText('Anotar lo que pasó');
    await audit(page, info, 'Anotar lo que pasó (/a5)');
  });

  test('Guías por tipo', async ({ page }, info) => {
    await open(page, '/a2');
    await audit(page, info, 'Selector de guías (/a2)');
    for (const route of ['/a2/1', '/a2/2', '/a2/3', '/a2/4']) {
      await open(page, route);
      await audit(page, info, `Guía ${route}`);
    }
  });

  test('Directorio', async ({ page }, info) => {
    await open(page, '/a4');
    await audit(page, info, 'Directorio (/a4)');
  });

  test('Privacidad y ruta inexistente', async ({ page }, info) => {
    await open(page, '/i1');
    await audit(page, info, 'Privacidad (/i1)');
    await open(page, '/no-existe');
    await audit(page, info, 'Ruta no encontrada');
  });

  test('Sin conexión', async ({ page, context }, info) => {
    await open(page, '/');
    await context.setOffline(true);
    await expect(page.getByText('Sin internet.', { exact: false })).toBeVisible();
    await audit(page, info, 'Inicio sin conexión (banda)');
    await context.setOffline(false);
  });
});

test.describe('PIN', () => {
  test('Crear PIN, ingresar PIN y pausa por intentos', async ({ page }, info) => {
    await open(page, '/p1');
    await audit(page, info, 'Crear PIN: aviso (/p1)');

    // Error: seguir sin marcar la casilla.
    await page.getByRole('button', { name: 'Crear PIN' }).click();
    await expect(page.getByRole('alert')).toBeVisible();
    await audit(page, info, 'Crear PIN: aviso con error');

    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: 'Prefiero usar una frase de paso' }).click();
    await expect(page.locator('h1')).toHaveText('Crea tu frase de paso');
    await audit(page, info, 'Crear frase de paso');
    await page.getByRole('button', { name: 'Prefiero usar un PIN' }).click();

    await expect(page.locator('h1')).toHaveText('Escribe un PIN');
    await audit(page, info, 'Crear PIN: teclado');
    await typePin(page, '1234', 'Seguir');
    await expect(page.getByRole('alert')).toBeVisible();
    await audit(page, info, 'Crear PIN: PIN débil rechazado');

    await typePin(page, TEST_PIN, 'Seguir');
    await expect(page.locator('h1')).toHaveText('Escríbelo otra vez');
    await audit(page, info, 'Crear PIN: confirmar');
    await typePin(page, TEST_PIN, 'Guardar');
    await expect(page.locator('h1')).toHaveText('Listo. Ya tienes PIN.', { timeout: 60_000 });
    await audit(page, info, 'Crear PIN: listo');

    // Sección protegida desbloqueada.
    await page.getByRole('button', { name: 'Continuar' }).click();
    await open(page, '/d1');
    await audit(page, info, 'Mi expediente desbloqueado (/d1)');

    // Recargar bloquea: la sección protegida pide el PIN.
    await page.reload();
    await open(page, '/p2');
    await expect(page.locator('h1')).toHaveText('Ingresa tu PIN');
    await audit(page, info, 'Ingresar PIN (/p2)');

    await typePin(page, WRONG_PIN, 'Entrar');
    await expect(page.locator('.pin-message .notice')).toBeVisible({ timeout: 60_000 });
    await audit(page, info, 'Ingresar PIN: PIN incorrecto');

    for (let attempt = 2; attempt <= 5; attempt += 1) {
      await expect(page.getByRole('button', { name: 'Entrar' })).toBeEnabled({ timeout: 60_000 });
      await typePin(page, WRONG_PIN, 'Entrar');
    }
    await expect(page.getByRole('timer')).toBeVisible({ timeout: 60_000 });
    await audit(page, info, 'Ingresar PIN: pausa por intentos');
  });
});

test.describe('Pantalla de salida', () => {
  test('Salir desde Inicio (camuflado)', async ({ page }, info) => {
    await open(page, '/');
    await page.getByRole('button', { name: /Salir ahora/ }).click();
    await page.waitForURL('**/s/**');
    await expect(page.locator('#exit img')).toBeVisible();
    await audit(page, info, 'Salida camuflada (/s/)');
  });

  test('Salida transparente', async ({ page }, info) => {
    await page.goto('/s/');
    await page.evaluate(() => window.localStorage.setItem('p.a', 't'));
    await page.reload();
    await expect(page.locator('.exit__message')).toBeVisible();
    await audit(page, info, 'Salida transparente (/s/)');
  });
});

test.describe('Expediente (Fase 2)', () => {
  test('Anotar con PIN, guardar, línea de tiempo y detalle', async ({ page }, info) => {
    await open(page, '/');
    await page.getByRole('button', { name: /Me están acosando/ }).click();
    await page.getByRole('button', { name: 'Anotar lo que pasó' }).click();
    await audit(page, info, 'Anotar lo que pasó bloqueado (/a5)');

    await openFormWithNewPin(page);
    await audit(page, info, 'Formulario vacío (/a5 desbloqueado)');

    await page.getByLabel('Fecha').fill('');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.getByText('Escribe qué pasó.')).toBeVisible();
    await audit(page, info, 'Formulario con errores');

    await page.getByLabel('Fecha').fill('2026-11-10');
    await page.getByLabel('¿Qué pasó?').fill('Texto de prueba de accesibilidad.');
    await attachFiles(page, [
      { name: 'captura.png', type: 'image/png', base64: PNG_1X1 },
      { name: 'foto.heic', type: 'image/heic', head: [0, 0, 0, 24, 102, 116, 121, 112, 104, 101, 105, 99], size: 64 },
    ]);
    await expect(page.getByText(/es una foto HEIC/)).toBeVisible();
    await page.getByLabel('Enlace a una publicación o mensaje').fill('https://ejemplo.test/publicacion');
    await page.getByRole('button', { name: 'Agregar enlace' }).click();
    await audit(page, info, 'Formulario con evidencias y un archivo rechazado');

    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Guardado', { timeout: 30_000 });
    await audit(page, info, 'Guardado (confirmación)');

    await page.getByRole('button', { name: 'Ver mi expediente' }).click();
    await expect(page.locator('h1')).toHaveText('Mi expediente');
    await expect(page.locator('.timeline .list__item')).toHaveCount(1);
    await audit(page, info, 'Mi expediente con un registro (/d1)');

    await page.locator('.timeline .list__link').first().click();
    await expect(page.locator('h1')).toHaveText('Registro');
    await page.getByRole('button', { name: 'Ver evidencia 1' }).click();
    await expect(page.locator('.evidence__image')).toBeVisible();
    await audit(page, info, 'Registro con evidencia abierta (/d3)');

    await page.getByRole('button', { name: 'Borrar este registro' }).click();
    await audit(page, info, 'Registro: confirmar borrado');
    await page.getByRole('button', { name: 'Sí, borrar' }).click();
    await expect(page.locator('h1')).toHaveText('Mi expediente');
    await expect(page.getByText('Todavía no hay nada aquí.', { exact: false })).toBeVisible();
    await audit(page, info, 'Mi expediente vacío (/d1)');
  });
});

test.describe('Olvidé mi PIN y Borrar mis datos (Fase 2)', () => {
  test('pantallas de RF-18', async ({ page }, info) => {
    await openFormWithNewPin(page);
    await page.reload();
    await open(page, '/p2');
    await expect(page.locator('h1')).toHaveText('Ingresa tu PIN');
    await page.getByRole('button', { name: 'Olvidé mi PIN' }).click();
    await expect(page.locator('h1')).toHaveText('Olvidé mi PIN');
    await audit(page, info, 'Olvidé mi PIN (/p3)');

    await page.getByRole('button', { name: 'Borrar todo y empezar de nuevo' }).click();
    await expect(page.locator('h1')).toHaveText('Borrar mis datos');
    await audit(page, info, 'Borrar mis datos: explicación (/d4)');

    await page.getByRole('button', { name: 'Continuar' }).click();
    await page.getByRole('button', { name: 'Borrar todo' }).click();
    await expect(page.getByText('Escribe BORRAR para confirmar.')).toBeVisible();
    await audit(page, info, 'Borrar mis datos: confirmación con error');

    await page.getByLabel('Para confirmar, escribe BORRAR').fill('BORRAR');
    await page.getByRole('button', { name: 'Borrar todo' }).click();
    await expect(page.locator('h1')).toHaveText('Listo. Se borraron tus datos.', { timeout: 30_000 });
    await audit(page, info, 'Borrar mis datos: listo');
  });
});

test.describe('Exportar PDF (Fase 2)', () => {
  test('pantallas de RF-09', async ({ page }, info) => {
    await openFormWithNewPin(page);
    await page.getByLabel('¿Qué pasó?').fill('Registro para exportar.');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Guardado', { timeout: 30_000 });
    await page.getByRole('button', { name: 'Ver mi expediente' }).click();
    await page.getByRole('button', { name: 'Exportar PDF' }).click();
    await expect(page.getByText('El PDF no está cifrado.')).toBeVisible();
    await audit(page, info, 'Exportar PDF: elegir y aviso (/d5)');

    await page.locator('fieldset .check input').first().uncheck();
    await page.getByRole('button', { name: 'Entiendo. Crear el PDF' }).click();
    await expect(page.getByText('Elige al menos un registro.')).toBeVisible();
    await audit(page, info, 'Exportar PDF: sin selección');

    await page.locator('fieldset .check input').first().check();
    await page.getByRole('button', { name: 'Entiendo. Crear el PDF' }).click();
    await expect(page.locator('h1')).toHaveText('Tu PDF está listo', { timeout: 60_000 });
    await audit(page, info, 'Exportar PDF: listo');
  });
});

test.describe('Ajustes (Fase 2, RF-15)', () => {
  test('modo de la app e instalación', async ({ page }, info) => {
    await open(page, '/c1');
    await audit(page, info, 'Ajustes en modo calculadora (/c1)');
    await page.getByRole('radio', { name: /Nombre original/ }).check();
    await expect(page.getByRole('status').filter({ hasText: 'nombre original' })).toBeVisible();
    await audit(page, info, 'Ajustes en modo nombre original');
  });
});

test.describe('Fase 3, paso 1', () => {
  test('cómo denunciar, contactos y preparar denuncia', async ({ page }, info) => {
    await open(page, '/a6');
    await audit(page, info, 'Cómo denunciar (/a6)');
    await open(page, '/a6/1');
    await audit(page, info, 'Guía ante una autoridad (/a6/1)');
    await open(page, '/a6/4');
    await audit(page, info, 'Guía de una red (/a6/4)');

    await openFormWithNewPin(page);
    await page.getByLabel('¿Qué pasó?').fill('Registro para la denuncia.');
    await page.getByRole('button', { name: 'Guardar', exact: true }).click();
    await expect(page.locator('h1')).toHaveText('Guardado', { timeout: 30_000 });

    await open(page, '/d2');
    await audit(page, info, 'Contactos vacío (/d2)');
    await page.getByRole('button', { name: 'Agregar contacto' }).click();
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByText('Escribe el nombre, de hasta 60 caracteres.')).toBeVisible();
    await audit(page, info, 'Contactos: formulario con errores');
    await page.getByLabel('Nombre').fill('Persona de prueba');
    await page.getByLabel('Teléfono').fill('55 1234 5678');
    await page.getByRole('button', { name: 'Guardar' }).click();
    await expect(page.getByRole('heading', { name: 'Persona de prueba' })).toBeVisible();
    await audit(page, info, 'Contactos con uno');
    await page.getByRole('button', { name: 'Avisar a Persona de prueba' }).click();
    await expect(page.getByLabel('Mensaje para Persona de prueba')).toBeVisible();
    await audit(page, info, 'Contactos: avisar con mensaje (RF-14)');

    await open(page, '/d6');
    await page.getByRole('button', { name: 'Ver vista previa' }).click();
    await expect(page.getByRole('region', { name: 'Vista previa del texto' })).toBeVisible();
    await audit(page, info, 'Preparar denuncia con vista previa (/d6)');
    await page.getByRole('button', { name: 'Entiendo. Crear la denuncia' }).click();
    await expect(page.locator('h1')).toHaveText('Tu denuncia está lista', { timeout: 60_000 });
    await audit(page, info, 'Denuncia lista');
  });
});
