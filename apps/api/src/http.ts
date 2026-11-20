/**
 * Respuestas de error comunes (application/problem+json, sin datos de la petición).
 * Lo usan la app, el verificador de enlaces y las rutas de cuenta.
 */
import type { FastifyReply, FastifyRequest } from 'fastify';

export const PROBLEM_BASE = 'https://contigo.example/problems/';

export function problem(
  reply: FastifyReply,
  request: FastifyRequest,
  status: number,
  code: string,
  title: string,
  detail: string,
  extra: Record<string, unknown> = {},
): FastifyReply {
  return reply
    .code(status)
    .type('application/problem+json')
    .send({
      type: `${PROBLEM_BASE}${code}`,
      title,
      status,
      detail,
      code,
      instance: `urn:request:${request.id}`,
      request_id: request.id,
      ...extra,
    });
}
