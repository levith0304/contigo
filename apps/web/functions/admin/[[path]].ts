/** Reenvío de `/admin` y `/admin/*` (panel de contenido, Fase 7) a la API de Node. */
import { createApiProxy, type ProxyEnv } from '../../../api/src/edge/api-proxy.ts';

const proxy = createApiProxy();

export const onRequest = (context: { request: Request; env: ProxyEnv }): Promise<Response> => proxy(context.request, context.env);
