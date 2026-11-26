/**
 * Panel de administración (RF-37, D-15). Rutas `/admin/v1/*` y la página `/admin`.
 * Decisiones: `docs/architecture/fase-7-decisiones.md`.
 *
 * - Autenticación SEPARADA de las usuarias: otra tabla, otra cookie (`Path=/admin`), TOTP obligatorio.
 * - Toda escritura exige sesión, `Origin` del panel y token CSRF; y deja rastro en la bitácora.
 * - Roles: editor < publisher < owner. Quien no tiene el rol recibe 403 (AC-7.1).
 * - Sin `ADMIN_KEY` o sin base, todo responde 503: el panel se apaga sin tocar la app.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { KeyObject } from 'node:crypto';
import type { Pool } from 'pg';
import { verifyPassword, PASSWORD_MAX } from '../auth/password.ts';
import { problem } from '../http.ts';
import {
  ContentConflict,
  helpEntryProblems,
  listFormats,
  listHelp,
  listModules,
  moduleProblems,
  saveFormat,
  saveHelp,
  saveModule,
  type FormatInput,
  type HelpEntryInput,
  type ModuleInput,
} from './content.ts';
import { keyedHash, open, type AdminKeys } from './keys.ts';
import { publish, publishProblems, PublishBlocked } from './publish.ts';
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_HOURS,
  adminFromSession,
  audit,
  createAdminSession,
  revokeAdminSession,
  throttleFail,
  throttleReset,
  throttleWait,
  type AdminIdentity,
  type AdminRole,
} from './session.ts';
import { verifyTotp } from './totp.ts';

const CSRF_COOKIE = '__Host-contigo_adm_csrf';
const KEY = '^[a-z0-9][a-z0-9_-]{0,63}$';
const RANK: Record<AdminRole, number> = { editor: 1, publisher: 2, owner: 3 };
const UI_DIR = join(import.meta.dirname, '../../admin-ui');
const UI_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self'; " +
  "form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

export interface AdminDeps {
  readonly pool: Pool;
  readonly keys: AdminKeys;
  readonly signingKey: KeyObject | null;
  /** Orígenes desde los que se usa el panel (por defecto, el de la propia API). */
  readonly origins: readonly string[];
  /**
   * TOTP obligatorio (D-15). `false` solo por decisión del responsable (2026-11-20, temporal): el
   * panel queda con contraseña y límite de intentos. Ver `fase-7-decisiones.md` y S7-2.
   */
  readonly totpRequired: boolean;
  /** Se llama tras publicar una versión (avisos push, RF-17). No retrasa la respuesta del panel. */
  readonly onPublished?: () => void;
}

function readCookie(header: string | undefined, name: string): string | undefined {
  if (header === undefined) return undefined;
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return undefined;
}

const csrfFor = (key: Buffer, cookie: string) => createHmac('sha256', key).update(`admin-csrf|${cookie}`).digest('base64url');

const statusEnum = { type: 'string', enum: ['draft', 'published', 'archived'] } as const;
const optionalText = (max: number) => ({ type: ['string', 'null'], maxLength: max }) as const;

const helpSchema = {
  type: 'object',
  required: ['name', 'position', 'status'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 200 },
    description: optionalText(500),
    phone: optionalText(40),
    sms_number: optionalText(40),
    whatsapp_number: optionalText(40),
    web_url: optionalText(500),
    availability: optionalText(100),
    source: optionalText(300),
    last_verified_at: optionalText(10),
    position: { type: 'integer', minimum: 0, maximum: 10000 },
    status: statusEnum,
  },
} as const;

const moduleSchema = {
  type: 'object',
  required: ['title', 'position', 'pass_threshold_pct', 'status', 'lessons', 'questions'],
  additionalProperties: false,
  properties: {
    title: { type: 'string', minLength: 1, maxLength: 200 },
    summary: optionalText(500),
    position: { type: 'integer', minimum: 0, maximum: 10000 },
    pass_threshold_pct: { type: 'integer', minimum: 1, maximum: 100 },
    status: statusEnum,
    lessons: {
      type: 'array',
      maxItems: 50,
      items: {
        type: 'object',
        required: ['key', 'title', 'position', 'is_basic', 'status', 'sections'],
        additionalProperties: false,
        properties: {
          key: { type: 'string', pattern: KEY },
          title: { type: 'string', minLength: 1, maxLength: 200 },
          position: { type: 'integer', minimum: 0, maximum: 10000 },
          is_basic: { type: 'boolean' },
          status: statusEnum,
          sections: {
            type: 'array',
            maxItems: 50,
            items: {
              type: 'object',
              required: ['key', 'body_md', 'position'],
              additionalProperties: false,
              properties: {
                key: { type: 'string', pattern: KEY },
                title: optionalText(200),
                body_md: { type: 'string', minLength: 1, maxLength: 20000 },
                position: { type: 'integer', minimum: 0, maximum: 10000 },
              },
            },
          },
        },
      },
    },
    questions: {
      type: 'array',
      maxItems: 50,
      items: {
        type: 'object',
        required: ['key', 'prompt', 'position', 'status', 'options'],
        additionalProperties: false,
        properties: {
          key: { type: 'string', pattern: KEY },
          prompt: { type: 'string', minLength: 1, maxLength: 1000 },
          explanation: optionalText(2000),
          position: { type: 'integer', minimum: 0, maximum: 10000 },
          status: statusEnum,
          options: {
            type: 'array',
            maxItems: 10,
            items: {
              type: 'object',
              required: ['key', 'text', 'is_correct', 'position'],
              additionalProperties: false,
              properties: {
                key: { type: 'string', pattern: KEY },
                text: { type: 'string', minLength: 1, maxLength: 500 },
                is_correct: { type: 'boolean' },
                position: { type: 'integer', minimum: 0, maximum: 10000 },
              },
            },
          },
        },
      },
    },
  },
} as const;

const formatSchema = {
  type: 'object',
  required: ['name', 'position', 'status'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', minLength: 1, maxLength: 200 },
    description: optionalText(500),
    position: { type: 'integer', minimum: 0, maximum: 10000 },
    status: statusEnum,
  },
} as const;

const keyParams = {
  type: 'object',
  required: ['key'],
  properties: { key: { type: 'string', pattern: KEY } },
} as const;

export function registerAdminRoutes(app: FastifyInstance, deps: AdminDeps | null, now: () => number): void {
  function unavailable(request: FastifyRequest, reply: FastifyReply) {
    return problem(reply, request, 503, 'admin-unavailable', 'Panel no disponible', 'El panel no está configurado en este servidor.');
  }

  /** Comprobación de origen y CSRF para las rutas que cambian algo. */
  function sameSiteOk(request: FastifyRequest, d: AdminDeps): boolean {
    const origin = request.headers.origin;
    if (origin === undefined || !d.origins.includes(origin)) return false;
    const cookie = readCookie(request.headers.cookie, CSRF_COOKIE);
    const header = request.headers['x-csrf-token'];
    if (cookie === undefined || typeof header !== 'string') return false;
    const expected = Buffer.from(csrfFor(d.keys.csrf, cookie));
    const given = Buffer.from(header);
    return expected.length === given.length && timingSafeEqual(expected, given);
  }

  /** Sesión del panel con al menos `role`. Si no, responde (401 o 403) y devuelve `null`. */
  async function requireAdmin(
    request: FastifyRequest,
    reply: FastifyReply,
    role: AdminRole,
    writes: boolean,
  ): Promise<{ admin: AdminIdentity; d: AdminDeps } | null> {
    if (deps === null) {
      unavailable(request, reply);
      return null;
    }
    if (writes && !sameSiteOk(request, deps)) {
      problem(reply, request, 403, 'forbidden', 'Prohibido', 'La petición no pasó la comprobación de origen o de CSRF.');
      return null;
    }
    const admin = await adminFromSession(deps.pool, readCookie(request.headers.cookie, ADMIN_SESSION_COOKIE));
    if (admin === null) {
      problem(reply, request, 401, 'unauthorized', 'Sin sesión', 'Inicia sesión en el panel.');
      return null;
    }
    if (RANK[admin.role] < RANK[role]) {
      problem(reply, request, 403, 'forbidden', 'Sin permiso', 'Tu rol no permite esta acción.');
      return null;
    }
    return { admin, d: deps };
  }

  // ---------- Página del panel (fuera de la app de las usuarias) ----------
  const page = (file: string, type: string) => {
    let body: Buffer | null = null;
    try {
      body = readFileSync(join(UI_DIR, file));
    } catch {
      body = null;
    }
    return async (request: FastifyRequest, reply: FastifyReply) => {
      if (deps === null || body === null) return unavailable(request, reply);
      reply.header('Content-Security-Policy', UI_CSP);
      reply.header('X-Frame-Options', 'DENY');
      return reply.type(type).send(body);
    };
  };
  app.get('/admin', page('index.html', 'text/html; charset=utf-8'));
  app.get('/admin/app.js', page('app.js', 'text/javascript; charset=utf-8'));
  app.get('/admin/app.css', page('app.css', 'text/css; charset=utf-8'));

  // ---------- Autenticación ----------
  app.get('/admin/v1/auth/csrf', async (request, reply) => {
    if (deps === null) return unavailable(request, reply);
    const cookie = randomBytes(32).toString('base64url');
    reply.header('Set-Cookie', `${CSRF_COOKIE}=${cookie}; Path=/; HttpOnly; Secure; SameSite=Strict`);
    return { csrf_token: csrfFor(deps.keys.csrf, cookie) };
  });

  // Qué pide el formulario de inicio de sesión (no revela nada de las cuentas).
  app.get('/admin/v1/auth/config', async (request, reply) => {
    if (deps === null) return unavailable(request, reply);
    return { totp_required: deps.totpRequired };
  });

  app.post(
    '/admin/v1/auth/login',
    {
      schema: {
        body: {
          type: 'object',
          // `totp` solo es obligatorio si el panel lo exige (se comprueba abajo).
          required: ['email', 'password'],
          additionalProperties: false,
          properties: {
            email: { type: 'string', maxLength: 254 },
            password: { type: 'string', maxLength: PASSWORD_MAX },
            totp: { type: 'string', maxLength: 10 },
          },
        },
      },
    },
    async (request, reply) => {
      if (deps === null) return unavailable(request, reply);
      if (!sameSiteOk(request, deps)) {
        return problem(reply, request, 403, 'forbidden', 'Prohibido', 'La petición no pasó la comprobación de origen o de CSRF.');
      }
      const body = request.body as { email: string; password: string; totp?: string };
      const email = body.email.normalize('NFKC').trim().toLowerCase();
      const emailKey = keyedHash(deps.keys.throttle, `admin|${email}`);
      const ipKey = keyedHash(deps.keys.throttle, `ip|${request.clientIp}`);
      const wait = Math.max(await throttleWait(deps.pool, 'admin_email', emailKey), await throttleWait(deps.pool, 'ip', ipKey));
      if (wait > 0) {
        reply.header('Retry-After', String(wait));
        return problem(reply, request, 429, 'rate-limited', 'Demasiados intentos', 'Espera antes de volver a intentar.', {
          retry_after_seconds: wait,
        });
      }

      const found = await deps.pool.query<{ id: string; email: string; role: AdminRole; password_hash: string; totp_secret_enc: Buffer | null; totp_last_step: string | null }>(
        `SELECT id, email::text AS email, role, password_hash, totp_secret_enc, totp_last_step
           FROM admin_users WHERE email = $1 AND is_active`,
        [email],
      );
      const admin = found.rows[0];
      // Siempre se verifica la contraseña (hash ficticio si no existe): mismo tiempo y mismo error.
      const passwordOk = await verifyPassword(body.password, admin?.password_hash ?? null);
      let accepted = false;
      if (!deps.totpRequired) {
        // Sin TOTP (decisión temporal del responsable): basta la contraseña.
        if (passwordOk && admin !== undefined) {
          await deps.pool.query('UPDATE admin_users SET last_login_at = now() WHERE id = $1', [admin.id]);
          accepted = true;
        }
      } else {
        let step: number | null = null;
        if (passwordOk && admin !== undefined && admin.totp_secret_enc !== null) {
          try {
            const secret = open(deps.keys.totp, admin.totp_secret_enc);
            step = verifyTotp(secret, body.totp ?? '', now(), admin.totp_last_step === null ? null : Number(admin.totp_last_step));
          } catch {
            step = null;
          }
        }
        // El paso se guarda solo si es mayor que el último: un código no sirve dos veces.
        accepted =
          step !== null && admin !== undefined
            ? ((
                await deps.pool.query(
                  `UPDATE admin_users SET totp_last_step = $2, last_login_at = now()
                    WHERE id = $1 AND (totp_last_step IS NULL OR totp_last_step < $2)`,
                  [admin.id, step],
                )
              ).rowCount ?? 0) > 0
            : false;
      }
      if (!accepted || admin === undefined) {
        await throttleFail(deps.pool, 'admin_email', emailKey);
        await throttleFail(deps.pool, 'ip', ipKey);
        return problem(reply, request, 401, 'invalid-credentials', 'Datos incorrectos', 'Correo, contraseña o código incorrectos.');
      }
      await throttleReset(deps.pool, 'admin_email', emailKey);
      const identity: AdminIdentity = { id: admin.id, email: admin.email, role: admin.role };
      const token = await createAdminSession(deps.pool, admin.id);
      await audit(deps.pool, identity, 'admin.login', 'admin', admin.email);
      reply.header(
        'Set-Cookie',
        `${ADMIN_SESSION_COOKIE}=${token}; Path=/admin; Max-Age=${ADMIN_SESSION_HOURS * 3600}; HttpOnly; Secure; SameSite=Strict`,
      );
      return { admin: { email: identity.email, role: identity.role } };
    },
  );

  app.post('/admin/v1/auth/logout', async (request, reply) => {
    const auth = await requireAdmin(request, reply, 'editor', true);
    if (auth === null) return reply;
    const token = readCookie(request.headers.cookie, ADMIN_SESSION_COOKIE) as string;
    await revokeAdminSession(auth.d.pool, token);
    await audit(auth.d.pool, auth.admin, 'admin.logout', 'admin', auth.admin.email);
    reply.header('Set-Cookie', `${ADMIN_SESSION_COOKIE}=; Path=/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict`);
    return reply.code(204).send();
  });

  app.get('/admin/v1/me', async (request, reply) => {
    const auth = await requireAdmin(request, reply, 'editor', false);
    if (auth === null) return reply;
    return { email: auth.admin.email, role: auth.admin.role };
  });

  // ---------- Contenido ----------
  app.get('/admin/v1/content/help', async (request, reply) => {
    const auth = await requireAdmin(request, reply, 'editor', false);
    if (auth === null) return reply;
    return { items: await listHelp(auth.d.pool) };
  });

  app.put('/admin/v1/content/help/:key', { schema: { params: keyParams, body: helpSchema } }, async (request, reply) => {
    const auth = await requireAdmin(request, reply, 'editor', true);
    if (auth === null) return reply;
    const { key } = request.params as { key: string };
    const input = request.body as HelpEntryInput;
    const problems = helpEntryProblems(input);
    if (problems.length > 0) {
      return problem(reply, request, 422, 'unprocessable', 'Revisa la línea', problems.join('; '), { problems });
    }
    await saveHelp(auth.d.pool, key, input, auth.admin.id);
    await audit(auth.d.pool, auth.admin, 'help.save', 'help', key, { status: input.status });
    return reply.code(204).send();
  });

  app.get('/admin/v1/content/modules', async (request, reply) => {
    const auth = await requireAdmin(request, reply, 'editor', false);
    if (auth === null) return reply;
    return { items: await listModules(auth.d.pool) };
  });

  app.put(
    '/admin/v1/content/modules/:key',
    { bodyLimit: 512 * 1024, schema: { params: keyParams, body: moduleSchema } },
    async (request, reply) => {
      const auth = await requireAdmin(request, reply, 'editor', true);
      if (auth === null) return reply;
      const { key } = request.params as { key: string };
      const input = request.body as ModuleInput;
      const problems = moduleProblems(input);
      if (problems.length > 0) {
        return problem(reply, request, 422, 'unprocessable', 'Revisa el módulo', problems.join('; '), { problems });
      }
      try {
        await saveModule(auth.d.pool, key, input, auth.admin.id);
      } catch (error) {
        if (error instanceof ContentConflict) return problem(reply, request, 409, 'conflict', 'Conflicto', error.message);
        throw error;
      }
      await audit(auth.d.pool, auth.admin, 'module.save', 'module', key, {
        status: input.status,
        lessons: input.lessons.length,
        questions: input.questions.length,
      });
      return reply.code(204).send();
    },
  );

  app.get('/admin/v1/content/formats', async (request, reply) => {
    const auth = await requireAdmin(request, reply, 'editor', false);
    if (auth === null) return reply;
    return { items: await listFormats(auth.d.pool) };
  });

  app.put('/admin/v1/content/formats/:key', { schema: { params: keyParams, body: formatSchema } }, async (request, reply) => {
    const auth = await requireAdmin(request, reply, 'editor', true);
    if (auth === null) return reply;
    const { key } = request.params as { key: string };
    const input = request.body as FormatInput;
    if (!(await saveFormat(auth.d.pool, key, input, auth.admin.id))) {
      return problem(reply, request, 404, 'not-found', 'No encontrado', 'Ese formato no existe. Los formatos nuevos se agregan con el código.');
    }
    await audit(auth.d.pool, auth.admin, 'format.save', 'format', key, { status: input.status });
    return reply.code(204).send();
  });

  // ---------- Publicar ----------
  app.get('/admin/v1/content/problems', async (request, reply) => {
    const auth = await requireAdmin(request, reply, 'editor', false);
    if (auth === null) return reply;
    return { problems: await publishProblems(auth.d.pool) };
  });

  app.post(
    '/admin/v1/content/publish',
    {
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          properties: { notes: { type: ['string', 'null'], maxLength: 500 } },
        },
      },
    },
    async (request, reply) => {
      const auth = await requireAdmin(request, reply, 'publisher', true);
      if (auth === null) return reply;
      if (auth.d.signingKey === null) {
        return problem(reply, request, 503, 'signing-unavailable', 'Sin llave de firma', 'Falta CONTENT_SIGNING_KEY: no se puede publicar.');
      }
      const notes = (request.body as { notes?: string | null } | undefined)?.notes ?? null;
      try {
        const result = await publish(auth.d.pool, auth.admin, auth.d.signingKey, notes);
        auth.d.onPublished?.();
        return reply.code(201).send(result);
      } catch (error) {
        if (error instanceof PublishBlocked) {
          return problem(reply, request, 422, 'publish-blocked', 'No se puede publicar', error.problems.join('; '), {
            problems: error.problems,
          });
        }
        throw error;
      }
    },
  );

  app.get('/admin/v1/content/versions', async (request, reply) => {
    const auth = await requireAdmin(request, reply, 'editor', false);
    if (auth === null) return reply;
    const { rows } = await auth.d.pool.query(
      `SELECT r.version, r.published_at, r.notes, a.email::text AS published_by
         FROM content_releases r LEFT JOIN admin_users a ON a.id = r.published_by
        ORDER BY r.version DESC LIMIT 50`,
    );
    return { items: rows };
  });

  // ---------- Bitácora (solo owner) ----------
  app.get('/admin/v1/audit-log', async (request, reply) => {
    const auth = await requireAdmin(request, reply, 'owner', false);
    if (auth === null) return reply;
    const { rows } = await auth.d.pool.query(
      `SELECT id, occurred_at, admin_email, action, entity_type, entity_key, detail
         FROM audit_log ORDER BY id DESC LIMIT 200`,
    );
    return { items: rows };
  });
}
