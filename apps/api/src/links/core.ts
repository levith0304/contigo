/**
 * Núcleo del verificador de enlaces (RF-24; `links-check.md` §3 a §6), sin servidor web.
 * Lo usan la API local (Fastify, `app.ts`) y la función de Cloudflare Pages (`edge/link-check.ts`):
 * mismas reglas, mismos textos y mismas respuestas en los dos.
 *
 * Cada servidor hace lo suyo ANTES de llamar aquí: límite de tasa, tipo de contenido, tamaño y forma
 * del cuerpo. Y lo suyo DESPUÉS: `request_id`, cabeceras y registro.
 *
 * Regla de oro (AC-4.7): un error nunca es "sin amenazas".
 */
import { ProviderError, type ThreatProvider, type ThreatType } from './provider.ts';
import { REJECTION_DETAIL, validateLink } from './validate.ts';

export const DISCLAIMERS = {
  noThreats:
    'No encontrar amenazas conocidas no garantiza que el enlace sea seguro. Desconfía si no esperabas el mensaje o si te presionan para actuar rápido.',
  threat: 'La fiabilidad y exactitud de este servicio no se puede garantizar. No abras el enlace ni compartas datos.',
  error: 'No pudimos verificar este enlace ahora. Eso NO significa que sea seguro: si tienes dudas, no lo abras.',
} as const;

export const THREAT_LABELS: Readonly<Record<ThreatType, string>> = {
  SOCIAL_ENGINEERING: 'Posible sitio engañoso (suplantación o phishing)',
  MALWARE: 'Posible sitio que instala programas dañinos',
  UNWANTED_SOFTWARE: 'Posible sitio que instala programas no deseados',
  POTENTIALLY_HARMFUL_APPLICATION: 'Posible aplicación dañina',
};

export const PROVIDER_NAME = 'Google Safe Browsing';

export interface DailyBudget {
  take(): boolean;
  secondsUntilReset(): number;
}

export type LinkResult = 'no_known_threats' | 'threat_detected' | 'error' | 'invalid';

export type CoreOutcome =
  | {
      kind: 'result';
      status: 200;
      linkResult: 'no_known_threats' | 'threat_detected';
      body: {
        result: 'no_known_threats' | 'threat_detected';
        label: string;
        threats: Array<{ type: ThreatType; label: string }>;
        normalized_url: string;
        disclaimer: string;
        provider: string;
        checked_at: string;
      };
    }
  | {
      kind: 'problem';
      status: 422 | 502 | 503 | 504;
      linkResult: 'invalid' | 'error';
      code: string;
      title: string;
      detail: string;
      extra: Record<string, unknown>;
      retryAfter?: number;
    };

export interface CoreDeps {
  provider: ThreatProvider;
  budget: DailyBudget;
  now: () => number;
}

function unavailable(status: 502 | 503 | 504, retryAfter?: number): CoreOutcome {
  return {
    kind: 'problem',
    status,
    linkResult: 'error',
    code: 'link-check-unavailable',
    title: 'No se pudo verificar',
    detail: DISCLAIMERS.error,
    extra: {
      result: 'error',
      disclaimer: DISCLAIMERS.error,
      ...(retryAfter === undefined ? {} : { retry_after_seconds: retryAfter }),
    },
    ...(retryAfter === undefined ? {} : { retryAfter }),
  };
}

/** `url` ya es un texto (el servidor revisó la forma del cuerpo). */
export async function checkLinkCore(url: string, deps: CoreDeps): Promise<CoreOutcome> {
  const validation = validateLink(url);
  if (!validation.ok) {
    const detail = REJECTION_DETAIL[validation.reason];
    return {
      kind: 'problem',
      status: 422,
      linkResult: 'invalid',
      code: 'link-invalid',
      title: 'Enlace no válido',
      detail,
      extra: { errors: [{ pointer: '/url', detail, code: validation.reason }] },
    };
  }

  if (!deps.budget.take()) return unavailable(503, deps.budget.secondsUntilReset());

  let threats: ThreatType[];
  try {
    threats = await deps.provider.check(validation.normalized);
  } catch (error) {
    if (error instanceof ProviderError) {
      if (error.failure === 'timeout') return unavailable(504);
      if (error.failure === 'invalid-response') return unavailable(502);
      return unavailable(503, error.retryAfter ?? 30);
    }
    // Cualquier otra cosa también es error, nunca "seguro".
    return unavailable(503, 30);
  }

  const detected = threats.length > 0;
  return {
    kind: 'result',
    status: 200,
    linkResult: detected ? 'threat_detected' : 'no_known_threats',
    body: {
      result: detected ? 'threat_detected' : 'no_known_threats',
      label: detected ? 'Amenaza detectada' : 'Sin amenazas conocidas',
      threats: threats.map((type) => ({ type, label: THREAT_LABELS[type] })),
      normalized_url: validation.normalized,
      disclaimer: detected ? DISCLAIMERS.threat : DISCLAIMERS.noThreats,
      provider: PROVIDER_NAME,
      checked_at: new Date(deps.now()).toISOString(),
    },
  };
}
