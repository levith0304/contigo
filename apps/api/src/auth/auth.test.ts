/**
 * Pruebas de cuenta contra PostgreSQL REAL (`contigo_test`, `TEST_DATABASE_URL`). Recrean el esquema.
 * Sin TEST_DATABASE_URL se omiten (y lo dicen). Cubren RF-29, RF-30 y RNF-5 (Fase 6, primer corte).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.ts';
import { readConfig } from '../config.ts';
import { migrate } from '../db/migrate.ts';
import { createPool, type Pool } from '../db/pool.ts';
import { createSimulatedProvider } from '../links/provider.ts';
import { parseAuthKey } from './tokens.ts';

const url = process.env.TEST_DATABASE_URL;
const enabled = url !== undefined && url !== '' && new URL(url).pathname === '/contigo_test';
if (!enabled) console.warn('Pruebas de cuenta contra PostgreSQL omitidas: falta TEST_DATABASE_URL apuntando a contigo_test.');

const ORIGIN = 'http://localhost:4173';
const PASSWORD = 'contraseña-de-prueba-1';
const KEY_TEXT = 'llave-de-prueba-de-al-menos-32-caracteres!';

/** Valor de una cookie de la respuesta (Set-Cookie). */
function setCookie(res: { headers: Record<string, unknown> }, name: string): string | undefined {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
  for (const line of list as string[]) {
    if (line.startsWith(`${name}=`)) return line.slice(name.length + 1).split(';')[0];
  }
  return undefined;
}

/** Quita lo que cambia por petición (id y URL de instancia) para comparar errores. */
function errorShape(body: Record<string, unknown>): Record<string, unknown> {
  const { request_id: _r, instance: _i, ...rest } = body;
  return rest;
}

describe('cuentas sin base de datos', () => {
  it('sin pool ni llave, las rutas de cuenta responden 503 y la ayuda sigue (RNF-7)', async () => {
    const config = readConfig({});
    const app = buildApp({ config, provider: createSimulatedProvider(), auth: null });
    const register = await app.inject({ method: 'POST', url: '/v1/auth/register', payload: { email: 'a@b.co', password: PASSWORD }, headers: { origin: ORIGIN } });
    expect(register.statusCode).toBe(503);
    expect(register.json().code).toBe('auth-unavailable');
    const health = await app.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    await app.close();
  });
});

describe.skipIf(!enabled)('cuentas con PostgreSQL real (contigo_test)', () => {
  let pool: Pool;
  let app: ReturnType<typeof buildApp>;
  const key = parseAuthKey(KEY_TEXT) as Buffer;

  beforeAll(async () => {
    pool = createPool(url as string);
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE');
    await pool.query('CREATE SCHEMA public');
    await migrate(pool);
    app = buildApp({
      config: readConfig({ CORS_ALLOWED_ORIGINS: ORIGIN }),
      provider: createSimulatedProvider(),
      database: null,
      auth: { pool, key },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  async function register(email: string) {
    return app.inject({ method: 'POST', url: '/v1/auth/register', payload: { email, password: PASSWORD }, headers: { origin: ORIGIN } });
  }
  async function login(email: string, password = PASSWORD) {
    return app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email, password }, headers: { origin: ORIGIN } });
  }
  /** Token CSRF + cookie, como lo hace la app antes de refrescar o cerrar sesión. */
  async function csrf() {
    const res = await app.inject({ method: 'GET', url: '/v1/auth/csrf' });
    const cookieValue = setCookie(res, '__Host-contigo_csrf') as string;
    return { cookie: `__Host-contigo_csrf=${cookieValue}`, token: res.json().csrf_token as string };
  }

  it('registro: 201, sesión, cookie HttpOnly/Secure/SameSite=Strict y ningún secreto en el cuerpo', async () => {
    const res = await register('Ana.Prueba@Example.com');
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.user.email).toBe('ana.prueba@example.com');
    expect(body.token_type).toBe('Bearer');
    expect(body.expires_in).toBe(900);
    expect(body.message).toContain('creada');
    expect(JSON.stringify(body)).not.toContain(PASSWORD);
    const raw = res.headers['set-cookie'] as string;
    expect(raw).toContain('__Secure-contigo_rt=');
    expect(raw).toContain('HttpOnly');
    expect(raw).toContain('Secure');
    expect(raw).toContain('SameSite=Strict');
    expect(raw).toContain('Path=/v1/auth');
  });

  it('la base no guarda la contraseña ni el refresh token en claro', async () => {
    const refresh = setCookie(await login('ana.prueba@example.com'), '__Secure-contigo_rt') as string;
    const { rows: users } = await pool.query<{ password_hash: string; email: string }>('SELECT password_hash, email::text AS email FROM users');
    expect(users.length).toBe(1);
    expect(users[0]?.password_hash.startsWith('$argon2id$')).toBe(true);
    expect(users[0]?.password_hash).not.toContain(PASSWORD);
    const { rows: sessions } = await pool.query<{ token_hash: Buffer }>('SELECT token_hash FROM sessions');
    expect(sessions.length).toBeGreaterThan(0);
    for (const row of sessions) expect(row.token_hash.toString('utf8')).not.toContain(refresh);
  });

  it('correo duplicado (sin distinguir mayúsculas): 409 email-unavailable', async () => {
    const res = await register('ANA.prueba@example.com');
    expect(res.statusCode).toBe(409);
    expect(res.json().code).toBe('email-unavailable');
  });

  it('contraseña corta: 422 sin crear nada', async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { email: 'corta@example.com', password: 'corta-9' },
      headers: { origin: ORIGIN },
    });
    expect(res.statusCode).toBe(422);
    const { rows } = await pool.query("SELECT 1 FROM users WHERE email = 'corta@example.com'");
    expect(rows.length).toBe(0);
  });

  it('inicio de sesión correcto: 200 con token de acceso', async () => {
    const res = await login('ana.prueba@example.com');
    expect(res.statusCode).toBe(200);
    expect(res.json().user.email).toBe('ana.prueba@example.com');
  });

  it('error de credenciales idéntico para contraseña incorrecta y correo inexistente (RF-30)', async () => {
    await register('bruno@example.com');
    const wrongPassword = await login('bruno@example.com', 'otra-contraseña-mala');
    const unknown = await login('nadie@example.com');
    expect(wrongPassword.statusCode).toBe(401);
    expect(unknown.statusCode).toBe(401);
    expect(errorShape(wrongPassword.json())).toEqual(errorShape(unknown.json()));
    expect(wrongPassword.json().code).toBe('invalid-credentials');
  });

  it('límite de intentos por correo: el sexto intento responde 429 con Retry-After', async () => {
    await register('limite@example.com');
    for (let i = 0; i < 5; i += 1) {
      expect((await login('limite@example.com', 'mal-mal-mal-mal')).statusCode).toBe(401);
    }
    const blocked = await login('limite@example.com', 'mal-mal-mal-mal');
    expect(blocked.statusCode).toBe(429);
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('renovar sesión: exige cookie CSRF y cabecera; con ambas rota el refresh token', async () => {
    const login1 = await login('ana.prueba@example.com');
    const refresh1 = setCookie(login1, '__Secure-contigo_rt') as string;
    const token = await csrf();

    const noHeader = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      headers: { origin: ORIGIN, cookie: `__Secure-contigo_rt=${refresh1}; ${token.cookie}` },
    });
    expect(noHeader.statusCode).toBe(403);

    const ok = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      headers: { origin: ORIGIN, cookie: `__Secure-contigo_rt=${refresh1}; ${token.cookie}`, 'x-csrf-token': token.token },
    });
    expect(ok.statusCode).toBe(200);
    const refresh2 = setCookie(ok, '__Secure-contigo_rt') as string;
    expect(refresh2).not.toBe(refresh1);
  });

  it('reutilizar un refresh token ya rotado revoca toda la familia (401 session-revoked)', async () => {
    const first = await login('ana.prueba@example.com');
    const old = setCookie(first, '__Secure-contigo_rt') as string;
    const t1 = await csrf();
    const rotated = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      headers: { origin: ORIGIN, cookie: `__Secure-contigo_rt=${old}; ${t1.cookie}`, 'x-csrf-token': t1.token },
    });
    const fresh = setCookie(rotated, '__Secure-contigo_rt') as string;

    const t2 = await csrf();
    const reuse = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      headers: { origin: ORIGIN, cookie: `__Secure-contigo_rt=${old}; ${t2.cookie}`, 'x-csrf-token': t2.token },
    });
    expect(reuse.statusCode).toBe(401);
    expect(reuse.json().code).toBe('session-revoked');

    // El token nuevo de esa familia también quedó revocado.
    const t3 = await csrf();
    const after = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      headers: { origin: ORIGIN, cookie: `__Secure-contigo_rt=${fresh}; ${t3.cookie}`, 'x-csrf-token': t3.token },
    });
    expect(after.statusCode).toBe(401);
  });

  it('cerrar sesión: 204 y el refresh token deja de servir; es idempotente', async () => {
    const session = await login('bruno@example.com');
    const refresh = setCookie(session, '__Secure-contigo_rt') as string;
    const t = await csrf();
    const out = await app.inject({
      method: 'POST',
      url: '/v1/auth/logout',
      headers: { origin: ORIGIN, cookie: `__Secure-contigo_rt=${refresh}; ${t.cookie}`, 'x-csrf-token': t.token },
    });
    expect(out.statusCode).toBe(204);

    const t2 = await csrf();
    const again = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      headers: { origin: ORIGIN, cookie: `__Secure-contigo_rt=${refresh}; ${t2.cookie}`, 'x-csrf-token': t2.token },
    });
    expect(again.statusCode).toBe(401);

    const noSession = await app.inject({ method: 'POST', url: '/v1/auth/logout', headers: { origin: ORIGIN } });
    expect(noSession.statusCode).toBe(204);
  });

  it('origen no permitido: 403 aunque la cookie y el CSRF sean válidos', async () => {
    const session = await login('ana.prueba@example.com');
    const refresh = setCookie(session, '__Secure-contigo_rt') as string;
    const t = await csrf();
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/refresh',
      headers: { origin: 'https://malo.example', cookie: `__Secure-contigo_rt=${refresh}; ${t.cookie}`, 'x-csrf-token': t.token },
    });
    expect(res.statusCode).toBe(403);
  });

  it('GET /v1/me: con token de acceso devuelve datos mínimos; sin token o alterado, 401', async () => {
    const session = await login('ana.prueba@example.com');
    const access = session.json().access_token as string;
    const ok = await app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${access}` } });
    expect(ok.statusCode).toBe(200);
    expect(Object.keys(ok.json()).sort()).toEqual(['created_at', 'email', 'id']);

    const none = await app.inject({ method: 'GET', url: '/v1/me' });
    expect(none.statusCode).toBe(401);

    const tampered = await app.inject({ method: 'GET', url: '/v1/me', headers: { authorization: `Bearer ${access.slice(0, -2)}xx` } });
    expect(tampered.statusCode).toBe(401);
  });
});
