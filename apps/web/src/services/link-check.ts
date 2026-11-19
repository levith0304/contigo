/**
 * Cliente del verificador de enlaces (RF-24; contrato `links-check.md` y `openapi.yaml`).
 *
 * Regla de oro (AC-4.7): **un error nunca es "seguro"**. Solo se muestra "sin amenazas conocidas"
 * si la respuesta es 200, tiene exactamente la forma del contrato y no trae amenazas. Cualquier
 * otra cosa (red caída, tiempo agotado, JSON roto, campos de más o de menos, estados raros) es
 * "no pudimos verificar".
 *
 * Privacidad: el enlace solo viaja en el cuerpo de un POST al MISMO origen (`connect-src 'self'`;
 * el servidor de la app lo reenvía a la API). Sin cookies, sin `Referer` y sin caché. Este módulo
 * no guarda el enlace en ningún lado.
 */

export const LINK_CHECK_PATH = '/v1/links/check';
const TIMEOUT_MS = 12_000;
const MAX_LENGTH = 2048;

/** Mismos textos que la API (`apps/api/src/app.ts`). La app muestra SIEMPRE los suyos. */
export const LINK_DISCLAIMERS = {
  noThreats:
    'No encontrar amenazas conocidas no garantiza que el enlace sea seguro. Desconfía si no esperabas el mensaje o si te presionan para actuar rápido.',
  threat: 'La fiabilidad y exactitud de este servicio no se puede garantizar. No abras el enlace ni compartas datos.',
  error: 'No pudimos verificar este enlace ahora. Eso NO significa que sea seguro: si tienes dudas, no lo abras.',
} as const;

export const THREAT_TYPE_LABELS = {
  SOCIAL_ENGINEERING: 'Posible sitio engañoso (suplantación o phishing)',
  MALWARE: 'Posible sitio que instala programas dañinos',
  UNWANTED_SOFTWARE: 'Posible sitio que instala programas no deseados',
  POTENTIALLY_HARMFUL_APPLICATION: 'Posible aplicación dañina',
} as const;

export type ThreatType = keyof typeof THREAT_TYPE_LABELS;

export type LinkCheckOutcome =
  | { kind: 'no_known_threats'; normalizedUrl: string; provider: string }
  | { kind: 'threat_detected'; normalizedUrl: string; provider: string; threats: ThreatType[] }
  | { kind: 'invalid'; detail: string }
  | { kind: 'rate_limited'; retryAfterSeconds: number }
  | { kind: 'offline' }
  | { kind: 'error' };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isThreatType(value: unknown): value is ThreatType {
  return typeof value === 'string' && Object.hasOwn(THREAT_TYPE_LABELS, value);
}

function seconds(value: unknown): number | null {
  const parsed = typeof value === 'string' ? Number(value) : value;
  return typeof parsed === 'number' && Number.isInteger(parsed) && parsed > 0 && parsed <= 86_400 ? parsed : null;
}

/** Traduce una respuesta HTTP a un resultado. Pura: la prueban las pruebas unitarias. */
export function interpretResponse(status: number, body: unknown, retryAfterHeader: string | null = null): LinkCheckOutcome {
  if (status === 200) {
    if (!isRecord(body) || typeof body.normalized_url !== 'string' || typeof body.provider !== 'string') {
      return { kind: 'error' };
    }
    if (!Array.isArray(body.threats)) return { kind: 'error' };
    const types = body.threats.map((threat: unknown) => (isRecord(threat) ? threat.type : undefined));
    if (!types.every(isThreatType)) return { kind: 'error' };
    if (body.result === 'no_known_threats' && types.length === 0) {
      return { kind: 'no_known_threats', normalizedUrl: body.normalized_url, provider: body.provider };
    }
    if (body.result === 'threat_detected' && types.length > 0) {
      return { kind: 'threat_detected', normalizedUrl: body.normalized_url, provider: body.provider, threats: [...new Set(types)] };
    }
    // Incoherente ("sin amenazas" con amenazas, resultado desconocido…): nunca seguro.
    return { kind: 'error' };
  }
  if (status === 422 && isRecord(body) && body.code === 'link-invalid' && typeof body.detail === 'string' && body.detail !== '') {
    return { kind: 'invalid', detail: body.detail };
  }
  if (status === 429) {
    const retry = (isRecord(body) ? seconds(body.retry_after_seconds) : null) ?? seconds(retryAfterHeader) ?? 60;
    return { kind: 'rate_limited', retryAfterSeconds: retry };
  }
  return { kind: 'error' };
}

/** Revisión rápida antes de enviar; la validación completa es del servidor (links-check §3). */
export function precheck(input: string): { ok: true; url: string } | { ok: false; detail: string } {
  const url = input.trim();
  if (url === '') return { ok: false, detail: 'Pega o escribe el enlace que quieres revisar.' };
  if (url.length > MAX_LENGTH) return { ok: false, detail: 'El enlace es demasiado largo.' };
  return { ok: true, url };
}

export interface LinkCheckDeps {
  fetch?: typeof fetch;
  isOnline?: () => boolean;
  timeoutMs?: number;
}

export async function checkLink(input: string, deps: LinkCheckDeps = {}): Promise<LinkCheckOutcome> {
  const pre = precheck(input);
  if (!pre.ok) return { kind: 'invalid', detail: pre.detail };
  // `globalThis`: el mismo archivo lo importa la API en sus pruebas (Node no tiene `onLine`).
  const isOnline = deps.isOnline ?? (() => (globalThis as { navigator?: { onLine?: boolean } }).navigator?.onLine !== false);
  if (!isOnline()) return { kind: 'offline' };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs ?? TIMEOUT_MS);
  try {
    const response = await (deps.fetch ?? fetch)(LINK_CHECK_PATH, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json, application/problem+json' },
      body: JSON.stringify({ url: pre.url }),
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
      signal: controller.signal,
    });
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      body = null;
    }
    return interpretResponse(response.status, body, response.headers.get('Retry-After'));
  } catch {
    // Red caída, servidor apagado, tiempo agotado o redirección: error, nunca "seguro".
    return isOnline() ? { kind: 'error' } : { kind: 'offline' };
  } finally {
    clearTimeout(timer);
  }
}
