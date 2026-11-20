/**
 * Producción: reenvío de Cloudflare → API de Node, y el candado de la API (`PROXY_SECRET`).
 */
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.ts';
import { readConfig } from '../config.ts';
import { createSimulatedProvider } from '../links/provider.ts';
import { createApiProxy } from './api-proxy.ts';

const SECRET = 's'.repeat(40);
const ENV = { API_ORIGIN: 'https://api.ejemplo.test', PROXY_SECRET: SECRET };

describe('reenvío de Cloudflare a la API', () => {
  it('reenvía solo cabeceras conocidas, agrega el secreto y la IP de Cloudflare, y devuelve las cookies', async () => {
    const fetcher = vi.fn(async (_url: URL | string, _init?: RequestInit) => {
      const headers = new Headers({ 'content-type': 'application/json' });
      headers.append('set-cookie', 'a=1; Path=/v1/auth; HttpOnly; Secure; SameSite=Strict');
      headers.append('set-cookie', 'b=2; Path=/; HttpOnly; Secure; SameSite=Strict');
      return new Response('{"ok":true}', { status: 201, headers });
    });
    const proxy = createApiProxy(fetcher as unknown as typeof fetch);
    const request = new Request('https://contigo.pages.dev/v1/auth/login?x=1', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: 'c=3',
        origin: 'https://contigo.pages.dev',
        'x-csrf-token': 'tok',
        'cf-connecting-ip': '203.0.113.7',
        'x-forwarded-for': '1.2.3.4',
        'x-contigo-proxy': 'falso',
        'x-contigo-client-ip': '9.9.9.9',
        'x-inventada': 'no',
      },
      body: '{"email":"a@b.co"}',
    });
    const response = await proxy(request, ENV);

    const [url, init] = fetcher.mock.calls[0] as [URL, RequestInit];
    expect(String(url)).toBe('https://api.ejemplo.test/v1/auth/login?x=1');
    const sent = new Headers(init.headers);
    expect(sent.get('x-contigo-proxy')).toBe(SECRET);
    expect(sent.get('x-contigo-client-ip')).toBe('203.0.113.7');
    expect(sent.get('x-forwarded-for')).toBeNull();
    expect(sent.get('x-inventada')).toBeNull();
    expect(sent.get('cookie')).toBe('c=3');
    expect(sent.get('origin')).toBe('https://contigo.pages.dev');
    expect(sent.get('x-csrf-token')).toBe('tok');
    expect(new TextDecoder().decode(init.body as ArrayBuffer)).toBe('{"email":"a@b.co"}');

    expect(response.status).toBe(201);
    expect(response.headers.getSetCookie()).toHaveLength(2);
    expect(await response.json()).toEqual({ ok: true });
  });

  it('sin configuración responde 503 y con la API caída 502 (la app sigue)', async () => {
    const proxy = createApiProxy(vi.fn() as unknown as typeof fetch);
    expect((await proxy(new Request('https://x.test/v1/me'), {})).status).toBe(503);
    const down = createApiProxy((async () => {
      throw new Error('caída');
    }) as unknown as typeof fetch);
    expect((await down(new Request('https://x.test/v1/me'), ENV)).status).toBe(502);
  });
});

describe('candado de la API (PROXY_SECRET)', () => {
  const app = () =>
    buildApp({ config: readConfig({ PROXY_SECRET: SECRET }), provider: createSimulatedProvider() });

  it('sin el secreto: 403 en todo salvo /health', async () => {
    const api = app();
    expect((await api.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
    expect((await api.inject({ method: 'GET', url: '/v1/content/latest' })).statusCode).toBe(403);
    expect((await api.inject({ method: 'GET', url: '/v1/content/latest', headers: { 'x-contigo-proxy': 'x'.repeat(40) } })).statusCode).toBe(403);
    expect((await api.inject({ method: 'GET', url: '/v1/content/latest', headers: { 'x-contigo-proxy': SECRET } })).statusCode).toBe(404);
    await api.close();
  });

  it('el límite de tasa cuenta por la IP que manda el reenvío, no por la del reenvío', async () => {
    const api = app();
    const check = (ip: string) =>
      api.inject({
        method: 'POST',
        url: '/v1/links/check',
        headers: { 'x-contigo-proxy': SECRET, 'x-contigo-client-ip': ip },
        payload: { url: 'https://ejemplo.org' },
      });
    for (let i = 0; i < 10; i += 1) expect((await check('203.0.113.1')).statusCode).toBe(200);
    expect((await check('203.0.113.1')).statusCode).toBe(429);
    // Otra persona detrás del mismo reenvío no queda bloqueada.
    expect((await check('203.0.113.2')).statusCode).toBe(200);
    await api.close();
  });

  it('PROXY_SECRET corto se rechaza al arrancar', () => {
    expect(() => readConfig({ PROXY_SECRET: 'corto' })).toThrow(/PROXY_SECRET/);
    expect(readConfig({ TRUST_PROXY: 'nueve' }).trustProxy).toBe(false);
    expect(readConfig({ TRUST_PROXY: '2' }).trustProxy).toBe(2);
  });
});
