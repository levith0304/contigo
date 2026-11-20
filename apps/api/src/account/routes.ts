/**
 * Respaldo (RF-31) y eliminación de cuenta (RF-32). Contrato: `openapi.yaml` (`/v1/me/backup`,
 * `/v1/me/backup/merge`, `/v1/me/deletion-challenges*`). Reglas en `backup/backup.ts`.
 *
 * - Todo exige el token de acceso (`Authorization: Bearer`).
 * - Eliminar cuenta: dos pasos. El primero pide la contraseña y crea un reto de 5 minutos; el segundo
 *   exige la frase exacta y el reto vigente. Solo entonces se borra la cuenta, y el borrado en cascada
 *   quita sesiones, progreso, monedas y formatos (migración 0001). Los datos del dispositivo no se tocan.
 */
import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { bearerUserId } from '../auth/bearer.ts';
import { findAccountById } from '../auth/accounts.ts';
import { verifyPassword, PASSWORD_MAX } from '../auth/password.ts';
import { readState, mergeSnapshot, PAID_FORMATS, LEDGER_KINDS, type SnapshotIn } from '../backup/backup.ts';
import { problem } from '../http.ts';

const MERGE_BODY_LIMIT = 1024 * 1024;
const CHALLENGE_PHRASE = 'ELIMINAR MI CUENTA';
const CHALLENGE_MINUTES = 5;

export interface AccountRouteDeps {
  auth: { pool: Pool; key: Buffer } | null;
  now: () => number;
}

/** Contador por usuaria en memoria (primer corte, igual que en auth). */
function createCounter(limit: number, windowMs: number, now: () => number) {
  const entries = new Map<string, { count: number; resetAt: number }>();
  return (key: string): { allowed: boolean; retryAfter: number } => {
    const t = now();
    const entry = entries.get(key);
    if (entry === undefined || entry.resetAt <= t) {
      entries.set(key, { count: 1, resetAt: t + windowMs });
      return { allowed: true, retryAfter: 0 };
    }
    entry.count += 1;
    return { allowed: entry.count <= limit, retryAfter: Math.max(1, Math.ceil((entry.resetAt - t) / 1000)) };
  };
}

function tooMany(request: FastifyRequest, reply: FastifyReply, retryAfter: number): FastifyReply {
  reply.header('Retry-After', String(retryAfter));
  return problem(reply, request, 429, 'rate-limited', 'Demasiadas peticiones', 'Espera un momento antes de volver a intentarlo.', {
    retry_after_seconds: retryAfter,
  });
}

const ledgerItem = {
  type: 'object',
  required: ['entry_id', 'kind', 'amount', 'ref_key', 'occurred_on'],
  additionalProperties: false,
  properties: {
    entry_id: { type: 'string', format: 'uuid' },
    kind: { type: 'string', enum: [...LEDGER_KINDS] },
    amount: { type: 'integer' },
    ref_key: { type: 'string', minLength: 1, maxLength: 100 },
    occurred_on: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
  },
} as const;

const snapshotSchema = {
  type: 'object',
  required: ['ledger', 'lesson_progress', 'quiz_results', 'unlocked_formats'],
  additionalProperties: false,
  properties: {
    ledger: { type: 'array', maxItems: 5000, items: ledgerItem },
    lesson_progress: {
      type: 'array',
      maxItems: 1000,
      items: {
        type: 'object',
        required: ['lesson_key', 'sections_read', 'completed'],
        additionalProperties: false,
        properties: {
          lesson_key: { type: 'string', minLength: 1, maxLength: 100 },
          sections_read: { type: 'array', maxItems: 200, uniqueItems: true, items: { type: 'string', minLength: 1, maxLength: 100 } },
          completed: { type: 'boolean' },
        },
      },
    },
    quiz_results: {
      type: 'array',
      maxItems: 200,
      items: {
        type: 'object',
        required: ['module_key', 'best_correct', 'best_total', 'attempts', 'passed'],
        additionalProperties: false,
        properties: {
          module_key: { type: 'string', minLength: 1, maxLength: 100 },
          best_correct: { type: 'integer', minimum: 0, maximum: 1000 },
          best_total: { type: 'integer', minimum: 1, maximum: 1000 },
          attempts: { type: 'integer', minimum: 1, maximum: 100000 },
          passed: { type: 'boolean' },
        },
      },
    },
    unlocked_formats: {
      type: 'array',
      maxItems: 200,
      items: {
        type: 'object',
        required: ['format_key', 'ledger_entry_id'],
        additionalProperties: false,
        properties: {
          format_key: { type: 'string', enum: [...PAID_FORMATS] },
          ledger_entry_id: { type: 'string', format: 'uuid' },
        },
      },
    },
  },
} as const;

export function registerAccountRoutes(app: FastifyInstance, deps: AccountRouteDeps): void {
  const { auth, now } = deps;
  const backupReadBy = createCounter(30, 60_000, now);
  const mergeBy = createCounter(20, 60_000, now);
  const challengeBy = createCounter(5, 3_600_000, now);
  const confirmBy = createCounter(10, 3_600_000, now);

  /** Usuaria autenticada y existente, o la respuesta de error ya enviada (`null`). */
  async function requireUser(request: FastifyRequest, reply: FastifyReply): Promise<string | null> {
    if (auth === null) {
      problem(reply, request, 503, 'auth-unavailable', 'Cuentas no disponibles', 'Las cuentas no están disponibles ahora. La ayuda sigue funcionando sin cuenta.');
      return null;
    }
    const userId = bearerUserId(request, auth.key, now());
    if (userId === null || (await findAccountById(auth.pool, userId)) === null) {
      reply.header('WWW-Authenticate', 'Bearer');
      problem(reply, request, 401, 'unauthorized', 'No autenticada', 'Inicia sesión para continuar.');
      return null;
    }
    return userId;
  }

  // ---------- RF-31: leer el respaldo ----------
  app.get('/v1/me/backup', async (request, reply) => {
    const userId = await requireUser(request, reply);
    if (userId === null || auth === null) return reply;
    const decision = backupReadBy(userId);
    if (!decision.allowed) return tooMany(request, reply, decision.retryAfter);
    const state = await readState(auth.pool, userId);
    const etag = `"r${state.revision}"`;
    reply.header('ETag', etag);
    if (request.headers['if-none-match'] === etag) return reply.code(304).send();
    return reply.code(200).send(state);
  });

  // ---------- RF-31: respaldar y fusionar ----------
  app.post(
    '/v1/me/backup/merge',
    {
      bodyLimit: MERGE_BODY_LIMIT,
      schema: {
        body: {
          type: 'object',
          required: ['client_schema_version', 'snapshot'],
          additionalProperties: false,
          properties: {
            client_schema_version: { type: 'integer', minimum: 1 },
            snapshot: snapshotSchema,
          },
        },
      },
    },
    async (request, reply) => {
      const userId = await requireUser(request, reply);
      if (userId === null || auth === null) return reply;
      const decision = mergeBy(userId);
      if (!decision.allowed) return tooMany(request, reply, decision.retryAfter);

      const body = request.body as { snapshot: SnapshotIn };
      const quiz = body.snapshot.quiz_results.find((item) => item.best_correct > item.best_total);
      if (quiz !== undefined) {
        return problem(reply, request, 422, 'unprocessable', 'No se pudo respaldar', 'Hay un resultado de evaluación con más aciertos que preguntas.');
      }
      const { state, report } = await mergeSnapshot(auth.pool, userId, body.snapshot);
      reply.header('ETag', `"r${state.revision}"`);
      return reply.code(200).send({ state, report });
    },
  );

  // ---------- RF-32: primera confirmación (reto) ----------
  app.post(
    '/v1/me/deletion-challenges',
    {
      schema: {
        body: {
          type: 'object',
          required: ['password', 'acknowledge_irreversible'],
          additionalProperties: false,
          properties: {
            password: { type: 'string', maxLength: PASSWORD_MAX },
            acknowledge_irreversible: { type: 'boolean', const: true },
          },
        },
      },
    },
    async (request, reply) => {
      const userId = await requireUser(request, reply);
      if (userId === null || auth === null) return reply;
      const decision = challengeBy(userId);
      if (!decision.allowed) return tooMany(request, reply, decision.retryAfter);

      const body = request.body as { password: string };
      const row = await auth.pool.query<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [userId]);
      const ok = await verifyPassword(body.password, row.rows[0]?.password_hash ?? null);
      if (!ok) {
        return problem(reply, request, 403, 'reauthentication-failed', 'Contraseña incorrecta', 'La contraseña no coincide. No se eliminó nada.');
      }
      // Un reto nuevo invalida los anteriores.
      await auth.pool.query('DELETE FROM deletion_challenges WHERE user_id = $1', [userId]);
      const created = await auth.pool.query<{ id: string; expires_at: Date }>(
        `INSERT INTO deletion_challenges (user_id, expires_at)
         VALUES ($1, now() + make_interval(mins => $2)) RETURNING id, expires_at`,
        [userId, CHALLENGE_MINUTES],
      );
      const challenge = created.rows[0];
      return reply.code(201).send({
        challenge_id: challenge?.id ?? randomUUID(),
        expires_at: challenge?.expires_at.toISOString(),
        confirmation_phrase: CHALLENGE_PHRASE,
        warnings: [
          'Se borrarán tu cuenta y tu respaldo (progreso, monedas y formatos desbloqueados) del servidor.',
          'No se puede deshacer.',
          'Los datos guardados en este dispositivo no se borran, salvo que tú lo decidas.',
        ],
      });
    },
  );

  // ---------- RF-32: segunda confirmación y borrado ----------
  app.post(
    '/v1/me/deletion-challenges/:challengeId/confirm',
    {
      schema: {
        params: { type: 'object', required: ['challengeId'], properties: { challengeId: { type: 'string', format: 'uuid' } } },
        body: {
          type: 'object',
          required: ['confirmation_phrase'],
          additionalProperties: false,
          properties: { confirmation_phrase: { type: 'string', maxLength: 64 } },
        },
      },
    },
    async (request, reply) => {
      const userId = await requireUser(request, reply);
      if (userId === null || auth === null) return reply;
      const decision = confirmBy(userId);
      if (!decision.allowed) return tooMany(request, reply, decision.retryAfter);

      const { challengeId } = request.params as { challengeId: string };
      const { confirmation_phrase: phrase } = request.body as { confirmation_phrase: string };
      const found = await auth.pool.query<{ expired: boolean }>(
        'SELECT (expires_at <= now()) AS expired FROM deletion_challenges WHERE id = $1 AND user_id = $2',
        [challengeId, userId],
      );
      const challenge = found.rows[0];
      if (challenge === undefined) {
        return problem(reply, request, 404, 'not-found', 'No encontrado', 'Este reto no existe.');
      }
      if (challenge.expired) {
        await auth.pool.query('DELETE FROM deletion_challenges WHERE id = $1', [challengeId]);
        return problem(reply, request, 410, 'challenge-expired', 'Reto vencido', 'El reto caducó. Vuelve a empezar la eliminación.');
      }
      if (phrase !== CHALLENGE_PHRASE) {
        return problem(reply, request, 422, 'unprocessable', 'Frase no coincide', `Escribe exactamente: ${CHALLENGE_PHRASE}`);
      }
      // Borrado en cascada: usuaria, sesiones, progreso, monedas, formatos y el reto. Deja una lápida con solo el id.
      await auth.pool.query('DELETE FROM users WHERE id = $1', [userId]);
      reply.header('Set-Cookie', '__Secure-contigo_rt=; Path=/v1/auth; Max-Age=0; HttpOnly; Secure; SameSite=Strict');
      return reply.code(204).send();
    },
  );
}
