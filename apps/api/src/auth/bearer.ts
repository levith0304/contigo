/** Lee la usuaria del token de acceso (`Authorization: Bearer`). `null` si falta, es inválido o caducó. */
import type { FastifyRequest } from 'fastify';
import { verifyAccessToken } from './tokens.ts';

export function bearerUserId(request: FastifyRequest, key: Buffer, nowMs: number): string | null {
  const header = request.headers.authorization ?? '';
  if (!header.startsWith('Bearer ')) return null;
  return verifyAccessToken(key, header.slice(7), nowMs);
}
