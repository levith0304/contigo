/**
 * `POST /v1/links/check` para Cloudflare Pages Functions (Fase 4, hospedaje de pruebas aprobado por el
 * responsable el 2026-11-18, opción A). Mismo contrato que la API local (`openapi.yaml`,
 * `links-check.md`) y mismo núcleo (`links/core.ts`), con `Request`/`Response` estándar.
 *
 * - La app está en el MISMO origen: sin CORS. La CSP de la app no cambia (`connect-src 'self'`).
 * - IP del límite de tasa: `CF-Connecting-IP`, que pone Cloudflare (el cliente no puede falsearla).
 *   Se guarda solo como huella `HMAC(sal diaria, IP)` en memoria.
 * - Límite y presupuesto viven en la memoria de cada copia de la función: en Cloudflare corren varias,
 *   así que son APROXIMADOS. El tope firme es la cuota diaria en Google Cloud (revisión S4-7).
 * - Sin registros: este archivo no escribe nada en la consola. Nunca el enlace, la IP ni la llave.
 * - La llave llega como secreto cifrado de Cloudflare (`SAFE_BROWSING_API_KEY`), nunca en el código.
 * - Simulador de Google solo si `SAFE_BROWSING_SIMULATOR=true` Y la petición llega a localhost:
 *   en el sitio publicado no se puede activar por error.
 */
import { checkLinkCore, type DailyBudget } from '../links/core.ts';
import { createSafeBrowsingV4, createSimulatedProvider, type ThreatProvider } from '../links/provider.ts';
import { createDailyBudget, createRateLimiter, type RateDecision } from '../links/rate-limit.ts';

export interface EdgeEnv {
  SAFE_BROWSING_API_KEY?: string;
  SAFE_BROWSING_SIMULATOR?: string;
  LINKS_CHECK_DAILY_BUDGET?: string;
}

const PROBLEM_BASE = 'https://contigo.example/problems/';
const GOOGLE_V4_ENDPOINT = 'https://safebrowsing.googleapis.com/v4/threatMatches:find';
const MAX_BODY_BYTES = 4096;
const VERSION = '0.1.0';
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function baseHeaders(requestId: string): Headers {
  return new Headers({
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Cross-Origin-Resource-Policy': 'same-site',
    'X-Request-Id': requestId,
  });
}

function problem(
  headers: Headers,
  requestId: string,
  status: number,
  code: string,
  title: string,
  detail: string,
  extra: Record<string, unknown> = {},
): Response {
  headers.set('Content-Type', 'application/problem+json');
  const body = {
    type: `${PROBLEM_BASE}${code}`,
    title,
    status,
    detail,
    code,
    instance: `urn:request:${requestId}`,
    request_id: requestId,
    ...extra,
  };
  return new Response(JSON.stringify(body), { status, headers });
}

function rateHeaders(headers: Headers, decision: RateDecision): void {
  headers.set('RateLimit-Limit', String(decision.limit));
  headers.set('RateLimit-Remaining', String(decision.remaining));
  headers.set('RateLimit-Reset', String(decision.resetSeconds));
}

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return value !== undefined && Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

export interface EdgeOptions {
  now?: () => number;
  /** Pruebas: otro proveedor en lugar de Google. */
  provider?: ThreatProvider;
}

/** Un manejador por copia de la función: el límite, el presupuesto y el disyuntor viven aquí. */
export function createLinkCheckHandler(options: EdgeOptions = {}) {
  const now = options.now ?? Date.now;
  const limiter = createRateLimiter(
    [
      { limit: 10, ms: 60_000 },
      { limit: 60, ms: 3_600_000 },
    ],
    now,
  );
  let budget: DailyBudget | null = null;
  let google: { key: string | null; provider: ThreatProvider } | null = null;
  let simulator: ThreatProvider | null = null;

  function providerFor(env: EdgeEnv, request: Request): ThreatProvider {
    if (options.provider !== undefined) return options.provider;
    if (env.SAFE_BROWSING_SIMULATOR === 'true' && LOCAL_HOSTS.has(new URL(request.url).hostname)) {
      simulator ??= createSimulatedProvider();
      return simulator;
    }
    const key = env.SAFE_BROWSING_API_KEY?.trim() || null;
    if (google === null || google.key !== key) {
      // Sin llave: el proveedor responde "no configurado" y la respuesta es 503, nunca "seguro".
      google = {
        key,
        provider: createSafeBrowsingV4({
          apiKey: key,
          endpoint: GOOGLE_V4_ENDPOINT,
          clientId: 'contigo-backend',
          clientVersion: VERSION,
          timeoutMs: 4000,
          now,
        }),
      };
    }
    return google.provider;
  }

  return async function handle(request: Request, env: EdgeEnv): Promise<Response> {
    const requestId = crypto.randomUUID();
    const headers = baseHeaders(requestId);

    // Igual que la API local: otra forma de pedir esta ruta no existe (404 `not-found` del contrato).
    if (request.method !== 'POST') {
      return problem(headers, requestId, 404, 'not-found', 'No encontrado', 'Esta dirección no existe.');
    }

    // Antes de leer el cuerpo: las peticiones inválidas también cuentan (links-check §7).
    const decision = limiter.hit(request.headers.get('CF-Connecting-IP') ?? 'sin-ip');
    rateHeaders(headers, decision);
    if (!decision.allowed) {
      headers.set('Retry-After', String(decision.resetSeconds));
      return problem(headers, requestId, 429, 'rate-limited', 'Demasiadas peticiones', 'Espera un momento antes de verificar otro enlace.', {
        retry_after_seconds: decision.resetSeconds,
      });
    }

    const type = (request.headers.get('Content-Type') ?? '').split(';')[0]?.trim().toLowerCase();
    if (type !== 'application/json') {
      return problem(headers, requestId, 415, 'unsupported-media-type', 'Tipo de contenido no admitido', 'Envía los datos como JSON.');
    }
    const declared = Number(request.headers.get('Content-Length') ?? '0');
    if (declared > MAX_BODY_BYTES) {
      return problem(headers, requestId, 413, 'payload-too-large', 'Petición demasiado grande', 'El contenido enviado es demasiado grande.');
    }
    const raw = new Uint8Array(await request.arrayBuffer());
    if (raw.byteLength > MAX_BODY_BYTES) {
      return problem(headers, requestId, 413, 'payload-too-large', 'Petición demasiado grande', 'El contenido enviado es demasiado grande.');
    }

    // Misma forma que el esquema de Fastify: objeto con SOLO `url`, de tipo texto.
    let url: string | null = null;
    try {
      const body: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
      if (typeof body === 'object' && body !== null && !Array.isArray(body)) {
        const keys = Object.keys(body);
        const value = (body as Record<string, unknown>).url;
        if (keys.length === 1 && keys[0] === 'url' && typeof value === 'string') url = value;
      }
    } catch {
      url = null;
    }
    if (url === null) {
      return problem(headers, requestId, 400, 'validation-error', 'Petición no válida', 'La petición no tiene el formato esperado.');
    }

    budget ??= createDailyBudget(positiveInt(env.LINKS_CHECK_DAILY_BUDGET, 5000), now);
    const outcome = await checkLinkCore(url, { provider: providerFor(env, request), budget, now });
    if (outcome.kind === 'result') {
      headers.set('Content-Type', 'application/json');
      return new Response(JSON.stringify({ ...outcome.body, request_id: requestId }), { status: 200, headers });
    }
    if (outcome.retryAfter !== undefined) headers.set('Retry-After', String(outcome.retryAfter));
    return problem(headers, requestId, outcome.status, outcome.code, outcome.title, outcome.detail, outcome.extra);
  };
}
