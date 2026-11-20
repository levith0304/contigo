/**
 * Pruebas unitarias de tokens y contraseñas (sin base de datos).
 * RF-29, RF-30, RNF-5: hash Argon2id, JWT de 15 min, refresh y CSRF sin texto plano.
 */
import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword, PASSWORD_MIN } from './password.ts';
import {
  ACCESS_TTL_SECONDS,
  csrfTokenFor,
  csrfTokenMatches,
  hashRefreshToken,
  newRefreshToken,
  parseAuthKey,
  signAccessToken,
  verifyAccessToken,
} from './tokens.ts';

const KEY = Buffer.from('k'.repeat(40));
const NOW = Date.UTC(2026, 10, 19, 12, 0, 0);

describe('contraseñas (Argon2id)', () => {
  it('guarda un hash PHC-like con parámetros y nunca la contraseña', async () => {
    const stored = await hashPassword('contraseña-de-prueba-1');
    expect(stored.startsWith('$argon2id$m=19456,t=2,p=1$')).toBe(true);
    expect(stored).not.toContain('contraseña-de-prueba-1');
  });

  it('verifica la contraseña correcta y rechaza la incorrecta', async () => {
    const stored = await hashPassword('contraseña-de-prueba-1');
    expect(await verifyPassword('contraseña-de-prueba-1', stored)).toBe(true);
    expect(await verifyPassword('contraseña-de-prueba-2', stored)).toBe(false);
  });

  it('usa una sal distinta en cada hash', async () => {
    const a = await hashPassword('misma-contraseña-x');
    const b = await hashPassword('misma-contraseña-x');
    expect(a).not.toBe(b);
  });

  it('con correo inexistente (stored null) responde false sin lanzar', async () => {
    expect(await verifyPassword('cualquiera-de-diez', null)).toBe(false);
  });

  it('un hash mal formado no verifica', async () => {
    expect(await verifyPassword('contraseña-de-prueba-1', 'texto-cualquiera-largo')).toBe(false);
  });

  it('la mínima es 10 caracteres', () => {
    expect(PASSWORD_MIN).toBe(10);
  });
});

describe('token de acceso (JWT HS256, 15 min)', () => {
  it('acepta un token recién emitido y devuelve el id de la usuaria', () => {
    const token = signAccessToken(KEY, 'user-1', NOW);
    expect(verifyAccessToken(KEY, token, NOW + 1000)).toBe('user-1');
  });

  it('caduca a los 15 minutos', () => {
    const token = signAccessToken(KEY, 'user-1', NOW);
    expect(verifyAccessToken(KEY, token, NOW + (ACCESS_TTL_SECONDS - 1) * 1000)).toBe('user-1');
    expect(verifyAccessToken(KEY, token, NOW + ACCESS_TTL_SECONDS * 1000)).toBeNull();
  });

  it('rechaza una firma con otra llave', () => {
    const token = signAccessToken(KEY, 'user-1', NOW);
    expect(verifyAccessToken(Buffer.from('o'.repeat(40)), token, NOW)).toBeNull();
  });

  it('rechaza un payload alterado (p. ej. otra usuaria)', () => {
    const [header, , signature] = signAccessToken(KEY, 'user-1', NOW).split('.') as [string, string, string];
    const forged = Buffer.from(JSON.stringify({ sub: 'user-2', aud: 'contigo-user', iss: 'contigo-api', iat: 1, exp: 9999999999 })).toString('base64url');
    expect(verifyAccessToken(KEY, `${header}.${forged}.${signature}`, NOW)).toBeNull();
  });

  it('rechaza alg distinto de HS256 ("none") y otra audiencia', () => {
    const payload = Buffer.from(JSON.stringify({ sub: 'u', aud: 'contigo-user', iss: 'contigo-api', iat: 1, exp: 9999999999 })).toString('base64url');
    const none = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${payload}.`;
    expect(verifyAccessToken(KEY, none, NOW)).toBeNull();
    const otherAud = Buffer.from(JSON.stringify({ sub: 'u', aud: 'contigo-admin', iss: 'contigo-api', iat: 1, exp: 9999999999 })).toString('base64url');
    const head = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url');
    const sig = signAccessToken(KEY, 'u', NOW).split('.')[2];
    expect(verifyAccessToken(KEY, `${head}.${otherAud}.${sig}`, NOW)).toBeNull();
  });

  it('rechaza basura', () => {
    expect(verifyAccessToken(KEY, 'no-es-un-jwt', NOW)).toBeNull();
    expect(verifyAccessToken(KEY, '', NOW)).toBeNull();
  });
});

describe('refresh token y CSRF', () => {
  it('el refresh token tiene 256 bits y solo se guarda su SHA-256 (32 bytes)', () => {
    const { token, hash } = newRefreshToken();
    expect(Buffer.from(token, 'base64url').length).toBe(32);
    expect(hash.length).toBe(32);
    expect(hash.equals(hashRefreshToken(token))).toBe(true);
    expect(hash.toString('utf8')).not.toContain(token);
  });

  it('el token CSRF solo vale con su cookie y su llave', () => {
    const cookie = 'valor-de-cookie-aleatorio';
    const token = csrfTokenFor(KEY, cookie);
    expect(csrfTokenMatches(KEY, cookie, token)).toBe(true);
    expect(csrfTokenMatches(KEY, 'otra-cookie', token)).toBe(false);
    expect(csrfTokenMatches(Buffer.from('o'.repeat(40)), cookie, token)).toBe(false);
    expect(csrfTokenMatches(KEY, cookie, '')).toBe(false);
  });
});

describe('AUTH_TOKEN_KEY', () => {
  it('vacía significa sin cuentas (null)', () => {
    expect(parseAuthKey(undefined)).toBeNull();
    expect(parseAuthKey('   ')).toBeNull();
  });
  it('menos de 32 caracteres se rechaza al arrancar', () => {
    expect(() => parseAuthKey('corta')).toThrow(/AUTH_TOKEN_KEY/);
  });
});
