/**
 * Cabeceras de seguridad (threat-model.md §10.1, RNF-1, SEC-13). Fuente única: las usa
 * `vite preview` como cabeceras y el build las inyecta como <meta> en cada HTML.
 *
 * Diferencias justificadas con §10.1 para la Fase 1:
 * - `img-src 'self' blob:`: `blob:` solo para ver evidencias descifradas en memoria (RF-06,
 *   Fase 2). Esas URL se revocan al cerrar la vista y al bloquear. Sin `data:` y sin orígenes
 *   externos. La pantalla de salida (`EXIT_CSP`) sigue con `img-src 'self'`.
 * - `media-src 'none'`: no hay audio ni video.
 * - `connect-src 'self'`: el verificador de enlaces (Fase 4) llama a `/v1/links/check` en el mismo
 *   origen y el servidor de la app lo reenvía a la API (`vite.config.ts`). Ningún otro origen.
 * - `upgrade-insecure-requests` solo en HTTPS: en http://localhost forzaría HTTPS y rompería
 *   las pruebas locales. HSTS y el HTTPS real quedan para el hospedaje (AC-1.9, sin verificar).
 * - En <meta> no van `frame-ancestors` ni `upgrade-insecure-requests` (el navegador los ignora
 *   o no aplican ahí); por eso las cabeceras del hospedaje siguen siendo obligatorias.
 *
 * El servidor de desarrollo (`vite dev`) NO aplica esta política: React Refresh necesita un
 * script en línea. La CSP se valida con `vite build` + `vite preview`.
 */

const SHARED: readonly string[] = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "media-src 'none'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
];

/** Documento de la app. Única política de Trusted Types permitida: `contigo`. */
export const APP_CSP: readonly string[] = [
  ...SHARED,
  "require-trusted-types-for 'script'",
  'trusted-types contigo',
];

/**
 * Pantalla de salida `/s/`: solo su script, su CSS y su imagen. Sin red, sin manifiesto, sin
 * workers y sin políticas de Trusted Types.
 */
export const EXIT_CSP: readonly string[] = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self'",
  "connect-src 'none'",
  "manifest-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "require-trusted-types-for 'script'",
  "trusted-types 'none'",
];

const HEADER_ONLY: readonly string[] = ["frame-ancestors 'none'"];

export function cspHeader(policy: readonly string[], https: boolean): string {
  return [...policy, ...HEADER_ONLY, ...(https ? ['upgrade-insecure-requests'] : [])].join('; ');
}

export function cspMeta(policy: readonly string[]): string {
  return policy.join('; ');
}

/**
 * HSTS para el entorno HTTPS. Sin `preload`: inscribir el dominio en la lista de precarga es
 * una decisión de producción (dominio definitivo, D-17), no de un entorno de pruebas.
 */
export const HSTS = 'max-age=63072000; includeSubDomains';

/**
 * Archivo `_headers` de Cloudflare Pages, generado desde esta misma fuente. Las reglas se aplican
 * en orden y se combinan; `! Nombre` quita una cabecera puesta por una regla anterior, para que
 * la pantalla de salida reciba SOLO su CSP mínima.
 */
export function cloudflareHeaders(): string {
  const block = (path: string, lines: readonly string[]): string => [path, ...lines.map((l) => `  ${l}`)].join('\n');
  const common = Object.entries(SECURITY_HEADERS).map(([name, value]) => `${name}: ${value}`);
  const exitCsp = [`! Content-Security-Policy`, `Content-Security-Policy: ${cspHeader(EXIT_CSP, true)}`];
  return [
    '# Generado por vite.config.ts desde security-headers.ts. No editar a mano.',
    block('/*', [
      `Content-Security-Policy: ${cspHeader(APP_CSP, true)}`,
      `Strict-Transport-Security: ${HSTS}`,
      ...common,
      'Cache-Control: no-cache',
    ]),
    // index.html, sw.js y los manifiestos quedan en no-cache por `/*`.
    // Recursos con hash en el nombre: inmutables (ADR-003).
    block('/assets/*', ['! Cache-Control', 'Cache-Control: public, max-age=31536000, immutable']),
    block('/s', exitCsp),
    block('/s/*', exitCsp),
    '',
  ].join('\n\n');
}

export const SECURITY_HEADERS: Readonly<Record<string, string>> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy':
    'camera=(), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
};
