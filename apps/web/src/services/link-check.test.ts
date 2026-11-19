/**
 * Cliente del verificador (RF-24). AC-4.5: 3 estados. AC-4.7: un error nunca es "seguro".
 */
import { describe, expect, it } from 'vitest';
import { checkLink, interpretResponse, LINK_CHECK_PATH, LINK_DISCLAIMERS, THREAT_TYPE_LABELS } from './link-check';

const ok = (overrides: Record<string, unknown> = {}) => ({
  result: 'no_known_threats',
  label: 'Sin amenazas conocidas',
  threats: [],
  normalized_url: 'https://ejemplo.mx/',
  disclaimer: LINK_DISCLAIMERS.noThreats,
  provider: 'Google Safe Browsing',
  checked_at: '2026-11-18T12:00:00.000Z',
  request_id: '00000000-0000-4000-8000-000000000000',
  ...overrides,
});
const threat = (types: string[]) =>
  ok({ result: 'threat_detected', threats: types.map((type) => ({ type, label: 'x' })), disclaimer: LINK_DISCLAIMERS.threat });

describe('interpretResponse', () => {
  it('sin amenazas solo con 200, forma completa y lista vacía', () => {
    expect(interpretResponse(200, ok())).toEqual({
      kind: 'no_known_threats',
      normalizedUrl: 'https://ejemplo.mx/',
      provider: 'Google Safe Browsing',
    });
  });

  it('amenaza detectada con sus tipos, sin repetir', () => {
    expect(interpretResponse(200, threat(['MALWARE', 'MALWARE', 'SOCIAL_ENGINEERING']))).toMatchObject({
      kind: 'threat_detected',
      threats: ['MALWARE', 'SOCIAL_ENGINEERING'],
    });
  });

  it('AC-4.7: cualquier respuesta rara es error, nunca "sin amenazas"', () => {
    const weird: Array<[number, unknown]> = [
      [200, null],
      [200, 'texto'],
      [200, ok({ result: 'safe' })],
      [200, ok({ threats: [{ type: 'MALWARE', label: 'x' }] })], // "sin amenazas" con amenazas
      [200, ok({ result: 'threat_detected' })], // amenaza sin tipos
      [200, threat(['DESCONOCIDO'])],
      [200, ok({ threats: undefined })],
      [200, ok({ normalized_url: undefined })],
      [200, ok({ provider: 42 })],
      [204, null],
      [301, ok()],
      [400, { code: 'validation-error' }],
      [422, { code: 'otro' }],
      [500, ok()],
      [502, { result: 'error' }],
      [503, { result: 'error', retry_after_seconds: 30 }],
      [504, { result: 'error' }],
    ];
    for (const [status, body] of weird) {
      const outcome = interpretResponse(status, body);
      expect({ status, kind: outcome.kind }).toEqual({ status, kind: 'error' });
    }
  });

  it('422 muestra el detalle del servidor (esquema no permitido, AC-4.5)', () => {
    expect(
      interpretResponse(422, { code: 'link-invalid', detail: 'Solo se pueden verificar enlaces que empiecen con http:// o https://.' }),
    ).toEqual({ kind: 'invalid', detail: 'Solo se pueden verificar enlaces que empiecen con http:// o https://.' });
  });

  it('429 usa los segundos del cuerpo, luego la cabecera, luego 60', () => {
    expect(interpretResponse(429, { retry_after_seconds: 42 })).toEqual({ kind: 'rate_limited', retryAfterSeconds: 42 });
    expect(interpretResponse(429, null, '17')).toEqual({ kind: 'rate_limited', retryAfterSeconds: 17 });
    expect(interpretResponse(429, { retry_after_seconds: -1 }, 'mañana')).toEqual({ kind: 'rate_limited', retryAfterSeconds: 60 });
  });

  it('el aviso de no garantía y el de error dicen lo esencial (la igualdad con la API la prueba apps/api)', () => {
    expect(LINK_DISCLAIMERS.noThreats).toMatch(/no garantiza/);
    expect(LINK_DISCLAIMERS.error).toMatch(/NO significa que sea seguro/);
    expect(Object.keys(THREAT_TYPE_LABELS)).toHaveLength(4);
  });
});

describe('checkLink', () => {
  type Call = { url: string; init: RequestInit };
  const fakeFetch = (respond: () => Promise<Response>) => {
    const calls: Call[] = [];
    const fetcher = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return respond();
    }) as unknown as typeof fetch;
    return { fetcher, calls };
  };
  const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } }));

  it('envía un POST al mismo origen, sin cookies, sin Referer y sin caché', async () => {
    const { fetcher, calls } = fakeFetch(() => json(200, ok()));
    const outcome = await checkLink('  https://ejemplo.mx/  ', { fetch: fetcher, isOnline: () => true });
    expect(outcome.kind).toBe('no_known_threats');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(LINK_CHECK_PATH);
    expect(calls[0]!.url.startsWith('/')).toBe(true);
    expect(calls[0]!.init).toMatchObject({
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    });
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ url: 'https://ejemplo.mx/' });
  });

  it('vacío: no envía nada', async () => {
    const { fetcher, calls } = fakeFetch(() => json(200, ok()));
    expect(await checkLink('   ', { fetch: fetcher, isOnline: () => true })).toMatchObject({ kind: 'invalid' });
    expect(calls).toHaveLength(0);
  });

  it('sin internet: no envía nada', async () => {
    const { fetcher, calls } = fakeFetch(() => json(200, ok()));
    expect(await checkLink('https://ejemplo.mx/', { fetch: fetcher, isOnline: () => false })).toEqual({ kind: 'offline' });
    expect(calls).toHaveLength(0);
  });

  it('red caída, JSON roto o tiempo agotado: error', async () => {
    const down = fakeFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    expect(await checkLink('https://ejemplo.mx/', { fetch: down.fetcher, isOnline: () => true })).toEqual({ kind: 'error' });

    const broken = fakeFetch(() => Promise.resolve(new Response('<html>', { status: 200 })));
    expect(await checkLink('https://ejemplo.mx/', { fetch: broken.fetcher, isOnline: () => true })).toEqual({ kind: 'error' });

    const slow = (async (_url: string, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('abortada', 'AbortError')));
      })) as unknown as typeof fetch;
    expect(await checkLink('https://ejemplo.mx/', { fetch: slow, isOnline: () => true, timeoutMs: 20 })).toEqual({ kind: 'error' });
  });

  it('429 lee Retry-After de la cabecera', async () => {
    const { fetcher } = fakeFetch(() => json(429, { code: 'rate-limited' }, { 'Retry-After': '25' }));
    expect(await checkLink('https://ejemplo.mx/', { fetch: fetcher, isOnline: () => true })).toEqual({
      kind: 'rate_limited',
      retryAfterSeconds: 25,
    });
  });
});
