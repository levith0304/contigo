/** Reenvío de `/v1/me` y `/v1/me/*` a la API de Node (respaldo y eliminación, Fase 6). */
import { createApiProxy, type ProxyEnv } from '../../../../api/src/edge/api-proxy.ts';

const proxy = createApiProxy();

export const onRequest = (context: { request: Request; env: ProxyEnv }): Promise<Response> => proxy(context.request, context.env);
