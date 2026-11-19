/**
 * Política única de Trusted Types `contigo` (CSP: `trusted-types contigo`, SEC-13, T-30).
 * Solo autoriza URLs de script conocidas. No crea HTML: la app nunca inyecta HTML.
 */
interface TrustedTypePolicyLike {
  createScriptURL(input: string): unknown;
}
interface TrustedTypesFactoryLike {
  createPolicy(name: string, rules: { createScriptURL: (input: string) => string }): TrustedTypePolicyLike;
}

const ALLOWED_SCRIPT_URLS: ReadonlySet<string> = new Set(['/sw.js']);

let policy: TrustedTypePolicyLike | null | undefined;

function getPolicy(): TrustedTypePolicyLike | null {
  if (policy !== undefined) return policy;
  const factory = (globalThis as { trustedTypes?: TrustedTypesFactoryLike }).trustedTypes;
  policy =
    factory?.createPolicy('contigo', {
      createScriptURL(input) {
        if (ALLOWED_SCRIPT_URLS.has(input)) return input;
        throw new TypeError('URL de script no permitida');
      },
    }) ?? null;
  return policy;
}

/**
 * Crea la política al arrancar, antes que cualquier otro script. La CSP solo permite UNA
 * política `contigo`: si un script inyectado la creara primero, bloquearía el registro del SW.
 */
export function initTrustedTypes(): void {
  getPolicy();
}

/** Devuelve un TrustedScriptURL donde existe Trusted Types; si no, la URL ya validada. */
export function trustedScriptUrl(url: string): string {
  if (!ALLOWED_SCRIPT_URLS.has(url)) throw new TypeError('URL de script no permitida');
  const p = getPolicy();
  return (p === null ? url : p.createScriptURL(url)) as string;
}
