/**
 * API de Contigo, Fase 4 (D-17: local, sin base de datos). Contrato: `docs/architecture/contracts/
 * openapi.yaml` (`/health`, `/v1/links/check`) y `links-check.md`.
 *
 * Privacidad (links-check §8):
 * - Sin registro automático de peticiones de Fastify: nunca se registra el enlace, la IP ni la
 *   llave. Por petición se registra solo `request_id`, ruta, estado, duración y resultado.
 * - Las respuestas de error no repiten el enlace.
 * Seguridad: cabeceras restrictivas, CORS con lista blanca y sin credenciales, cuerpo ≤ 4 KiB.
 */
import { randomUUID, timingSafeEqual } from 'node:crypto';
import type { Writable } from 'node:stream';
import Fastify, {
  LogController,
  type FastifyError,
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import type { Pool } from 'pg';
import { registerAccountRoutes } from './account/routes.ts';
import { registerPublicContentRoutes } from './admin/public-content.ts';
import { registerAdminRoutes, type AdminDeps } from './admin/routes.ts';
import { registerAuthRoutes } from './auth/routes.ts';
import type { ApiConfig } from './config.ts';
import { problem } from './http.ts';
import { registerPushRoutes, type PushDeps } from './push/routes.ts';
import { checkLinkCore } from './links/core.ts';
import type { ThreatProvider } from './links/provider.ts';
import { createDailyBudget, createRateLimiter, type RateDecision } from './links/rate-limit.ts';

// Textos y nombre del proveedor: en `links/core.ts`, compartidos con la función de Cloudflare.
export { DISCLAIMERS, THREAT_LABELS } from './links/core.ts';

const MAX_BODY_BYTES = 4096;

export interface AppDeps {
  config: ApiConfig;
  provider: ThreatProvider;
  /** Base de datos, si hay. `/health` responde 503 si no contesta (OpenAPI). */
  database?: { ping(): Promise<boolean> } | null;
  /** Cuentas (Fase 6): pool de PostgreSQL y llave de tokens. Sin ellos, `/v1/auth/*` responde 503. */
  auth?: { pool: Pool; key: Buffer } | null;
  /** Panel de administración (Fase 7). Sin él, `/admin*` responde 503. */
  admin?: AdminDeps | null;
  /** Avisos push (RF-17). Sin ellos, `/v1/push/*` responde 503. */
  push?: PushDeps | null;
  /** Base de la que se sirve el contenido publicado. Sin ella, `/v1/content/*` responde 404. */
  contentPool?: Pool | null;
  /** Destino de los registros (pruebas). Por defecto, la salida estándar. */
  logStream?: Writable;
  now?: () => number;
}

declare module 'fastify' {
  interface FastifyRequest {
    /** Resultado para el registro: nunca el enlace. */
    linkResult?: 'no_known_threats' | 'threat_detected' | 'error' | 'invalid' | 'rate_limited';
    /**
     * IP de la persona para los límites de tasa. Detrás del reenvío de Cloudflare (con PROXY_SECRET
     * válido) es la que manda el reenvío en `X-Contigo-Client-Ip`; si no, `request.ip`. Nunca se registra.
     */
    clientIp: string;
  }
}

/** Forma razonable de una IP (v4 o v6), para no aceptar texto arbitrario como clave. */
const IP_SHAPE = /^[0-9a-fA-F:.]{2,45}$/;

function rateHeaders(reply: FastifyReply, decision: RateDecision): void {
  reply.header('RateLimit-Limit', String(decision.limit));
  reply.header('RateLimit-Remaining', String(decision.remaining));
  reply.header('RateLimit-Reset', String(decision.resetSeconds));
}

export function buildApp(deps: AppDeps): FastifyInstance {
  const { config, provider } = deps;
  const now = deps.now ?? Date.now;
  const linkLimiter = createRateLimiter(
    [
      { limit: 10, ms: 60_000 },
      { limit: 60, ms: 3_600_000 },
    ],
    now,
  );
  const healthLimiter = createRateLimiter([{ limit: 60, ms: 60_000 }], now);
  const budget = createDailyBudget(config.dailyBudget, now);

  const app = Fastify({
    logger: {
      level: 'info',
      ...(deps.logStream === undefined ? {} : { stream: deps.logStream }),
      // Sin serializar petición ni respuesta: ni URL completa ni IP.
      serializers: { req: () => ({}), res: () => ({}) },
      // Sin `pid` ni `hostname` del servidor: el registro lleva solo lo necesario.
      base: null,
    },
    // Sin los registros automáticos de Fastify (forma de Fastify 5.x; la opción suelta está obsoleta).
    logController: new LogController({ disableRequestLogging: true }),
    bodyLimit: MAX_BODY_BYTES,
    // N: solo los N proxies propios más cercanos (salto 0 = el que abrió la conexión). Nunca la cadena
    // entera (S4-1): lo que el cliente escriba a la izquierda no cuenta.
    trustProxy:
      typeof config.trustProxy === 'number'
        ? ((hops: number) => (_address: string, hop: number) => hop < hops)(config.trustProxy)
        : config.trustProxy,
    // Id propio: no se acepta el de la petición.
    requestIdHeader: false,
    genReqId: () => randomUUID(),
    ajv: { customOptions: { removeAdditional: false, coerceTypes: false, useDefaults: false } },
  });

  // Solo JSON (links-check §2). Fastify trae un lector de texto plano que se quita: así un
  // `text/plain` es 415, no 400.
  app.removeContentTypeParser('text/plain');

  // ---------- Cabeceras de seguridad y CORS ----------
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'no-referrer');
    reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
    reply.header('Cross-Origin-Resource-Policy', 'same-site');
    reply.header('X-Request-Id', request.id);
    const origin = request.headers.origin;
    if (origin !== undefined && config.corsAllowedOrigins.includes(origin)) {
      reply.header('Access-Control-Allow-Origin', origin);
      reply.header('Vary', 'Origin');
    }
  });

  // ---------- Solo a través del reenvío propio (producción) ----------
  // Con PROXY_SECRET, quien llame directo a la API (saltándose Cloudflare) recibe 403. `/health` queda
  // abierto para el monitor y el host. Comparación en tiempo constante.
  const proxySecret = config.proxySecret === null ? null : Buffer.from(config.proxySecret);
  app.decorateRequest('clientIp', '');
  app.addHook('onRequest', async (request, reply) => {
    request.clientIp = request.ip;
    if (proxySecret === null) return undefined;
    const given = request.headers['x-contigo-proxy'];
    const value = Buffer.from(typeof given === 'string' ? given : '');
    const fromProxy = value.length === proxySecret.length && timingSafeEqual(value, proxySecret);
    if (fromProxy) {
      const forwarded = request.headers['x-contigo-client-ip'];
      if (typeof forwarded === 'string' && IP_SHAPE.test(forwarded)) request.clientIp = forwarded;
      return undefined;
    }
    if (request.url.split('?')[0] === '/health') return undefined;
    return problem(reply, request, 403, 'forbidden', 'Prohibido', 'Esta dirección no está disponible.');
  });

  // Un registro mínimo por petición (links-check §8.2).
  app.addHook('onResponse', async (request, reply) => {
    request.log.info(
      {
        request_id: request.id,
        method: request.method,
        route: request.routeOptions.url ?? 'desconocida',
        status: reply.statusCode,
        ms: Math.round(reply.elapsedTime),
        ...(request.linkResult === undefined ? {} : { result: request.linkResult }),
      },
      'petición',
    );
  });

  // ---------- Errores: siempre problem+json, sin datos de la petición ----------
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error.code === 'FST_ERR_CTP_BODY_TOO_LARGE' || error.statusCode === 413) {
      return problem(reply, request, 413, 'payload-too-large', 'Petición demasiado grande', 'El contenido enviado es demasiado grande.');
    }
    if (error.code === 'FST_ERR_CTP_INVALID_MEDIA_TYPE' || error.statusCode === 415) {
      return problem(reply, request, 415, 'unsupported-media-type', 'Tipo de contenido no admitido', 'Envía los datos como JSON.');
    }
    if (error.validation !== undefined || error.statusCode === 400) {
      return problem(reply, request, 400, 'validation-error', 'Petición no válida', 'La petición no tiene el formato esperado.');
    }
    request.log.error({ request_id: request.id, code: error.code ?? 'sin-codigo' }, 'error interno');
    return problem(reply, request, 500, 'internal-error', 'Error interno', 'Algo falló de nuestro lado. Intenta de nuevo.');
  });

  app.setNotFoundHandler((request, reply) =>
    problem(reply, request, 404, 'not-found', 'No encontrado', 'Esta dirección no existe.'),
  );

  // ---------- Cuentas opcionales (Fase 6: RF-29, RF-30) ----------
  registerAuthRoutes(app, { config, auth: deps.auth ?? null, now });
  registerAccountRoutes(app, { auth: deps.auth ?? null, now });

  // ---------- Panel de administración y contenido publicado (Fase 7: RF-37) ----------
  registerAdminRoutes(app, deps.admin ?? null, now);
  registerPublicContentRoutes(app, deps.contentPool ?? null);

  // ---------- Avisos push neutros (RF-17, D-08) ----------
  registerPushRoutes(app, deps.push ?? null, now);

  // ---------- /health (RNF-7) ----------
  app.get('/health', async (request, reply) => {
    const decision = healthLimiter.hit(request.clientIp);
    if (!decision.allowed) {
      reply.header('Retry-After', String(decision.resetSeconds));
      return problem(reply, request, 429, 'rate-limited', 'Demasiadas peticiones', 'Espera un momento.', {
        retry_after_seconds: decision.resetSeconds,
      });
    }
    // Solo importa la base de datos; una caída de Google no lo degrada (OpenAPI). Sin base: `ok`.
    if (deps.database != null && !(await deps.database.ping())) {
      return problem(reply, request, 503, 'service-unavailable', 'Servicio no disponible', 'La base de datos no responde. La app sigue funcionando sin el servidor.');
    }
    return { status: 'ok', version: config.version, time: new Date(now()).toISOString() };
  });

  // ---------- /v1/links/check (RF-24) ----------
  app.options('/v1/links/check', async (request, reply) => {
    const origin = request.headers.origin;
    if (origin !== undefined && config.corsAllowedOrigins.includes(origin)) {
      reply.header('Access-Control-Allow-Methods', 'POST, OPTIONS');
      reply.header('Access-Control-Allow-Headers', 'Content-Type');
      reply.header('Access-Control-Max-Age', '600');
    }
    return reply.code(204).send();
  });

  app.post(
    '/v1/links/check',
    {
      // Antes de leer el cuerpo: también cuentan las peticiones inválidas (§7).
      onRequest: async (request, reply) => {
        const decision = linkLimiter.hit(request.clientIp);
        rateHeaders(reply, decision);
        if (!decision.allowed) {
          request.linkResult = 'rate_limited';
          reply.header('Retry-After', String(decision.resetSeconds));
          return problem(reply, request, 429, 'rate-limited', 'Demasiadas peticiones', 'Espera un momento antes de verificar otro enlace.', {
            retry_after_seconds: decision.resetSeconds,
          });
        }
        return undefined;
      },
      schema: {
        body: {
          type: 'object',
          required: ['url'],
          additionalProperties: false,
          // El largo se valida aparte para responder 422 (links-check §11), no 400.
          properties: { url: { type: 'string' } },
        },
      },
    },
    async (request, reply) => {
      const { url } = request.body as { url: string };
      const outcome = await checkLinkCore(url, { provider, budget, now });
      request.linkResult = outcome.linkResult;
      if (outcome.kind === 'result') {
        return reply.code(200).send({ ...outcome.body, request_id: request.id });
      }
      if (outcome.retryAfter !== undefined) reply.header('Retry-After', String(outcome.retryAfter));
      return problem(reply, request, outcome.status, outcome.code, outcome.title, outcome.detail, outcome.extra);
    },
  );

  return app;
}
