/**
 * Configuración por variables de entorno (`links-check.md` §9; `backend-skeleton.md`).
 * La llave de Google solo llega por `SAFE_BROWSING_API_KEY`: nunca en el código ni en el repositorio.
 * Sin llave el servicio ARRANCA (RNF-7): `/health` responde y el verificador responde 503.
 */

export interface ApiConfig {
  readonly host: string;
  readonly port: number;
  readonly version: string;
  readonly safeBrowsingApiKey: string | null;
  readonly safeBrowsingEndpoint: string;
  readonly safeBrowsingClientId: string;
  readonly safeBrowsingTimeoutMs: number;
  readonly dailyBudget: number;
  readonly corsAllowedOrigins: readonly string[];
  /**
   * Confiar en `X-Forwarded-For` solo detrás de un proxy propio configurado.
   * `'loopback'`: solo si la petición llega desde la propia computadora (127.0.0.0/8, ::1), como
   * el proxy de `vite preview` (Fase 4, paso 3). Así nadie de fuera puede falsear su IP.
   * `1` (`TRUST_PROXY=true`): confía SOLO en el último salto, el proxy propio. Antes `true` hacía
   * confiar en toda la cadena, y el cliente podía inventar la IP de la izquierda (revisión S4-1).
   */
  readonly trustProxy: false | 'loopback' | 1;
  /** Proveedor simulado en lugar de Google (desarrollo, D-12). */
  readonly simulator: boolean;
  /** PostgreSQL. `null`: la API funciona sin base (el verificador no la necesita). Lleva contraseña: no se registra. */
  readonly databaseUrl: string | null;
  /** Llave de tokens de cuenta (`AUTH_TOKEN_KEY`, ≥32 caracteres). `null`: las rutas de cuenta responden 503. */
  readonly authTokenKey: string | null;
  /** Llave del panel (`ADMIN_KEY`, ≥32 caracteres). `null`: el panel responde 503. */
  readonly adminKey: string | null;
  /** Llave privada de firma del contenido (`CONTENT_SIGNING_KEY`, PKCS#8 en Base64). `null`: no se publica. */
  readonly contentSigningKey: string | null;
  /** Orígenes desde los que se usa el panel. */
  readonly adminOrigins: readonly string[];
}

const GOOGLE_V4_ENDPOINT = 'https://safebrowsing.googleapis.com/v4/threatMatches:find';

function positiveInt(value: string | undefined, fallback: number, name: string): number {
  if (value === undefined || value === '') return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`Configuración inválida: ${name}`);
  return parsed;
}

export function readConfig(env: Readonly<Record<string, string | undefined>>, argv: readonly string[] = []): ApiConfig {
  const key = env.SAFE_BROWSING_API_KEY?.trim();
  return {
    // Solo la propia computadora por defecto (D-17: servidor local).
    host: env.HOST ?? '127.0.0.1',
    port: positiveInt(env.PORT, 8787, 'PORT'),
    version: '0.1.0',
    safeBrowsingApiKey: key === undefined || key === '' ? null : key,
    safeBrowsingEndpoint: env.SAFE_BROWSING_ENDPOINT ?? GOOGLE_V4_ENDPOINT,
    safeBrowsingClientId: env.SAFE_BROWSING_CLIENT_ID ?? 'contigo-backend',
    safeBrowsingTimeoutMs: positiveInt(env.SAFE_BROWSING_TIMEOUT_MS, 4000, 'SAFE_BROWSING_TIMEOUT_MS'),
    dailyBudget: positiveInt(env.LINKS_CHECK_DAILY_BUDGET, 5000, 'LINKS_CHECK_DAILY_BUDGET'),
    corsAllowedOrigins: (env.CORS_ALLOWED_ORIGINS ?? 'http://localhost:4173,http://localhost:5173')
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ''),
    trustProxy: env.TRUST_PROXY === 'true' ? 1 : env.TRUST_PROXY === 'loopback' ? 'loopback' : false,
    simulator: argv.includes('--simulator') || env.SAFE_BROWSING_SIMULATOR === 'true',
    databaseUrl: env.DATABASE_URL === undefined || env.DATABASE_URL.trim() === '' ? null : env.DATABASE_URL.trim(),
    authTokenKey: env.AUTH_TOKEN_KEY === undefined || env.AUTH_TOKEN_KEY.trim() === '' ? null : env.AUTH_TOKEN_KEY.trim(),
    adminKey: env.ADMIN_KEY === undefined || env.ADMIN_KEY.trim() === '' ? null : env.ADMIN_KEY.trim(),
    contentSigningKey:
      env.CONTENT_SIGNING_KEY === undefined || env.CONTENT_SIGNING_KEY.trim() === '' ? null : env.CONTENT_SIGNING_KEY.trim(),
    adminOrigins: (env.ADMIN_ORIGINS ?? 'http://127.0.0.1:8787,http://localhost:8787')
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin !== ''),
  };
}
