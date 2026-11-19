/**
 * Pruebas de contrato de la API (Fase 4, paso 1): `openapi.yaml` + `links-check.md` §11.
 * Google simulado: nunca se llama a Google en las pruebas.
 *
 * AC-4.5 Solo http/https; 3 estados; el aviso de no garantía siempre en "sin amenazas".
 * AC-4.7 Si Google falla o tarda, la respuesta es error, nunca "sin amenazas".
 * AC-4.8 Los registros no contienen el enlace ni la IP; el límite de tasa devuelve 429.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { buildApp, DISCLAIMERS, THREAT_LABELS } from './app.ts';
import { readConfig } from './config.ts';
import { ProviderError, type ThreatProvider, type ThreatType } from './links/provider.ts';
import { LINK_DISCLAIMERS, THREAT_TYPE_LABELS } from '../../web/src/services/link-check.ts';

// ---------- Esquemas del OpenAPI (fuente de verdad) ----------

const openapi = parse(
  readFileSync(join(import.meta.dirname, '../../../docs/architecture/contracts/openapi.yaml'), 'utf8'),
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

// ---------- Montaje ----------

const KEY = 'AIzaLLAVE-DE-PRUEBA-0000';
const logs: string[] = [];
const logStream = new Writable({
  write(chunk: Buffer, _encoding, done) {
    logs.push(chunk.toString('utf8'));
    done();
  },
});

type Behaviour = ThreatType[] | ProviderError | Error;
function makeApp(behaviour: Behaviour = [], env: Record<string, string> = {}) {
  let calls = 0;
  const provider: ThreatProvider = {
    async check() {
      calls += 1;
      if (behaviour instanceof Error) throw behaviour;
      return behaviour;
    },
  };
  const app = buildApp({
    config: readConfig({ SAFE_BROWSING_API_KEY: KEY, ...env }),
    provider,
    logStream,
    now: () => Date.UTC(2026, 10, 18, 12, 0, 0),
  });
  return { app, calls: () => calls };
}

const check = (app: ReturnType<typeof makeApp>['app'], url: unknown, headers: Record<string, string> = {}) =>
  app.inject({ method: 'POST', url: '/v1/links/check', payload: { url }, headers, remoteAddress: '203.0.113.77' });

afterEach(() => {
  logs.length = 0;
});

// ---------- /health ----------

describe('/health', () => {
  it('200 ok, sin detalles internos, con no-store', async () => {
    const { app } = makeApp();
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    conforms('Health', response.json());
    expect(response.json()).toEqual({ status: 'ok', version: '0.1.0', time: '2026-11-18T12:00:00.000Z' });
  });

  it('arranca y responde ok aunque falte la llave de Google (RNF-7)', async () => {
    const app = buildApp({ config: readConfig({}), provider: { check: async () => [] }, logStream });
    expect((await app.inject({ method: 'GET', url: '/health' })).json()).toMatchObject({ status: 'ok' });
  });
});

// ---------- Los 3 estados (AC-4.5) ----------

describe('/v1/links/check: resultados', () => {
  it('sin amenazas: 200, enlace normalizado (sin #fragmento) y el aviso de no garantía', async () => {
    const { app } = makeApp([]);
    const response = await check(app, 'https://ejemplo.mx/a#frag');
    expect(response.statusCode).toBe(200);
    const body = response.json();
    conforms('LinkCheckResult', body);
    expect(body).toMatchObject({
      result: 'no_known_threats',
      label: 'Sin amenazas conocidas',
      threats: [],
      normalized_url: 'https://ejemplo.mx/a',
      provider: 'Google Safe Browsing',
    });
    expect(body.disclaimer).toBe(DISCLAIMERS.noThreats);
    expect(body.disclaimer).toContain('no garantiza');
    expect(response.headers['ratelimit-limit']).toBe('10');
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it.each([
    ['SOCIAL_ENGINEERING', 'Posible sitio engañoso (suplantación o phishing)'],
    ['MALWARE', 'Posible sitio que instala programas dañinos'],
    ['UNWANTED_SOFTWARE', 'Posible sitio que instala programas no deseados'],
    ['POTENTIALLY_HARMFUL_APPLICATION', 'Posible aplicación dañina'],
  ] as const)('amenaza %s: 200 threat_detected con su texto', async (type, label) => {
    const { app } = makeApp([type]);
    const response = await check(app, 'http://sitio-peligroso.example/');
    expect(response.statusCode).toBe(200);
    conforms('LinkCheckResult', response.json());
    expect(response.json()).toMatchObject({ result: 'threat_detected', threats: [{ type, label }] });
  });

  it.each<[string, Error, number]>([
    ['Google no disponible / cuota / llave rechazada', new ProviderError('unavailable', { retryAfter: 30 }), 503],
    ['tiempo agotado', new ProviderError('timeout'), 504],
    ['respuesta inválida de Google', new ProviderError('invalid-response'), 502],
    ['error inesperado', new Error('algo raro'), 503],
  ])('AC-4.7, %s: %i con result=error, nunca "sin amenazas"', async (_name, error, status) => {
    const { app } = makeApp(error);
    const response = await check(app, 'https://ejemplo.mx/');
    expect(response.statusCode).toBe(status);
    expect(response.headers['content-type']).toContain('application/problem+json');
    const body = response.json();
    conforms('LinkCheckProblem', body);
    expect(body).toMatchObject({ result: 'error', code: 'link-check-unavailable', disclaimer: DISCLAIMERS.error });
    expect(JSON.stringify(body)).not.toContain('no_known_threats');
    if (status === 503) expect(response.headers['retry-after']).toBeDefined();
  });

  it('sin llave configurada (proveedor real): 503 error', async () => {
    const { createSafeBrowsingV4 } = await import('./links/provider.ts');
    const app = buildApp({
      config: readConfig({}),
      provider: createSafeBrowsingV4({ apiKey: null, endpoint: 'https://x.test', clientId: 'c', clientVersion: '0', timeoutMs: 100 }),
      logStream,
    });
    const response = await check(app, 'https://ejemplo.mx/');
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ result: 'error' });
  });
});

// ---------- Entradas inválidas (§3 y §11) ----------

describe('/v1/links/check: entradas', () => {
  it.each([
    'ejemplo.mx',
    'javascript:alert(1)',
    'data:text/html,hola',
    'file:///etc/passwd',
    'ftp://x.mx',
    'https://user:pw@ejemplo.mx/',
    'https://confiable.com@malo.com/',
    'http://localhost/',
    'http://127.0.0.1/',
    'http://192.168.1.1/',
    'http://[::1]/',
    `https://ejemplo.mx/${'a'.repeat(2049)}`,
    'https://ejemplo.mx/con espacio',
    'https://ejemplo.mx/\nsalto',
  ])('422 link-invalid sin llamar a Google y sin repetir el enlace: %s', async (url) => {
    const { app, calls } = makeApp();
    const response = await check(app, url);
    expect(response.statusCode).toBe(422);
    conforms('Problem', response.json());
    expect(response.json()).toMatchObject({ code: 'link-invalid', errors: [{ pointer: '/url' }] });
    expect(response.body).not.toContain(url.slice(0, 30));
    expect(calls()).toBe(0);
  });

  it('400: campos extra, arreglo de enlaces, tipo distinto o JSON roto', async () => {
    const { app, calls } = makeApp();
    const cases = [
      { payload: { url: 'https://ejemplo.mx/', extra: 1 } },
      { payload: { url: ['https://a.mx/', 'https://b.mx/'] } },
      { payload: { url: 123 } },
      { payload: {} },
      { payload: '{no es json', headers: { 'content-type': 'application/json' } },
    ];
    for (const { payload, headers } of cases) {
      const response = await app.inject({ method: 'POST', url: '/v1/links/check', payload, ...(headers === undefined ? {} : { headers }) });
      expect({ payload, status: response.statusCode }).toEqual({ payload, status: 400 });
      conforms('Problem', response.json());
      expect(response.json()).toMatchObject({ code: 'validation-error' });
    }
    expect(calls()).toBe(0);
  });

  it('413 si el cuerpo pasa de 4 KiB; 415 si no es JSON', async () => {
    const { app } = makeApp();
    const big = await app.inject({ method: 'POST', url: '/v1/links/check', payload: { url: `https://ejemplo.mx/${'a'.repeat(5000)}` } });
    expect(big.statusCode).toBe(413);
    expect(big.json()).toMatchObject({ code: 'payload-too-large' });
    const text = await app.inject({ method: 'POST', url: '/v1/links/check', payload: 'url=https://ejemplo.mx', headers: { 'content-type': 'text/plain' } });
    expect(text.statusCode).toBe(415);
    expect(text.json()).toMatchObject({ code: 'unsupported-media-type' });
  });

  it('404 como problem+json', async () => {
    const { app } = makeApp();
    const response = await app.inject({ method: 'GET', url: '/v1/no-existe' });
    expect(response.statusCode).toBe(404);
    conforms('Problem', response.json());
  });
});

// ---------- Límite de tasa (AC-4.8) ----------

describe('límite de tasa', () => {
  it('10 por minuto por IP: la 11.ª es 429 con Retry-After; las inválidas también cuentan', async () => {
    const { app, calls } = makeApp();
    for (let i = 0; i < 5; i += 1) expect((await check(app, 'ejemplo.mx')).statusCode).toBe(422);
    for (let i = 0; i < 5; i += 1) expect((await check(app, 'https://ejemplo.mx/')).statusCode).toBe(200);
    const limited = await check(app, 'https://ejemplo.mx/');
    expect(limited.statusCode).toBe(429);
    conforms('Problem', limited.json());
    expect(limited.json()).toMatchObject({ code: 'rate-limited' });
    expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    expect(limited.headers['ratelimit-remaining']).toBe('0');
    expect(calls()).toBe(5);

    // Otra IP no se ve afectada.
    const other = await app.inject({ method: 'POST', url: '/v1/links/check', payload: { url: 'https://ejemplo.mx/' }, remoteAddress: '198.51.100.9' });
    expect(other.statusCode).toBe(200);
  });

  it('detrás del proxy local (TRUST_PROXY=loopback): cada IP de X-Forwarded-For tiene su propio límite', async () => {
    const { app } = makeApp([], { TRUST_PROXY: 'loopback' });
    const viaProxy = (ip: string) =>
      app.inject({
        method: 'POST',
        url: '/v1/links/check',
        payload: { url: 'https://ejemplo.mx/' },
        headers: { 'x-forwarded-for': ip },
        remoteAddress: '127.0.0.1',
      });
    for (let i = 0; i < 10; i += 1) expect((await viaProxy('203.0.113.1')).statusCode).toBe(200);
    expect((await viaProxy('203.0.113.1')).statusCode).toBe(429);
    // Otra persona detrás del mismo proxy no comparte el límite.
    expect((await viaProxy('203.0.113.2')).statusCode).toBe(200);
  });

  it('con loopback, una petición de FUERA no puede falsear su IP con X-Forwarded-For', async () => {
    const { app } = makeApp([], { TRUST_PROXY: 'loopback' });
    const spoof = (ip: string) =>
      app.inject({
        method: 'POST',
        url: '/v1/links/check',
        payload: { url: 'https://ejemplo.mx/' },
        headers: { 'x-forwarded-for': ip },
        remoteAddress: '198.51.100.50',
      });
    // Cambiar la cabecera en cada intento no sirve: cuenta la IP real.
    for (let i = 0; i < 10; i += 1) expect((await spoof(`203.0.113.${i + 10}`)).statusCode).toBe(200);
    expect((await spoof('203.0.113.99')).statusCode).toBe(429);
  });

  it('revisión Fase 4 (S4-1): con TRUST_PROXY=true, inventar X-Forwarded-For no salta el límite', async () => {
    const { app } = makeApp([], { TRUST_PROXY: 'true' });
    // El proxy agrega la IP real AL FINAL; lo de la izquierda lo escribió el cliente.
    const spoof = (fake: string) =>
      app.inject({
        method: 'POST',
        url: '/v1/links/check',
        payload: { url: 'https://ejemplo.mx/' },
        headers: { 'x-forwarded-for': `${fake}, 198.51.100.60` },
        remoteAddress: '10.0.0.2',
      });
    for (let i = 0; i < 10; i += 1) expect((await spoof(`203.0.113.${i + 10}`)).statusCode).toBe(200);
    expect((await spoof('203.0.113.99')).statusCode).toBe(429);
  });

  it('TRUST_PROXY solo acepta true (un salto) o loopback; cualquier otra cosa es false', () => {
    expect(readConfig({}).trustProxy).toBe(false);
    expect(readConfig({ TRUST_PROXY: 'loopback' }).trustProxy).toBe('loopback');
    expect(readConfig({ TRUST_PROXY: 'true' }).trustProxy).toBe(1);
    expect(readConfig({ TRUST_PROXY: 'si' }).trustProxy).toBe(false);
  });

  it('presupuesto diario agotado: 503 error, sin llamar a Google', async () => {
    const { app, calls } = makeApp([], { LINKS_CHECK_DAILY_BUDGET: '1' });
    expect((await check(app, 'https://ejemplo.mx/')).statusCode).toBe(200);
    const exhausted = await check(app, 'https://ejemplo.mx/otra');
    expect(exhausted.statusCode).toBe(503);
    expect(exhausted.json()).toMatchObject({ result: 'error' });
    expect(calls()).toBe(1);
  });
});

// ---------- Privacidad de los registros (AC-4.8, links-check §8) ----------

describe('registros', () => {
  it('no contienen el enlace, la IP ni la llave; sí request_id, estado y resultado', async () => {
    const secret = 'https://sitio-secreto-de-prueba.mx/ruta?token=abc123';
    const { app: okApp } = makeApp([]);
    await check(okApp, secret);
    const { app: threatApp } = makeApp(['MALWARE']);
    await check(threatApp, secret);
    const { app: errorApp } = makeApp(new ProviderError('unavailable'));
    await check(errorApp, secret);
    await check(errorApp, 'javascript:alert("secreto")');
    await errorApp.inject({ method: 'POST', url: '/v1/links/check', payload: '{roto', headers: { 'content-type': 'application/json' }, remoteAddress: '203.0.113.77' });

    const all = logs.join('\n');
    expect(logs.length).toBeGreaterThan(0);
    for (const forbidden of ['sitio-secreto', 'token=abc123', 'secreto', '203.0.113.77', KEY, 'remoteAddress', 'hostname']) {
      expect({ forbidden, found: all.includes(forbidden) }).toEqual({ forbidden, found: false });
    }
    expect(all).toContain('"result":"no_known_threats"');
    expect(all).toContain('"result":"threat_detected"');
    expect(all).toContain('"result":"error"');
    expect(all).toContain('"result":"invalid"');
  });
});

// ---------- CORS (links-check §10) ----------

describe('CORS', () => {
  it('lista blanca exacta, sin credenciales; otros orígenes no reciben permiso', async () => {
    const { app } = makeApp([], { CORS_ALLOWED_ORIGINS: 'https://app.ejemplo.mx' });
    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/v1/links/check',
      headers: { origin: 'https://app.ejemplo.mx', 'access-control-request-method': 'POST' },
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('https://app.ejemplo.mx');
    expect(preflight.headers['access-control-allow-methods']).toBe('POST, OPTIONS');
    expect(preflight.headers['access-control-allow-credentials']).toBeUndefined();

    const foreign = await check(app, 'https://ejemplo.mx/', { origin: 'https://malicioso.example' });
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  });
});

// ---------- Textos compartidos con la app (Fase 4, paso 3) ----------

describe('la app muestra los mismos textos que la API', () => {
  it('avisos y etiquetas de amenaza idénticos (AC-4.5)', () => {
    expect(LINK_DISCLAIMERS).toEqual(DISCLAIMERS);
    expect(THREAT_TYPE_LABELS).toEqual(THREAT_LABELS);
  });
});
