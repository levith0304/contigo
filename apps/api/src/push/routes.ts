/**
 * Rutas de avisos push (RF-17). Públicas y sin cuenta, como la ayuda: activar los avisos no exige
 * registrarse. Errores con mensajes genéricos (`problem`), sin repetir lo que envió el cliente.
 *
 *   GET    /v1/push/key            → { public_key }       (503 si el servidor no tiene llave VAPID)
 *   POST   /v1/push/subscriptions  { endpoint } → 201
 *   DELETE /v1/push/subscriptions  { endpoint } → 204
 */
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { problem } from '../http.ts';
import { createRateLimiter } from '../links/rate-limit.ts';
import { isPushEndpoint, MAX_ENDPOINT_LENGTH } from './endpoint.ts';
import { deleteSubscription, saveSubscription } from './sender.ts';
import type { Vapid } from './vapid.ts';

export interface PushDeps {
  readonly pool: Pool;
  readonly vapid: Vapid;
}

const bodySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['endpoint'],
  properties: { endpoint: { type: 'string', minLength: 1, maxLength: MAX_ENDPOINT_LENGTH } },
} as const;

export function registerPushRoutes(app: FastifyInstance, deps: PushDeps | null, now: () => number = Date.now): void {
  // 20 altas o bajas por hora y red: suficiente para una persona, poco para llenar la tabla.
  const limiter = createRateLimiter([{ limit: 20, ms: 3_600_000 }], now);

  app.get('/v1/push/key', async (request, reply) => {
    if (deps === null) {
      return problem(reply, request, 503, 'push-unavailable', 'Avisos no disponibles', 'Los avisos no están disponibles ahora.');
    }
    reply.header('Cache-Control', 'no-cache');
    return { public_key: deps.vapid.publicKey };
  });

  for (const method of ['POST', 'DELETE'] as const) {
    app.route({
      method,
      url: '/v1/push/subscriptions',
      schema: { body: bodySchema },
      handler: async (request, reply) => {
        if (deps === null) {
          return problem(reply, request, 503, 'push-unavailable', 'Avisos no disponibles', 'Los avisos no están disponibles ahora.');
        }
        const decision = limiter.hit(request.clientIp);
        if (!decision.allowed) {
          reply.header('Retry-After', String(decision.resetSeconds));
          return problem(reply, request, 429, 'rate-limited', 'Demasiadas peticiones', 'Espera un momento.', {
            retry_after_seconds: decision.resetSeconds,
          });
        }
        const { endpoint } = request.body as { endpoint: string };
        if (!isPushEndpoint(endpoint)) {
          return problem(reply, request, 400, 'validation-error', 'Petición no válida', 'La petición no tiene el formato esperado.');
        }
        if (method === 'POST') {
          await saveSubscription(deps.pool, endpoint);
          return reply.code(201).send({});
        }
        await deleteSubscription(deps.pool, endpoint);
        return reply.code(204).send();
      },
    });
  }
}
