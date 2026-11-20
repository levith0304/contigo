/** Reenvío de `/v1/auth/*` a la API de Node (cuenta opcional, Fase 6). Lógica en `api/src/edge/api-proxy.ts`. */
import { createApiProxy, type ProxyEnv } from '../../../../api/src/edge/api-proxy.ts';

const proxy = createApiProxy();

export const onRequest = (context: { request: Request; env: ProxyEnv }): Promise<Response> => proxy(context.request, context.env);
