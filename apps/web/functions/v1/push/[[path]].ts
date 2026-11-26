/** Reenvío de `/v1/push/*` a la API de Node (avisos push, RF-17). */
import { createApiProxy, type ProxyEnv } from '../../../../api/src/edge/api-proxy.ts';

const proxy = createApiProxy();

export const onRequest = (context: { request: Request; env: ProxyEnv }): Promise<Response> => proxy(context.request, context.env);
