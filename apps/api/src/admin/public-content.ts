/**
 * Contenido publicado para el cliente (ADR-003, RF-37 → RF-02, RF-20, RF-21, RF-26).
 *
 * - `GET /v1/content/latest`: versión, descriptor y firma (Base64), juntos para que nunca se mezclen
 *   de versiones distintas. Sin caché larga: es lo que cambia.
 * - `GET /v1/content/package/{version}`: los bytes exactos del paquete. Inmutable: caché larga.
 *
 * El cliente verifica la firma con la llave pública de su build y la huella antes de instalar.
 * Sin base o sin versiones publicadas: 404, y el cliente sigue con lo que tiene (RNF-7).
 */
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { problem } from '../http.ts';
import { latestRelease, releasePackage } from './publish.ts';

export function registerPublicContentRoutes(app: FastifyInstance, pool: Pool | null): void {
  app.get('/v1/content/latest', async (request, reply) => {
    const release = pool === null ? null : await latestRelease(pool);
    if (release === null) {
      return problem(reply, request, 404, 'not-found', 'Sin contenido publicado', 'No hay versiones publicadas.');
    }
    reply.header('Cache-Control', 'no-cache');
    return {
      version: release.version,
      descriptor: release.descriptor.toString('base64'),
      signature: release.signature.toString('base64'),
    };
  });

  app.get(
    '/v1/content/package/:version',
    { schema: { params: { type: 'object', required: ['version'], properties: { version: { type: 'string', pattern: '^[1-9][0-9]{0,8}$' } } } } },
    async (request, reply) => {
      const { version } = request.params as { version: string };
      const bytes = pool === null ? null : await releasePackage(pool, Number(version));
      if (bytes === null) return problem(reply, request, 404, 'not-found', 'No encontrado', 'Esa versión no existe.');
      reply.header('Cache-Control', 'public, max-age=31536000, immutable');
      return reply.type('application/json').send(bytes);
    },
  );
}
