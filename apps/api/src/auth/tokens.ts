/**
 * Tokens de la cuenta (RF-30). Sin dependencias: HMAC-SHA256 con `node:crypto`.
 * - Token de acceso: JWT HS256 de 15 min (`openapi.yaml`, `aud=contigo-user`). Vive solo en memoria de la app.
 * - Refresh token: 256 bits aleatorios en cookie; en la base solo va su SHA-256 (RNF-5).
 * - Token CSRF: HMAC de un valor aleatorio que va en una cookie HttpOnly (patrón *signed double-submit*).
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const ACCESS_TTL_SECONDS = 900;
const AUDIENCE = 'contigo-user';
const ISSUER = 'contigo-api';

/** La llave se toma de `AUTH_TOKEN_KEY`: al menos 32 caracteres. Nunca en el código ni en el repositorio. */
export function parseAuthKey(value: string | undefined): Buffer | null {
  if (value === undefined || value.trim() === '') return null;
  const trimmed = value.trim();
  if (trimmed.length < 32) throw new Error('Configuración inválida: AUTH_TOKEN_KEY debe tener al menos 32 caracteres');
  return Buffer.from(trimmed, 'utf8');
}

const b64 = (input: Buffer | string): string => Buffer.from(input).toString('base64url');

export function signAccessToken(key: Buffer, userId: string, nowMs: number): string {
  const iat = Math.floor(nowMs / 1000);
  const header = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64(JSON.stringify({ sub: userId, aud: AUDIENCE, iss: ISSUER, iat, exp: iat + ACCESS_TTL_SECONDS }));
  const signature = createHmac('sha256', key).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${signature}`;
}

/** Devuelve el id de usuaria si el token es válido y no ha vencido; si no, `null`. */
export function verifyAccessToken(key: Buffer, token: string, nowMs: number): string | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts as [string, string, string];
  const expected = Buffer.from(createHmac('sha256', key).update(`${header}.${payload}`).digest('base64url'));
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const head = JSON.parse(Buffer.from(header, 'base64url').toString('utf8')) as { alg?: unknown };
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      sub?: unknown;
      aud?: unknown;
      iss?: unknown;
      exp?: unknown;
    };
    if (head.alg !== 'HS256') return null;
    if (claims.aud !== AUDIENCE || claims.iss !== ISSUER) return null;
    if (typeof claims.sub !== 'string' || typeof claims.exp !== 'number') return null;
    if (Math.floor(nowMs / 1000) >= claims.exp) return null;
    return claims.sub;
  } catch {
    return null;
  }
}

/** Refresh token nuevo: el valor que va en la cookie y su huella (lo único que se guarda). */
export function newRefreshToken(): { token: string; hash: Buffer } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashRefreshToken(token) };
}

export function hashRefreshToken(token: string): Buffer {
  return createHash('sha256').update(token, 'utf8').digest();
}

export function newCsrfCookieValue(): string {
  return randomBytes(32).toString('base64url');
}

export function csrfTokenFor(key: Buffer, cookieValue: string): string {
  return createHmac('sha256', key).update(`csrf|${cookieValue}`).digest('base64url');
}

export function csrfTokenMatches(key: Buffer, cookieValue: string, given: string): boolean {
  const expected = Buffer.from(csrfTokenFor(key, cookieValue));
  const value = Buffer.from(given);
  return value.length === expected.length && timingSafeEqual(value, expected);
}
