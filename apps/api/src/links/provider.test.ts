/** `links-check.md` §4 y §6: proveedor v4 con Google simulado. Error nunca es "seguro". */
import { describe, expect, it } from 'vitest';
import { createSafeBrowsingV4, parseV4Response, ProviderError, type ProviderFailure } from './provider.ts';

const KEY = 'llave-de-prueba-AIzaFAKE123';

type FakeReply = { status: number; body?: unknown; raw?: string } | 'network' | 'timeout';

function fakeGoogle(replies: FakeReply[]) {
  const calls: Array<{ url: string; body: unknown; redirect: RequestInit['redirect'] }> = [];
  const fetchFake = (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body)), redirect: init?.redirect });
    const reply = replies.shift() ?? { status: 200, body: {} };
    if (reply === 'network') throw new TypeError('fetch failed');
    if (reply === 'timeout') throw Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    return new Response(reply.raw ?? JSON.stringify(reply.body ?? {}), { status: reply.status });
  }) as typeof fetch;
  return { calls, fetchFake };
}

function provider(replies: FakeReply[], extra: { apiKey?: string | null; now?: () => number } = {}) {
  const google = fakeGoogle(replies);
  const instance = createSafeBrowsingV4({
    apiKey: extra.apiKey === undefined ? KEY : extra.apiKey,
    endpoint: 'https://simulador.test/v4/threatMatches:find',
    clientId: 'contigo-backend',
    clientVersion: '0.1.0',
    timeoutMs: 4000,
    fetch: google.fetchFake,
    sleep: async () => undefined,
    ...(extra.now === undefined ? {} : { now: extra.now }),
  });
  return { instance, calls: google.calls };
}

async function failure(promise: Promise<unknown>): Promise<ProviderFailure> {
  const error = await promise.catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ProviderError);
  return (error as ProviderError).failure;
}

describe('interpretación de la respuesta v4', () => {
  it('{} = sin amenazas; matches = tipos conocidos, sin repetir y en orden fijo', () => {
    expect(parseV4Response({})).toEqual([]);
    expect(parseV4Response({ matches: [] })).toEqual([]);
    expect(
      parseV4Response({ matches: [{ threatType: 'SOCIAL_ENGINEERING' }, { threatType: 'MALWARE' }, { threatType: 'MALWARE' }] }),
    ).toEqual(['MALWARE', 'SOCIAL_ENGINEERING']);
  });

  it('forma inesperada o solo tipos desconocidos = respuesta inválida, nunca "seguro"', () => {
    for (const body of [null, [], 'texto', { inesperado: true }, { matches: 'x' }, { matches: [{}] }, { matches: [{ threatType: 'NUEVO_TIPO' }] }]) {
      expect(() => parseV4Response(body)).toThrow(ProviderError);
    }
    expect(parseV4Response({ matches: [{ threatType: 'NUEVO_TIPO' }, { threatType: 'MALWARE' }] })).toEqual(['MALWARE']);
  });
});

describe('llamada a Google', () => {
  it('Cloudflare: usa redirect "manual" (su fetch rechaza "error") y una redirección es error, nunca "seguro"', async () => {
    const { instance, calls } = provider([{ status: 302 }]);
    expect(await failure(instance.check('https://ejemplo.mx/'))).toBe('invalid-response');
    expect(calls[0]?.redirect).toBe('manual');
  });

  it('petición Lookup v4 con un solo enlace, los 4 tipos y la llave en el parámetro key', async () => {
    const { instance, calls } = provider([{ status: 200, body: {} }]);
    expect(await instance.check('https://ejemplo.mx/')).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`https://simulador.test/v4/threatMatches:find?key=${KEY}`);
    expect(calls[0]?.body).toMatchObject({
      client: { clientId: 'contigo-backend' },
      threatInfo: {
        threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'],
        threatEntryTypes: ['URL'],
        threatEntries: [{ url: 'https://ejemplo.mx/' }],
      },
    });
  });

  it.each<[string, FakeReply[], ProviderFailure, number]>([
    ['400 (petición nuestra mal formada)', [{ status: 400 }], 'invalid-response', 1],
    ['401 (llave inválida), sin reintento', [{ status: 401 }], 'unavailable', 1],
    ['403 (API sin habilitar), sin reintento', [{ status: 403 }], 'unavailable', 1],
    ['429 (cuota), sin reintento', [{ status: 429 }], 'unavailable', 1],
    ['500 dos veces (un reintento)', [{ status: 500 }, { status: 503 }], 'unavailable', 2],
    ['red caída dos veces (un reintento)', ['network', 'network'], 'unavailable', 2],
    ['tiempo agotado', ['timeout'], 'timeout', 1],
    ['JSON roto', [{ status: 200, raw: '{no es json' }], 'invalid-response', 1],
    ['objeto inesperado', [{ status: 200, body: { algo: 1 } }], 'invalid-response', 1],
  ])('%s → %s', async (_name, replies, expected, callCount) => {
    const { instance, calls } = provider(replies);
    expect(await failure(instance.check('https://ejemplo.mx/'))).toBe(expected);
    expect(calls).toHaveLength(callCount);
  });

  it('un 5xx seguido de éxito: el reintento resuelve', async () => {
    const { instance, calls } = provider([{ status: 500 }, { status: 200, body: { matches: [{ threatType: 'MALWARE' }] } }]);
    expect(await instance.check('https://ejemplo.mx/')).toEqual(['MALWARE']);
    expect(calls).toHaveLength(2);
  });

  it('sin llave: no llama a Google y responde no disponible', async () => {
    const { instance, calls } = provider([], { apiKey: null });
    expect(await failure(instance.check('https://ejemplo.mx/'))).toBe('unavailable');
    expect(calls).toHaveLength(0);
  });

  it('el error nunca contiene la llave', async () => {
    const { instance } = provider([{ status: 401 }]);
    const error = (await instance.check('https://ejemplo.mx/').catch((caught: unknown) => caught)) as Error;
    expect(`${error.message} ${String(error.stack)}`).not.toContain(KEY);
  });

  it('disyuntor: tras 5 fallos seguidos no llama durante 30 s', async () => {
    let clock = 1_000_000;
    const { instance, calls } = provider(Array.from({ length: 5 }, () => ({ status: 401 })), { now: () => clock });
    for (let i = 0; i < 5; i += 1) await failure(instance.check('https://ejemplo.mx/'));
    expect(calls).toHaveLength(5);
    expect(await failure(instance.check('https://ejemplo.mx/'))).toBe('unavailable');
    expect(calls).toHaveLength(5);
    clock += 30_001;
    expect(await instance.check('https://ejemplo.mx/')).toEqual([]);
    expect(calls).toHaveLength(6);
  });
});
