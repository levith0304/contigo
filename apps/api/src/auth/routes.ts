/**
 * Rutas de cuenta opcional (Fase 6, RF-29 a RF-30): registro, inicio y cierre de sesión, renovar
 * sesión, token CSRF y datos mínimos de la cuenta. Contrato: `docs/architecture/contracts/openapi.yaml`;
 * decisiones: `docs/architecture/fase-6-decisiones.md`.
 *
 * Reglas que no se negocian:
 * - Ninguna respuesta ni registro lleva la contraseña, el refresh token, el token CSRF ni el correo en claro.
 * - El error de inicio de sesión es igual exista o no el correo (RF-30), con tiempo parecido.
 * - Sin cuenta, la ayuda y el registro de incidentes siguen igual (RNF-7): estas rutas son las únicas afectadas.
 */
import { createHmac, randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { ApiConfig } from '../config.ts';
import { problem } from '../http.ts';
import { PASSWORD_MAX, PASSWORD_MIN, hashPassword, verifyPassword } from './password.ts';
import {
  EmailTakenError,
  createAccount,
  findAccountByEmail,
  findAccountById,
  revokeFamily,
  rotateSession,
  startSession,
  type AccountRow,
} from './accounts.ts';
import {
  ACCESS_TTL_SECONDS,
  csrfTokenFor,
  csrfTokenMatches,
  newCsrfCookieValue,
  signAccessToken,
  verifyAccessToken,
} from './tokens.ts';

const REFRESH_COOKIE = '__Secure-contigo_rt';
const CSRF_COOKIE = '__Host-contigo_csrf';
const REFRESH_MAX_AGE = 2_592_000; // 30 días, como `SetRefreshCookie` del contrato.
const EMAIL_MAX = 254;
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface AuthRouteDeps {
  config: ApiConfig;
  auth: { pool: Pool; key: Buffer } | null;
  now: () => number;
}

/**
 * Contador en memoria (primer corte; ver decisiones, "Límite de intentos").
 * - `hit`: cuenta cada petición y dice si pasa (límites de tasa generales).
 * - `blockedFor` + `fail`: solo cuentan los FALLOS (RF-30: "fallos/15 min"); los aciertos no suman.
 */
function createCounter(limit: number, windowMs: number, now: () => number) {
  const entries = new Map<string, { count: number; resetAt: number }>();
  const live = (key: string) => {
    const t = now();
    if (entries.size > 10_000) {
      for (const [k, v] of entries) if (v.resetAt <= t) entries.delete(k);
    }
    const entry = entries.get(key);
    return entry !== undefined && entry.resetAt > t ? entry : undefined;
  };
  const seconds = (entry: { resetAt: number }) => Math.max(1, Math.ceil((entry.resetAt - now()) / 1000));
  return {
    hit(key: string): { allowed: boolean; retryAfter: number } {
      const entry = live(key);
      if (entry === undefined) {
        entries.set(key, { count: 1, resetAt: now() + windowMs });
        return { allowed: true, retryAfter: 0 };
      }
      entry.count += 1;
      return { allowed: entry.count <= limit, retryAfter: seconds(entry) };
    },
    /** Segundos de bloqueo pendientes (0 si no está bloqueado). */
    blockedFor(key: string): number {
      const entry = live(key);
      return entry !== undefined && entry.count >= limit ? seconds(entry) : 0;
    },
    fail(key: string): void {
      const entry = live(key);
      if (entry === undefined) entries.set(key, { count: 1, resetAt: now() + windowMs });
      else entry.count += 1;
    },
  };
}

/** Clave del límite de intentos: HMAC con una sal de proceso, así el correo no queda en claro en memoria. */
const limitSalt = randomBytes(32);
const limitKey = (scope: string, value: string): string =>
  `${scope}:${createHmac('sha256', limitSalt).update(value).digest('hex')}`;

function readCookie(header: string | undefined, name: string): string | undefined {
  if (header === undefined) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return undefined;
}

function refreshCookie(value: string, maxAge: number): string {
  return `${REFRESH_COOKIE}=${value}; Path=/v1/auth; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}

function normalizeEmail(raw: string): string {
  return raw.normalize('NFKC').trim().toLowerCase();
}

function publicUser(account: AccountRow) {
  return { id: account.id, email: account.email, created_at: account.created_at.toISOString() };
}

function sessionBody(key: Buffer, account: AccountRow, nowMs: number, extra: Record<string, unknown> = {}) {
  return {
    ...extra,
    access_token: signAccessToken(key, account.id, nowMs),
    token_type: 'Bearer',
    expires_in: ACCESS_TTL_SECONDS,
    user: publicUser(account),
  };
}

function unavailable(request: FastifyRequest, reply: FastifyReply): FastifyReply {
  return problem(reply, request, 503, 'auth-unavailable', 'Cuentas no disponibles', 'Las cuentas no están disponibles ahora. La ayuda sigue funcionando sin cuenta.');
}

function originAllowed(request: FastifyRequest, config: ApiConfig): boolean {
  const origin = request.headers.origin;
  return origin !== undefined && config.corsAllowedOrigins.includes(origin);
}

/** Protección CSRF de las rutas que usan la cookie de refresco (contrato, `csrfToken`). */
function csrfOk(request: FastifyRequest, key: Buffer): boolean {
  const cookieValue = readCookie(request.headers.cookie, CSRF_COOKIE);
  const header = request.headers['x-csrf-token'];
  return (
    cookieValue !== undefined &&
    typeof header === 'string' &&
    csrfTokenMatches(key, cookieValue, header)
  );
}

function tooMany(request: FastifyRequest, reply: FastifyReply, retryAfter: number): FastifyReply {
  reply.header('Retry-After', String(retryAfter));
  return problem(reply, request, 429, 'rate-limited', 'Demasiadas peticiones', 'Espera un momento antes de volver a intentarlo.', {
    retry_after_seconds: retryAfter,
  });
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRouteDeps): void {
  const { config, auth, now } = deps;
  const registerByIp = createCounter(5, 3_600_000, now);
  const loginByEmail = createCounter(5, 900_000, now);
  const loginByIp = createCounter(20, 900_000, now);
  const refreshByIp = createCounter(30, 3_600_000, now);
  const csrfByIp = createCounter(60, 60_000, now);
  const logoutByIp = createCounter(30, 60_000, now);
  const meByIp = createCounter(60, 60_000, now);

  // ---------- Token CSRF (signed double-submit) ----------
  app.get('/v1/auth/csrf', async (request, reply) => {
    if (auth === null) return unavailable(request, reply);
    const decision = csrfByIp.hit(request.clientIp);
    if (!decision.allowed) return tooMany(request, reply, decision.retryAfter);
    const cookieValue = newCsrfCookieValue();
    reply.header('Set-Cookie', `${CSRF_COOKIE}=${cookieValue}; Path=/; HttpOnly; Secure; SameSite=Strict`);
    return reply.code(200).send({ csrf_token: csrfTokenFor(auth.key, cookieValue) });
  });

  // ---------- Registro (RF-29) ----------
  app.post(
    '/v1/auth/register',
    {
      schema: {
        body: {
          type: 'object',
          required: ['email', 'password'],
          additionalProperties: false,
          properties: {
            email: { type: 'string', maxLength: EMAIL_MAX },
            password: { type: 'string', maxLength: PASSWORD_MAX },
          },
        },
      },
    },
    async (request, reply) => {
      if (auth === null) return unavailable(request, reply);
      const decision = registerByIp.hit(request.clientIp);
      if (!decision.allowed) return tooMany(request, reply, decision.retryAfter);

      const body = request.body as { email: string; password: string };
      const email = normalizeEmail(body.email);
      if (email.length < 3 || !EMAIL_SHAPE.test(email)) {
        return problem(reply, request, 422, 'unprocessable', 'No se pudo crear la cuenta', 'Revisa que el correo sea válido.');
      }
      const passwordLength = [...body.password].length;
      if (passwordLength < PASSWORD_MIN || passwordLength > PASSWORD_MAX) {
        return problem(reply, request, 422, 'unprocessable', 'No se pudo crear la cuenta', `La contraseña debe tener entre ${PASSWORD_MIN} y ${PASSWORD_MAX} caracteres.`);
      }

      try {
        const account = await createAccount(auth.pool, email, await hashPassword(body.password));
        const token = await startSession(auth.pool, account.id);
        reply.header('Set-Cookie', refreshCookie(token, REFRESH_MAX_AGE));
        return reply.code(201).send(
          sessionBody(auth.key, account, now(), {
            message: 'Tu cuenta fue creada. Ya puedes respaldar tu progreso.',
          }),
        );
      } catch (error) {
        if (error instanceof EmailTakenError) {
          return problem(reply, request, 409, 'email-unavailable', 'Correo no disponible', 'No pudimos crear la cuenta con ese correo. Prueba con otro o inicia sesión.');
        }
        throw error;
      }
    },
  );

  // ---------- Inicio de sesión (RF-30) ----------
  app.post(
    '/v1/auth/login',
    {
      schema: {
        body: {
          type: 'object',
          required: ['email', 'password'],
          additionalProperties: false,
          properties: {
            email: { type: 'string', maxLength: EMAIL_MAX },
            password: { type: 'string', maxLength: PASSWORD_MAX },
          },
        },
      },
    },
    async (request, reply) => {
      if (auth === null) return unavailable(request, reply);
      const body = request.body as { email: string; password: string };
      const email = normalizeEmail(body.email);

      // Los dos límites cuentan los FALLOS, exista o no el correo (así no revelan cuentas).
      const emailKey = limitKey('email', email);
      const ipKey = limitKey('ip', request.clientIp);
      const wait = Math.max(loginByEmail.blockedFor(emailKey), loginByIp.blockedFor(ipKey));
      if (wait > 0) return tooMany(request, reply, wait);

      const account = EMAIL_SHAPE.test(email) ? await findAccountByEmail(auth.pool, email) : null;
      // Siempre se verifica (con hash ficticio si no hay cuenta): tiempo parecido (RF-30).
      const ok = await verifyPassword(body.password, account?.password_hash ?? null);
      if (account === null || !ok) {
        loginByEmail.fail(emailKey);
        loginByIp.fail(ipKey);
        return problem(reply, request, 401, 'invalid-credentials', 'Credenciales no válidas', 'Correo o contraseña incorrectos.');
      }
      const token = await startSession(auth.pool, account.id);
      reply.header('Set-Cookie', refreshCookie(token, REFRESH_MAX_AGE));
      return reply.code(200).send(sessionBody(auth.key, account, now()));
    },
  );

  // ---------- Renovar sesión (rotación con detección de reutilización) ----------
  app.post('/v1/auth/refresh', async (request, reply) => {
    if (auth === null) return unavailable(request, reply);
    const decision = refreshByIp.hit(request.clientIp);
    if (!decision.allowed) return tooMany(request, reply, decision.retryAfter);
    if (!originAllowed(request, config) || !csrfOk(request, auth.key)) {
      return problem(reply, request, 403, 'forbidden', 'Prohibido', 'La petición no pasó la comprobación de origen o de CSRF.');
    }
    const presented = readCookie(request.headers.cookie, REFRESH_COOKIE);
    const clear = refreshCookie('', 0);
    if (presented === undefined || presented === '') {
      reply.header('Set-Cookie', clear);
      return problem(reply, request, 401, 'unauthorized', 'No autenticada', 'Inicia sesión de nuevo.');
    }
    const outcome = await rotateSession(auth.pool, presented);
    if (outcome.kind !== 'rotated') {
      reply.header('Set-Cookie', clear);
      if (outcome.kind === 'revoked') {
        return problem(reply, request, 401, 'session-revoked', 'Sesión revocada', 'Tu sesión se cerró. Inicia sesión de nuevo.');
      }
      return problem(reply, request, 401, 'unauthorized', 'No autenticada', 'Inicia sesión de nuevo.');
    }
    const account = await findAccountById(auth.pool, outcome.userId);
    if (account === null) {
      reply.header('Set-Cookie', clear);
      return problem(reply, request, 401, 'unauthorized', 'No autenticada', 'Inicia sesión de nuevo.');
    }
    reply.header('Set-Cookie', refreshCookie(outcome.token, REFRESH_MAX_AGE));
    return reply.code(200).send(sessionBody(auth.key, account, now()));
  });

  // ---------- Cerrar sesión (RF-30; idempotente) ----------
  app.post('/v1/auth/logout', async (request, reply) => {
    if (auth === null) return unavailable(request, reply);
    const decision = logoutByIp.hit(request.clientIp);
    if (!decision.allowed) return tooMany(request, reply, decision.retryAfter);
    reply.header('Set-Cookie', refreshCookie('', 0));
    const presented = readCookie(request.headers.cookie, REFRESH_COOKIE);
    if (presented === undefined || presented === '') return reply.code(204).send();
    if (!originAllowed(request, config) || !csrfOk(request, auth.key)) {
      return problem(reply, request, 403, 'forbidden', 'Prohibido', 'La petición no pasó la comprobación de origen o de CSRF.');
    }
    await revokeFamily(auth.pool, presented);
    return reply.code(204).send();
  });

  // ---------- Datos mínimos de la cuenta (con token de acceso) ----------
  app.get('/v1/me', async (request, reply) => {
    if (auth === null) return unavailable(request, reply);
    const decision = meByIp.hit(request.clientIp);
    if (!decision.allowed) return tooMany(request, reply, decision.retryAfter);
    const header = request.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    const userId = token === '' ? null : verifyAccessToken(auth.key, token, now());
    const account = userId === null ? null : await findAccountById(auth.pool, userId);
    if (account === null) {
      reply.header('WWW-Authenticate', 'Bearer');
      return problem(reply, request, 401, 'unauthorized', 'No autenticada', 'Inicia sesión para ver tu cuenta.');
    }
    return reply.code(200).send(publicUser(account));
  });
}
