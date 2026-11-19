/**
 * Cloudflare Pages Function: `POST /v1/links/check` en el MISMO origen que la app (RF-24).
 * Toda la lógica y sus pruebas están en `apps/api/src/edge/link-check.ts` (mismo contrato y mismo
 * núcleo que la API local). Aquí solo se conecta con Cloudflare.
 *
 * La llave de Google es un secreto cifrado del proyecto (`wrangler pages secret put
 * SAFE_BROWSING_API_KEY`): nunca está en este código ni en el build.
 */
import { createLinkCheckHandler, type EdgeEnv } from '../../../../api/src/edge/link-check.ts';

// Una instancia por copia de la función: el límite de tasa y el disyuntor viven en su memoria.
const handle = createLinkCheckHandler();

export const onRequest = (context: { request: Request; env: EdgeEnv }): Promise<Response> =>
  handle(context.request, context.env);
