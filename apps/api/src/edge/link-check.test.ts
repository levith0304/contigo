/**
 * Función de Cloudflare Pages para `/v1/links/check`: MISMO contrato que la API local.
 * Google simulado: nunca se llama a Google en las pruebas.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';
import { DISCLAIMERS } from '../links/core.ts';
import { ProviderError, type ThreatProvider, type ThreatType } from '../links/provider.ts';
import { createLinkCheckHandler, type EdgeEnv } from './link-check.ts';

const openapi = parse(
  readFileSync(join(import.meta.dirname, '../../../../docs/architecture/contracts/openapi.yaml'), 'utf8'),
) as Record<string, unknown>;
const ajv = new Ajv2020({ strict: false, allErrors: true });
(addFormats as unknown as (instance: Ajv2020) => void)(ajv);
ajv.addSchema({ ...openapi, $id: 'openapi' });
function conforms(schema: string, body: unknown): void {
  const validate = ajv.getSchema(`openapi#/components/schemas/${schema}`);
  if (validate === undefined) throw new Error(`Falta el esquema ${schema}`);
  const ok = validate(body);
  expect({ schema, errors: ok ? null : validate.errors }).toEqual({ schema, errors: null });
}

const SITE = 'https://contigo-3up.pages.dev/v1/links/check';
const ENV: EdgeEnv = { SAFE_BROWSING_API_KEY: 'AIzaLLAVE-DE-PRUEBA-0000' };

function setup(behaviour: ThreatType[] | Error = []) {
  let calls = 0;
  const provider: ThreatProvider = {
    async check() {
      calls += 1;
      if (behaviour instanceof Error) throw behaviour;
      return behaviour;
    },
  };
  const handle = createLinkCheckHandler({ provider, now: () => Date.UTC(2026, 10, 18, 12) });
  return { handle, calls: () => calls };
}

function post(body: unknown, init: { ip?: string; type?: string; url?: string; headers?: Record<string, string> } = {}): Request {
  return new Request(init.url ?? SITE, {
    method: 'POST',
    headers: {
      'Content-Type': init.type ?? 'application/json',
      'CF-Connecting-IP': init.ip ?? '203.0.113.77',
      ...init.headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

const consoleSpies: Array<ReturnType<typeof vi.spyOn>> = [];
beforeEach(() => {
  for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) consoleSpies.push(vi.spyOn(console, method));
});
afterEach(() => {
  // Registros (AC-4.8): la función no escribe NADA en la consola.
  for (const spy of consoleSpies) expect(spy).not.toHaveBeenCalled();
  for (const spy of consoleSpies.splice(0)) spy.mockRestore();
});

describe('Cloudflare: resultados (AC-4.5)', () => {
  it('sin amenazas: 200 con el aviso de no garantía y cabeceras de seguridad', async () => {
    const { handle } = setup([]);
    const response = await handle(post({ url: 'https://ejemplo.mx/a#frag' }), ENV);
    expect(response.status).toBe(200);
    const body = await response.json();
    conforms('LinkCheckResult', body);
    expect(body).toMatchObject({ result: 'no_known_threats', normalized_url: 'https://ejemplo.mx/a', disclaimer: DISCLAIMERS.noThreats });
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(response.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(response.headers.get('RateLimit-Limit')).toBe('10');
    expect(response.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('amenaza detectada', async () => {
    const { handle } = setup(['MALWARE']);
    const response = await handle(post({ url: 'http://sitio.example/' }), ENV);
    const body = await response.json();
    conforms('LinkCheckResult', body);
    expect(body).toMatchObject({ result: 'threat_detected', threats: [{ type: 'MALWARE' }] });
  });

  it('ftp:// → 422 sin llamar a Google y sin repetir el enlace', async () => {
    const { handle, calls } = setup([]);
    const response = await handle(post({ url: 'ftp://secreto-unico.example/x' }), ENV);
    expect(response.status).toBe(422);
    const text = await response.text();
    conforms('Problem', JSON.parse(text));
    expect(text).not.toContain('secreto-unico');
    expect(calls()).toBe(0);
  });
});

describe('Cloudflare: error nunca es "seguro" (AC-4.7)', () => {
  it.each<[string, Error, number]>([
    ['no disponible', new ProviderError('unavailable', { retryAfter: 30 }), 503],
    ['tiempo agotado', new ProviderError('timeout'), 504],
    ['respuesta inválida', new ProviderError('invalid-response'), 502],
    ['error inesperado', new Error('raro'), 503],
  ])('%s → %i con result "error"', async (_name, error, status) => {
    const { handle } = setup(error);
    const response = await handle(post({ url: 'https://ejemplo.mx/' }), ENV);
    expect(response.status).toBe(status);
    const body = await response.json();
    conforms('LinkCheckProblem', body);
    expect(body).toMatchObject({ result: 'error', disclaimer: DISCLAIMERS.error });
  });

  it('sin llave configurada (Google real): 503, nunca "sin amenazas"', async () => {
    const handle = createLinkCheckHandler();
    const response = await handle(post({ url: 'https://ejemplo.mx/' }), {});
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ result: 'error' });
  });
});

describe('Cloudflare: entradas', () => {
  it.each<[string, Request, number]>([
    ['GET', new Request(SITE, { method: 'GET' }), 404],
    ['text/plain', post('{"url":"https://ejemplo.mx/"}', { type: 'text/plain' }), 415],
    ['JSON roto', post('{"url":', {}), 400],
    ['campo de más', post({ url: 'https://ejemplo.mx/', extra: 1 }), 400],
    ['url no es texto', post({ url: 42 }), 400],
    ['arreglo', post([{ url: 'https://ejemplo.mx/' }]), 400],
    ['cuerpo vacío', post(''), 400],
    ['más de 4 KiB', post({ url: `https://ejemplo.mx/${'a'.repeat(5000)}` }), 413],
  ])('%s → %i', async (_name, request, status) => {
    const { handle, calls } = setup([]);
    const response = await handle(request, ENV);
    expect(response.status).toBe(status);
    conforms('Problem', await response.json());
    expect(calls()).toBe(0);
  });

  it('acepta application/json con charset', async () => {
    const { handle } = setup([]);
    expect((await handle(post({ url: 'https://ejemplo.mx/' }, { type: 'application/json; charset=utf-8' }), ENV)).status).toBe(200);
  });
});

describe('Cloudflare: límite de tasa (AC-4.8)', () => {
  it('10 por minuto por IP de Cloudflare; X-Forwarded-For no sirve para saltarlo', async () => {
    const { handle } = setup([]);
    for (let i = 0; i < 10; i += 1) {
      const request = post({ url: 'https://ejemplo.mx/' }, { headers: { 'X-Forwarded-For': `198.51.100.${i}` } });
      expect((await handle(request, ENV)).status).toBe(200);
    }
    const limited = await handle(post({ url: 'https://ejemplo.mx/' }), ENV);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get('Retry-After'))).toBeGreaterThan(0);
    conforms('Problem', await limited.json());
    // Otra persona no comparte el límite.
    expect((await handle(post({ url: 'https://ejemplo.mx/' }, { ip: '198.51.100.9' }), ENV)).status).toBe(200);
  });

  it('las inválidas también cuentan', async () => {
    const { handle } = setup([]);
    for (let i = 0; i < 10; i += 1) await handle(post({ url: 'ftp://x' }), ENV);
    expect((await handle(post({ url: 'https://ejemplo.mx/' }), ENV)).status).toBe(429);
  });
});

describe('Cloudflare: simulador solo en local', () => {
  it('en el sitio publicado, SAFE_BROWSING_SIMULATOR no activa el simulador', async () => {
    const handle = createLinkCheckHandler();
    const response = await handle(post({ url: 'https://ejemplo.mx/phishing' }), { SAFE_BROWSING_SIMULATOR: 'true' });
    // Sin llave y sin simulador: error, no una respuesta inventada.
    expect(response.status).toBe(503);
  });

  it('en localhost sí, para probar con `wrangler pages dev`', async () => {
    const handle = createLinkCheckHandler();
    const response = await handle(
      post({ url: 'https://ejemplo.mx/phishing' }, { url: 'http://127.0.0.1:8788/v1/links/check' }),
      { SAFE_BROWSING_SIMULATOR: 'true' },
    );
    expect(await response.json()).toMatchObject({ result: 'threat_detected', threats: [{ type: 'SOCIAL_ENGINEERING' }] });
  });
});
