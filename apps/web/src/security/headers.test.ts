import { describe, expect, it } from 'vitest';
import { APP_CSP, cloudflareHeaders, cspHeader, EXIT_CSP, HSTS } from '../../security-headers';

const rules = (): Map<string, string[]> => {
  const map = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of cloudflareHeaders().split('\n')) {
    if (line.startsWith('#') || line.trim() === '') continue;
    if (!line.startsWith(' ')) {
      current = [];
      map.set(line, current);
    } else current?.push(line.trim());
  }
  return map;
};

describe('_headers de Cloudflare Pages (AC-1.9)', () => {
  it('la app recibe CSP estricta con HTTPS, HSTS y protección contra marcos', () => {
    const app = rules().get('/*') ?? [];
    const csp = app.find((l) => l.startsWith('Content-Security-Policy:')) ?? '';
    expect(csp).toBe(`Content-Security-Policy: ${cspHeader(APP_CSP, true)}`);
    expect(csp).toContain('upgrade-insecure-requests');
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("require-trusted-types-for 'script'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|wasm-unsafe-eval|\*/);
    expect(app).toContain(`Strict-Transport-Security: ${HSTS}`);
    expect(app).toContain('X-Frame-Options: DENY');
    expect(app).toContain('Referrer-Policy: no-referrer');
    expect(app).toContain('Cache-Control: no-cache');
  });

  it('la pantalla de salida quita la CSP de la app y recibe solo la suya', () => {
    for (const path of ['/s', '/s/*']) {
      expect(rules().get(path)).toEqual([
        '! Content-Security-Policy',
        `Content-Security-Policy: ${cspHeader(EXIT_CSP, true)}`,
      ]);
    }
  });

  it('solo los recursos con hash son inmutables', () => {
    expect(rules().get('/assets/*')).toEqual(['! Cache-Control', 'Cache-Control: public, max-age=31536000, immutable']);
  });

  it('HSTS sin preload: la precarga es decisión de producción', () => {
    expect(HSTS).not.toContain('preload');
  });
});
