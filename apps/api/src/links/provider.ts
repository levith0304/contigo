/**
 * Proveedor de amenazas (`links-check.md` §4 y §6; D-12: Safe Browsing v4, uso no comercial).
 *
 * Regla de oro: el ÚNICO camino a "sin amenazas" es una respuesta de Google correcta,
 * interpretable y sin coincidencias. Todo lo demás lanza `ProviderError`, que la ruta convierte en
 * 502/503/504 con `result: error`. Nunca en "seguro".
 *
 * - Lookup API v4: `POST …/v4/threatMatches:find?key=…`. La URL saliente contiene la llave: no se
 *   registra nunca.
 * - Tiempo total de 4 s; un solo reintento ante red o 5xx, con espera aleatoria de 100 a 300 ms.
 * - Disyuntor: 5 fallos seguidos lo abren 30 s (responde 503 sin llamar).
 * - Máximo 20 consultas simultáneas; el exceso es 503.
 * La interfaz `ThreatProvider` permite cambiar a v5 o a Web Risk sin tocar la ruta (§12).
 */

export const THREAT_TYPES = ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'] as const;
export type ThreatType = (typeof THREAT_TYPES)[number];

export type ProviderFailure =
  /** Tiempo agotado → 504. */
  | 'timeout'
  /** Red caída, 5xx, 429/cuota, llave rechazada, sin llave, disyuntor abierto o saturado → 503. */
  | 'unavailable'
  /** Respuesta que no se puede interpretar, o 400 (petición nuestra mal formada) → 502. */
  | 'invalid-response';

export class ProviderError extends Error {
  readonly failure: ProviderFailure;
  /** Segundos sugeridos para `Retry-After` (solo con `unavailable`). */
  readonly retryAfter: number | undefined;
  /** Se puede reintentar una vez: solo error de red o 5xx de Google (§6). */
  readonly retriable: boolean;

  constructor(
    failure: ProviderFailure,
    options: { retryAfter?: number; cause?: unknown; detail?: string; retriable?: boolean } = {},
  ) {
    super(options.detail ?? failure, { cause: options.cause });
    this.name = 'ProviderError';
    this.failure = failure;
    this.retryAfter = options.retryAfter;
    this.retriable = options.retriable ?? false;
  }
}

export interface ThreatProvider {
  /** Tipos de amenaza encontrados (vacío = sin amenazas conocidas). Lanza `ProviderError`. */
  check(normalizedUrl: string): Promise<ThreatType[]>;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Interpreta la respuesta de v4. `{}` = sin coincidencias. Con `matches[]`, solo cuentan los tipos
 * conocidos. Si TODAS las coincidencias son de un tipo desconocido, es `invalid-response`: una
 * coincidencia nunca puede convertirse en "seguro", y el contrato del cliente solo admite tipos
 * conocidos (decisión tomada al implementar; `links-check.md` §4.3 lo dejaba abierto).
 */
export function parseV4Response(body: unknown): ThreatType[] {
  if (!isObject(body)) throw new ProviderError('invalid-response', { detail: 'cuerpo no es objeto' });
  if (body.matches === undefined) {
    if (Object.keys(body).length > 0) throw new ProviderError('invalid-response', { detail: 'forma inesperada' });
    return [];
  }
  if (!Array.isArray(body.matches)) throw new ProviderError('invalid-response', { detail: 'matches no es arreglo' });
  if (body.matches.length === 0) return [];
  const found = new Set<ThreatType>();
  for (const match of body.matches) {
    if (!isObject(match) || typeof match.threatType !== 'string') {
      throw new ProviderError('invalid-response', { detail: 'coincidencia sin threatType' });
    }
    if ((THREAT_TYPES as readonly string[]).includes(match.threatType)) found.add(match.threatType as ThreatType);
  }
  if (found.size === 0) throw new ProviderError('invalid-response', { detail: 'solo tipos desconocidos' });
  return THREAT_TYPES.filter((type) => found.has(type));
}

export interface SafeBrowsingOptions {
  apiKey: string | null;
  /** `https://safebrowsing.googleapis.com/v4/threatMatches:find`, o el simulador. */
  endpoint: string;
  clientId: string;
  clientVersion: string;
  timeoutMs: number;
  maxConcurrent?: number;
  fetch?: typeof fetch;
  random?: () => number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const BREAKER_THRESHOLD = 5;
const BREAKER_OPEN_MS = 30_000;

export function createSafeBrowsingV4(options: SafeBrowsingOptions): ThreatProvider {
  const doFetch = options.fetch ?? fetch;
  const random = options.random ?? Math.random;
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const maxConcurrent = options.maxConcurrent ?? 20;
  let inFlight = 0;
  let consecutiveFailures = 0;
  let openUntil = 0;

  async function attempt(normalizedUrl: string, deadline: number): Promise<ThreatType[]> {
    const remaining = deadline - now();
    if (remaining <= 0) throw new ProviderError('timeout');
    let response: Response;
    try {
      response = await doFetch(`${options.endpoint}?key=${encodeURIComponent(options.apiKey ?? '')}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client: { clientId: options.clientId, clientVersion: options.clientVersion },
          threatInfo: {
            threatTypes: [...THREAT_TYPES],
            // [NO VERIFICADO] valor de plataforma: se confirma en la prueba real con la llave (AC-4.9).
            platformTypes: ['ANY_PLATFORM'],
            threatEntryTypes: ['URL'],
            threatEntries: [{ url: normalizedUrl }],
          },
        }),
        signal: AbortSignal.timeout(remaining),
        // 'manual', no 'error': el fetch de Cloudflare rechaza 'error'. Una redirección se trata abajo como error.
        redirect: 'manual',
      });
    } catch (error) {
      const name = isObject(error) && typeof error.name === 'string' ? error.name : '';
      if (name === 'TimeoutError') throw new ProviderError('timeout', { cause: error, detail: 'tiempo agotado' });
      throw new ProviderError('unavailable', { cause: error, detail: 'red', retryAfter: 30, retriable: true });
    }
    if (response.status === 200) {
      let body: unknown;
      try {
        body = await response.json();
      } catch (error) {
        throw new ProviderError('invalid-response', { cause: error, detail: 'json inválido' });
      }
      return parseV4Response(body);
    }
    // Google no redirige esta API: una redirección (o una respuesta opaca, 0) es una respuesta inválida.
    if (response.status === 0 || (response.status >= 300 && response.status < 400)) {
      throw new ProviderError('invalid-response', { detail: `google ${response.status}` });
    }
    if (response.status === 400) throw new ProviderError('invalid-response', { detail: 'google 400' });
    if (response.status === 429) throw new ProviderError('unavailable', { retryAfter: 60, detail: 'google 429' });
    // 401/403: llave inválida o API sin habilitar. No se reintenta.
    if (response.status < 500) throw new ProviderError('unavailable', { retryAfter: 300, detail: `google ${response.status}` });
    throw new ProviderError('unavailable', { retryAfter: 30, detail: `google ${response.status}`, retriable: true });
  }

  return {
    async check(normalizedUrl) {
      if (options.apiKey === null || options.apiKey === '') {
        throw new ProviderError('unavailable', { retryAfter: 300, detail: 'sin llave' });
      }
      if (now() < openUntil) throw new ProviderError('unavailable', { retryAfter: 30, detail: 'disyuntor abierto' });
      if (inFlight >= maxConcurrent) throw new ProviderError('unavailable', { retryAfter: 5, detail: 'saturado' });
      inFlight += 1;
      const deadline = now() + options.timeoutMs;
      try {
        let result: ThreatType[];
        try {
          result = await attempt(normalizedUrl, deadline);
        } catch (error) {
          if (!(error instanceof ProviderError) || !error.retriable) throw error;
          await sleep(100 + Math.floor(random() * 200));
          result = await attempt(normalizedUrl, deadline);
        }
        consecutiveFailures = 0;
        return result;
      } catch (error) {
        consecutiveFailures += 1;
        if (consecutiveFailures >= BREAKER_THRESHOLD) {
          openUntil = now() + BREAKER_OPEN_MS;
          consecutiveFailures = 0;
        }
        throw error instanceof ProviderError ? error : new ProviderError('unavailable', { cause: error });
      } finally {
        inFlight -= 1;
      }
    },
  };
}

/**
 * Simulador local de Google para desarrollo (D-12: la llave real la crea el responsable).
 * Marca como amenaza los enlaces que contienen ciertas palabras de prueba. NO consulta a Google:
 * el servidor avisa al arrancar que está en modo simulador.
 */
export function createSimulatedProvider(): ThreatProvider {
  const rules: ReadonlyArray<[RegExp, ThreatType]> = [
    [/phishing|engano/i, 'SOCIAL_ENGINEERING'],
    [/malware/i, 'MALWARE'],
    [/unwanted/i, 'UNWANTED_SOFTWARE'],
    [/harmful-app/i, 'POTENTIALLY_HARMFUL_APPLICATION'],
  ];
  return {
    async check(normalizedUrl) {
      if (/simular-error/i.test(normalizedUrl)) throw new ProviderError('unavailable', { retryAfter: 30, detail: 'simulado' });
      if (/simular-lento/i.test(normalizedUrl)) throw new ProviderError('timeout', { detail: 'simulado' });
      return rules.filter(([pattern]) => pattern.test(normalizedUrl)).map(([, type]) => type);
    },
  };
}
