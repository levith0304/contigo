/**
 * Reenvío de Cloudflare Pages a la API de Node (producción, decisión del responsable 2026-11-19:
 * "host Node + proxy"). La app y el panel siguen en el MISMO origen que la PWA, así:
 * - las cookies `SameSite=Strict` de la cuenta y del panel funcionan sin dominio propio (D2);
 * - la CSP de la app sigue en `connect-src 'self'`.
 *
 * Qué hace:
 * - Reenvía solo cabeceras conocidas (nada de lo que el cliente invente pasa a la API).
 * - Agrega `X-Contigo-Proxy` (secreto compartido: la API rechaza lo que no venga de aquí) y
 *   `X-Contigo-Client-Ip` con la IP que ve Cloudflare (`CF-Connecting-IP`), para los límites de tasa.
 * - Devuelve la respuesta tal cual, con sus `Set-Cookie`.
 * - Sin configuración o con la API caída: 503/502 en JSON; la app dice "no disponible" y la ayuda sigue (RNF-7).
 *
 * Variables del proyecto de Pages: `API_ORIGIN` (p. ej. https://api-contigo.onrender.com) y el
 * secreto `PROXY_SECRET` (el mismo que en la API).
 */
export interface ProxyEnv {
  API_ORIGIN?: string;
  PROXY_SECRET?: string;
}

const FORWARDED_HEADERS = [
  'accept',
  'authorization',
  'content-type',
  'cookie',
  'if-none-match',
  'origin',
  'x-csrf-token',
] as const;

const TIMEOUT_MS = 15_000;

function problem(status: number, code: string, detail: string): Response {
  return new Response(JSON.stringify({ type: `https://contigo.example/problems/${code}`, title: detail, status, detail, code }), {
    status,
    headers: { 'content-type': 'application/problem+json', 'cache-control': 'no-store' },
  });
}

export function createApiProxy(fetcher: typeof fetch = fetch) {
  return async (request: Request, env: ProxyEnv): Promise<Response> => {
    const origin = env.API_ORIGIN?.trim();
    const secret = env.PROXY_SECRET?.trim();
    if (origin === undefined || origin === '' || secret === undefined || secret.length < 32) {
      return problem(503, 'api-unavailable', 'Este servicio no está disponible ahora. La ayuda sigue funcionando.');
    }

    const incoming = new URL(request.url);
    const target = new URL(`${incoming.pathname}${incoming.search}`, origin);
    const headers = new Headers();
    for (const name of FORWARDED_HEADERS) {
      const value = request.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    headers.set('x-contigo-proxy', secret);
    const ip = request.headers.get('cf-connecting-ip');
    if (ip !== null) headers.set('x-contigo-client-ip', ip);

    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    try {
      const response = await fetcher(target, {
        method: request.method,
        headers,
        ...(hasBody ? { body: await request.arrayBuffer() } : {}),
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // Un filtro delante del host (p. ej. el desafío anti-bots de Cloudflare en onrender.com) contesta
      // con su página HTML. No se reenvía, para no mostrar a la usuaria una página ajena ni el dominio
      // interno del host. `/v1/*` solo responde JSON o vacío, así que ahí cualquier HTML es ajeno;
      // `/admin` SÍ sirve su propia página HTML (admin-ui) y debe pasar.
      const contentType = response.headers.get('content-type') ?? '';
      const foreignHtml = incoming.pathname.startsWith('/v1/') && contentType.toLowerCase().startsWith('text/html');
      if (response.headers.has('cf-mitigated') || foreignHtml) {
        await response.body?.cancel();
        return problem(502, 'api-unreachable', 'No pudimos conectar con el servicio. Intenta más tarde. La ayuda sigue funcionando.');
      }
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers });
    } catch {
      return problem(502, 'api-unreachable', 'No pudimos conectar con el servicio. Intenta más tarde. La ayuda sigue funcionando.');
    }
  };
}
