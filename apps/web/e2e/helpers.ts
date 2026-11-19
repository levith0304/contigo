/** Utilidades compartidas por las pruebas e2e y de accesibilidad. Corren en Edge real. */
import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';

const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
const BLOCKING = new Set(['critical', 'serious']);

/** PIN de prueba: solo vive en el navegador efímero de la prueba. */
export const TEST_PIN = '583920';
export const WRONG_PIN = '271946';

/** AC-1.12 / RNF-9: falla con infracciones críticas o graves; adjunta el detalle completo. */
export async function audit(page: Page, testInfo: TestInfo, label: string): Promise<void> {
  // Deja terminar la animación de entrada para medir los colores finales.
  await page.waitForTimeout(400);
  const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const violations = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    help: v.help,
    nodes: v.nodes.map((n) => ({ target: n.target.join(' '), summary: n.failureSummary })),
  }));
  await testInfo.attach(`axe: ${label}`, {
    body: JSON.stringify(
      {
        label,
        url: page.url(),
        passes: results.passes.map((p) => p.id),
        incomplete: results.incomplete.map((i) => ({
          id: i.id,
          nodes: i.nodes.map((n) => ({ target: n.target.join(' '), summary: n.failureSummary })),
        })),
        violations,
      },
      null,
      2,
    ),
    contentType: 'application/json',
  });
  const blocking = violations.filter((v) => v.impact != null && BLOCKING.has(v.impact));
  expect.soft(blocking, `${label}: infracciones críticas o graves`).toEqual([]);
}

export async function open(page: Page, route: string): Promise<void> {
  await page.goto(`/#${route}`);
  await expect(page.locator('h1')).toBeVisible();
}

export async function typePin(page: Page, pin: string, submit: string): Promise<void> {
  for (const digit of pin) await page.getByRole('button', { name: digit, exact: true }).click();
  await page.getByRole('button', { name: submit, exact: true }).click();
}

/** Desde la pantalla de aviso de Crear PIN hasta "Listo" y "Continuar". */
export async function createPin(page: Page): Promise<void> {
  await expect(page.locator('h1')).toHaveText('Crea tu PIN');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Crear PIN' }).click();
  await typePin(page, TEST_PIN, 'Seguir');
  await expect(page.locator('h1')).toHaveText('Escríbelo otra vez');
  await typePin(page, TEST_PIN, 'Guardar');
  await expect(page.locator('h1')).toHaveText('Listo. Ya tienes PIN.', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Continuar' }).click();
}

/** Inicio → "Me están acosando" → "Anotar lo que pasó" → "Guardar en mi expediente" → PIN → formulario. */
export async function openFormWithNewPin(page: Page): Promise<void> {
  await open(page, '/');
  await page.getByRole('button', { name: /Me están acosando/ }).click();
  await page.getByRole('button', { name: 'Anotar lo que pasó' }).click();
  await page.getByRole('button', { name: 'Guardar en mi expediente' }).click();
  await createPin(page);
  await expect(page.locator('h1')).toHaveText('Anotar lo que pasó');
  await expect(page.getByLabel('¿Qué pasó?')).toBeVisible();
}

export interface FakeFile {
  name: string;
  type: string;
  /** Bytes en base64. */
  base64?: string;
  /** Archivo generado: `head` (bytes iniciales) y relleno de ceros hasta `size`. */
  head?: number[];
  size?: number;
}

/**
 * Adjunta archivos al <input type="file"> como lo haría el selector del sistema. Se construyen
 * dentro del navegador: no hace falta el tipo `Buffer` de Node.
 */
export async function attachFiles(page: Page, files: FakeFile[]): Promise<void> {
  await page.locator('input[type="file"]').evaluate((input: HTMLInputElement, list: FakeFile[]) => {
    const transfer = new DataTransfer();
    for (const file of list) {
      let bytes: Uint8Array<ArrayBuffer>;
      if (file.base64 !== undefined) {
        bytes = Uint8Array.from(atob(file.base64), (char) => char.charCodeAt(0));
      } else {
        bytes = new Uint8Array(file.size ?? 0);
        bytes.set(file.head ?? []);
      }
      transfer.items.add(new File([bytes], file.name, { type: file.type }));
    }
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, files);
}

export interface DbScan {
  stores: Record<string, number>;
  /** Por cada texto buscado: coincidencias en cadenas y en bytes (UTF-8) de TODA la base. */
  matches: Record<string, number>;
  /** Ventanas de 16 bytes de `imageBase64` encontradas en algún buffer guardado. */
  imageWindows: number;
  recordFields: string[][];
}

/** AC-2.2 en el navegador real: vuelca `pwa-data` completo y busca los datos sembrados. */
export function scanDatabase(page: Page, needles: string[], imageBase64: string): Promise<DbScan> {
  return page.evaluate(
    async ({ needles, imageBase64 }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('pwa-data');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const strings: string[] = [];
      const buffers: Uint8Array[] = [];
      const collect = (value: unknown): void => {
        if (value === null || value === undefined) return;
        if (typeof value === 'string') strings.push(value);
        else if (typeof value === 'number' || typeof value === 'boolean') strings.push(String(value));
        else if (value instanceof Uint8Array) buffers.push(new Uint8Array(value));
        else if (value instanceof ArrayBuffer) buffers.push(new Uint8Array(value.slice(0)));
        else if (typeof value === 'object' && !(value instanceof CryptoKey)) {
          for (const [key, child] of Object.entries(value)) {
            strings.push(key);
            collect(child);
          }
        }
      };
      const stores: Record<string, number> = {};
      const recordFields: string[][] = [];
      for (const name of Array.from(db.objectStoreNames)) {
        const all = await new Promise<unknown[]>((resolve, reject) => {
          const request = db.transaction(name).objectStore(name).getAll();
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        stores[name] = all.length;
        if (name === 'secure_records') for (const record of all) recordFields.push(Object.keys(record as object).sort());
        collect(all);
      }
      db.close();

      const find = (haystack: Uint8Array, needle: Uint8Array): boolean => {
        outer: for (let i = 0; i + needle.length <= haystack.length; i += 1) {
          for (let j = 0; j < needle.length; j += 1) if (haystack[i + j] !== needle[j]) continue outer;
          return true;
        }
        return false;
      };
      const encoder = new TextEncoder();
      const matches: Record<string, number> = {};
      for (const needle of needles) {
        const bytes = encoder.encode(needle);
        matches[needle] =
          strings.filter((value) => value.toLowerCase().includes(needle.toLowerCase())).length +
          buffers.filter((buffer) => find(buffer, bytes)).length;
      }
      const image = Uint8Array.from(atob(imageBase64), (char) => char.charCodeAt(0));
      let imageWindows = 0;
      for (let i = 0; i + 16 <= image.length; i += 1) {
        const window = image.subarray(i, i + 16);
        if (buffers.some((buffer) => find(buffer, window))) imageWindows += 1;
      }
      return { stores, matches, imageWindows, recordFields };
    },
    { needles, imageBase64 },
  );
}
