/**
 * Validación de los manifiestos del modo discreto (RF-15, D-05, AC-2.8; ADR-004, "Criterios de
 * aceptación"). Función pura: recibe el JSON y devuelve los problemas encontrados.
 *
 * Reglas:
 * - Campos de instalación completos: `id`, `name`, `short_name`, `start_url` dentro de `scope`,
 *   `display: standalone`, colores, e íconos PNG de 192 y 512 (y uno `maskable`).
 * - `id` distinto en cada versión: dos instalaciones pueden convivir y ninguna "actualiza" a la otra.
 * - Versión discreta: ni el nombre, ni el nombre corto, ni las rutas de los íconos contienen palabras
 *   de la lista prohibida. "Contigo" solo se permite en la versión visible.
 *
 * Lo que esto NO comprueba: cómo lo muestra cada sistema al instalar (spike manual, AC-1.11).
 */

/** Palabras que delatan el tema. Se comparan sin acentos y en minúsculas, como subcadena. */
export const FORBIDDEN_WORDS: readonly string[] = [
  'contigo',
  'acoso',
  'acosa',
  'violencia',
  'ayuda',
  'denuncia',
  'agresor',
  'agresion',
  'victima',
  'abuso',
  'emergencia',
  'expediente',
  'evidencia',
];

export type ManifestRole = 'discreet' | 'visible';

export interface ManifestIssue {
  readonly field: string;
  readonly problem: string;
}

const normalize = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase();

/** Palabras prohibidas que aparecen en `text`. En la versión visible se permite "contigo". */
export function forbiddenIn(text: string, role: ManifestRole): string[] {
  const plain = normalize(text);
  return FORBIDDEN_WORDS.filter((word) => !(role === 'visible' && word === 'contigo') && plain.includes(word));
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function checkManifest(manifest: unknown, role: ManifestRole): ManifestIssue[] {
  const issues: ManifestIssue[] = [];
  const add = (field: string, problem: string): void => {
    issues.push({ field, problem });
  };
  if (!isObject(manifest)) return [{ field: '(raíz)', problem: 'no es un objeto JSON' }];

  for (const field of ['id', 'name', 'short_name', 'start_url', 'scope', 'display', 'theme_color', 'background_color']) {
    if (typeof manifest[field] !== 'string' || (manifest[field] as string).trim() === '') add(field, 'falta');
  }
  const { id, name, short_name: shortName, start_url: startUrl, scope, display } = manifest as Record<string, string>;
  if (typeof shortName === 'string' && shortName.length > 12) add('short_name', 'más de 12 caracteres: se corta');
  if (display !== undefined && display !== 'standalone') add('display', 'debe ser standalone');
  if (typeof startUrl === 'string' && typeof scope === 'string' && !startUrl.startsWith(scope)) {
    add('start_url', 'fuera de scope');
  }
  for (const field of ['theme_color', 'background_color']) {
    const value = manifest[field];
    if (typeof value === 'string' && !HEX_COLOR.test(value)) add(field, 'no es un color #RRGGBB');
  }
  if (typeof id === 'string' && !id.startsWith('/')) add('id', 'debe ser una ruta del mismo origen');

  const icons = manifest.icons;
  if (!Array.isArray(icons) || icons.length === 0) {
    add('icons', 'falta');
  } else {
    const sizes = new Set<string>();
    let maskable = false;
    icons.forEach((icon, index) => {
      if (!isObject(icon) || typeof icon.src !== 'string' || typeof icon.sizes !== 'string') {
        add(`icons[${index}]`, 'incompleto');
        return;
      }
      if (icon.type !== 'image/png') add(`icons[${index}].type`, 'debe ser image/png');
      sizes.add(icon.sizes);
      if (typeof icon.purpose === 'string' && icon.purpose.split(' ').includes('maskable')) maskable = true;
      for (const word of forbiddenIn(icon.src, role)) add(`icons[${index}].src`, `contiene "${word}"`);
    });
    for (const size of ['192x192', '512x512']) if (!sizes.has(size)) add('icons', `falta el de ${size}`);
    if (!maskable) add('icons', 'falta uno maskable');
  }

  for (const [field, value] of [
    ['name', name],
    ['short_name', shortName],
  ] as const) {
    if (typeof value === 'string') for (const word of forbiddenIn(value, role)) add(field, `contiene "${word}"`);
  }
  return issues;
}

/** Revisa un conjunto de versiones: cada una por separado y que los `id` no se repitan. */
export function checkManifestSet(
  versions: ReadonlyArray<{ readonly label: string; readonly manifest: unknown; readonly role: ManifestRole }>,
): ManifestIssue[] {
  const issues = versions.flatMap(({ label, manifest, role }) =>
    checkManifest(manifest, role).map((issue) => ({ field: `${label}.${issue.field}`, problem: issue.problem })),
  );
  const ids = versions.map(({ manifest }) => (isObject(manifest) ? manifest.id : undefined));
  if (new Set(ids).size !== ids.length) issues.push({ field: 'id', problem: 'repetido entre versiones' });
  return issues;
}
