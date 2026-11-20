/** Reenvío de `/v1/content/*` a la API de Node (contenido publicado desde el panel, Fase 7). */
import { createApiProxy, type ProxyEnv } from '../../../../api/src/edge/api-proxy.ts';

const proxy = createApiProxy();

export const onRequest = (context: { request: Request; env: ProxyEnv }): Promise<Response> => proxy(context.request, context.env);
