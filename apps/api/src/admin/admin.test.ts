/**
 * Panel de administración (RF-37, AC-7.1, AC-7.2) contra PostgreSQL REAL (`contigo_test`).
 * Sin TEST_DATABASE_URL se omiten.
 *
 * AC-7.1 Solo administradores con sesión y rol acceden (401/403 para los demás); TOTP obligatorio;
 *        cada cambio queda en la bitácora.
 * AC-7.2 Un cambio publicado llega al cliente con el MISMO esquema y lo verifica el código real del
 *        cliente (`core/content/verify.ts` y `content-manifest.ts`).
 */
import { createHash, createPublicKey, verify, type KeyObject, type webcrypto } from 'node:crypto';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.ts';
import { readConfig } from '../config.ts';
import { migrate } from '../db/migrate.ts';
import { createPool, type Pool } from '../db/pool.ts';
import { createSimulatedProvider } from '../links/provider.ts';
import { createAdmin, type NewAdmin } from './admins.ts';
import { parseAdminKey } from './keys.ts';
import { formatsFromClient, seedContent } from './seed.ts';
import { CONTENT_SIGNATURE_CONTEXT, newSigningKeyPair, parseSigningKey } from './signing.ts';
import { hotp, stepAt } from './totp.ts';
import type { SeedManifest } from './seed.ts';

// Código REAL del cliente. Rutas absolutas en variables: no se compila con la configuración de la API.
const web = (path: string) => join(import.meta.dirname, '../../../web/src', path);
type ClientKey = webcrypto.CryptoKey;
const { BASELINE_CONTENT } = (await import(web('content/baseline.ts'))) as { BASELINE_CONTENT: SeedManifest };
const { FREE_FORMAT_OPTIONS, PAID_FORMATS } = (await import(web('content/formats.ts'))) as {
  FREE_FORMAT_OPTIONS: Array<{ style: string; label: string; detail: string }>;
  PAID_FORMATS: Array<{ key: string; style: string; label: string; detail: string; price: number }>;
};
const { collectManifestIssues } = (await import(web('core/storage/content-manifest.ts'))) as {
  collectManifestIssues: (value: unknown) => string[];
};
const { importContentPublicKey, verifyContentPackage } = (await import(web('core/content/verify.ts'))) as {
  importContentPublicKey: (raw: Uint8Array) => Promise<ClientKey>;
  verifyContentPackage: (
    parts: { descriptorBytes: Uint8Array; signature: Uint8Array; packageBytes: Uint8Array },
    keys: ClientKey[],
  ) => Promise<{ ok: true; manifest: unknown } | { ok: false }>;
};

const url = process.env.TEST_DATABASE_URL;
const enabled = url !== undefined && url !== '' && new URL(url).pathname === '/contigo_test';
if (!enabled) console.warn('Pruebas del panel omitidas: falta TEST_DATABASE_URL apuntando a contigo_test.');

const ORIGIN = 'http://127.0.0.1:8787';

describe('panel sin configurar', () => {
  it('sin ADMIN_KEY ni base, el panel responde 503 y el contenido 404 (la app sigue igual)', async () => {
    const app = buildApp({ config: readConfig({}), provider: createSimulatedProvider() });
    expect((await app.inject({ method: 'GET', url: '/admin' })).statusCode).toBe(503);
    expect((await app.inject({ method: 'GET', url: '/admin/v1/me' })).statusCode).toBe(503);
    expect((await app.inject({ method: 'GET', url: '/v1/content/latest' })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
    await app.close();
  });
});

describe.skipIf(!enabled)('panel con PostgreSQL real', () => {
  let pool: Pool;
  let app: ReturnType<typeof buildApp>;
  let owner: NewAdmin;
  let editor: NewAdmin;
  const keys = parseAdminKey('llave-del-panel-de-pruebas-de-32-caracteres!');
  const pair = newSigningKeyPair();
  let ip = 0;
  const nextIp = () => {
    ip += 1;
    return `10.30.0.${ip}`;
  };

  const onPublished = vi.fn();

  beforeAll(async () => {
    if (keys === null) throw new Error('llaves');
    pool = createPool(url as string);
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE');
    await pool.query('CREATE SCHEMA public');
    await migrate(pool);
    app = buildApp({
      config: readConfig({}),
      provider: createSimulatedProvider(),
      admin: { pool, keys, signingKey: parseSigningKey(pair.privateKeyBase64), origins: [ORIGIN], totpRequired: true, onPublished },
      contentPool: pool,
    });
    owner = await createAdmin(pool, keys, 'Duena@Ejemplo.org', 'owner');
    editor = await createAdmin(pool, keys, 'editora@ejemplo.org', 'editor');
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  async function csrf(remoteAddress: string) {
    const res = await app.inject({ method: 'GET', url: '/admin/v1/auth/csrf', remoteAddress });
    const raw = String(res.headers['set-cookie']);
    return { cookie: raw.split(';')[0] as string, token: res.json().csrf_token as string };
  }

  /** Inicia sesión y devuelve las cookies de sesión y CSRF para las siguientes peticiones. */
  async function login(admin: NewAdmin, options: { code?: string; password?: string; remoteAddress?: string } = {}) {
    const remoteAddress = options.remoteAddress ?? nextIp();
    const token = await csrf(remoteAddress);
    const code = options.code ?? hotp(admin.totpSecret, stepAt(Date.now()));
    const res = await app.inject({
      method: 'POST',
      url: '/admin/v1/auth/login',
      remoteAddress,
      headers: { origin: ORIGIN, cookie: token.cookie, 'x-csrf-token': token.token },
      payload: { email: admin.email, password: options.password ?? admin.password, totp: code },
    });
    const session = String(res.headers['set-cookie'] ?? '').split(';')[0] ?? '';
    const headers = { origin: ORIGIN, cookie: `${session}; ${token.cookie}`, 'x-csrf-token': token.token };
    if (res.statusCode === 200) sessions.set(admin.email, headers);
    return { res, headers };
  }

  // Un código TOTP no sirve dos veces (por diseño): cada persona inicia sesión una vez y la reutiliza.
  const sessions = new Map<string, { origin: string; cookie: string; 'x-csrf-token': string }>();
  async function signedIn(admin: NewAdmin) {
    const cached = sessions.get(admin.email);
    if (cached !== undefined) return { headers: cached };
    const result = await login(admin);
    expect(result.res.statusCode).toBe(200);
    return result;
  }

  describe('acceso (AC-7.1)', () => {
    it('inicio de sesión sin CSRF: 403', async () => {
      const res = await app.inject({
        method: 'POST',
        url: '/admin/v1/auth/login',
        headers: { origin: ORIGIN },
        payload: { email: owner.email, password: owner.password, totp: '000000' },
      });
      expect(res.statusCode).toBe(403);
    });

    it('con correo, contraseña y TOTP correctos entra; la cookie es HttpOnly, Secure, Strict y de /admin', async () => {
      const { res } = await login(owner);
      expect(res.statusCode).toBe(200);
      expect(res.json().admin).toEqual({ email: 'duena@ejemplo.org', role: 'owner' });
      const cookie = String(res.headers['set-cookie']);
      for (const part of ['__Secure-contigo_adm=', 'HttpOnly', 'Secure', 'SameSite=Strict', 'Path=/admin']) expect(cookie).toContain(part);
    });

    it('el mismo código TOTP no sirve dos veces', async () => {
      const replay = await createAdmin(pool, keys as NonNullable<typeof keys>, 'repeticion@ejemplo.org', 'editor');
      const code = hotp(replay.totpSecret, stepAt(Date.now()));
      expect((await login(replay, { code })).res.statusCode).toBe(200);
      expect((await login(replay, { code })).res.statusCode).toBe(401);
    });

    it('TOTP incorrecto, contraseña incorrecta y correo inexistente dan el mismo error', async () => {
      const badCode = await login(owner, { code: '000000' });
      const badPassword = await login(owner, { password: 'contraseña-incorrecta-1' });
      const unknown = await login({ ...owner, email: 'nadie@ejemplo.org' });
      for (const res of [badCode.res, badPassword.res, unknown.res]) {
        expect(res.statusCode).toBe(401);
        expect(res.json().code).toBe('invalid-credentials');
      }
    });

    it('5 fallos bloquean el correo en la base: el sexto intento da 429 aunque cambie la IP', async () => {
      const target = { ...editor, email: 'bloqueo@ejemplo.org' };
      for (let i = 0; i < 5; i += 1) expect((await login(target, { code: '000000' })).res.statusCode).toBe(401);
      const blocked = await login(target, { code: '000000' });
      expect(blocked.res.statusCode).toBe(429);
      const { rows } = await pool.query("SELECT count(*)::int AS n FROM login_throttle WHERE scope = 'admin_email' AND locked_until > now()");
      expect(rows[0].n).toBeGreaterThanOrEqual(1);
    });

    it('sin sesión: 401. Editor sin permiso para publicar o leer la bitácora: 403', async () => {
      expect((await app.inject({ method: 'GET', url: '/admin/v1/me' })).statusCode).toBe(401);
      const { headers } = await signedIn(editor);
      expect((await app.inject({ method: 'POST', url: '/admin/v1/content/publish', headers, payload: {} })).statusCode).toBe(403);
      expect((await app.inject({ method: 'GET', url: '/admin/v1/audit-log', headers })).statusCode).toBe(403);
    });

    it('con TOTP obligatorio, sin código no entra aunque la contraseña sea correcta', async () => {
      const admin = await createAdmin(pool, keys as NonNullable<typeof keys>, 'sin-codigo@ejemplo.org', 'editor');
      const remoteAddress = nextIp();
      const token = await csrf(remoteAddress);
      const res = await app.inject({
        method: 'POST',
        url: '/admin/v1/auth/login',
        remoteAddress,
        headers: { origin: ORIGIN, cookie: token.cookie, 'x-csrf-token': token.token },
        payload: { email: admin.email, password: admin.password },
      });
      expect(res.statusCode).toBe(401);
      expect((await app.inject({ method: 'GET', url: '/admin/v1/auth/config' })).json()).toEqual({ totp_required: true });
    });

    it('con ADMIN_TOTP_REQUIRED=false (decisión temporal) basta la contraseña; una incorrecta sigue fallando', async () => {
      const relaxed = buildApp({
        config: readConfig({}),
        provider: createSimulatedProvider(),
        admin: { pool, keys: keys as NonNullable<typeof keys>, signingKey: null, origins: [ORIGIN], totpRequired: false },
      });
      const admin = await createAdmin(pool, keys as NonNullable<typeof keys>, 'solo-contrasena@ejemplo.org', 'editor');
      const enter = async (password: string) => {
        const remoteAddress = nextIp();
        const res = await relaxed.inject({ method: 'GET', url: '/admin/v1/auth/csrf', remoteAddress });
        const cookie = String(res.headers['set-cookie']).split(';')[0] as string;
        return relaxed.inject({
          method: 'POST',
          url: '/admin/v1/auth/login',
          remoteAddress,
          headers: { origin: ORIGIN, cookie, 'x-csrf-token': res.json().csrf_token },
          payload: { email: admin.email, password },
        });
      };
      expect((await relaxed.inject({ method: 'GET', url: '/admin/v1/auth/config' })).json()).toEqual({ totp_required: false });
      expect((await enter('contraseña-incorrecta-1')).statusCode).toBe(401);
      expect((await enter(admin.password)).statusCode).toBe(200);
      expect(readConfig({ ADMIN_TOTP_REQUIRED: 'false' }).adminTotpRequired).toBe(false);
      expect(readConfig({ ADMIN_TOTP_REQUIRED: 'no' }).adminTotpRequired).toBe(true);
      expect(readConfig({}).adminTotpRequired).toBe(true);
      await relaxed.close();
    });

    it('una escritura sin token CSRF se rechaza aunque haya sesión', async () => {
      const { headers } = await signedIn(editor);
      const res = await app.inject({
        method: 'PUT',
        url: '/admin/v1/content/help/l9',
        headers: { origin: ORIGIN, cookie: headers.cookie },
        payload: { name: 'X', phone: '123', position: 9, status: 'draft' },
      });
      expect(res.statusCode).toBe(403);
    });

    it('la página del panel lleva su propia CSP estricta', async () => {
      const res = await app.inject({ method: 'GET', url: '/admin' });
      expect(res.statusCode).toBe(200);
      expect(String(res.headers['content-security-policy'])).toContain("script-src 'self'");
      expect(String(res.headers['content-security-policy'])).toContain("frame-ancestors 'none'");
    });
  });

  describe('contenido y publicación (AC-7.2)', () => {
    it('siembra el contenido base sin duplicar si se corre dos veces', async () => {
      const formats = formatsFromClient(FREE_FORMAT_OPTIONS, PAID_FORMATS);
      const first = await seedContent(pool, BASELINE_CONTENT, formats);
      expect(first).toEqual({ guides: true, help: BASELINE_CONTENT.helpDirectory.length, modules: BASELINE_CONTENT.modules.length, formats: 6 });
      expect(await seedContent(pool, BASELINE_CONTENT, formats)).toEqual({ guides: false, help: 0, modules: 0, formats: 0 });
    });

    it('rechaza una línea sin ningún canal o con fuente sin fecha (D-18)', async () => {
      const { headers } = await signedIn(editor);
      const res = await app.inject({
        method: 'PUT',
        url: '/admin/v1/content/help/l9',
        headers,
        payload: { name: 'Sin canal', source: 'Sitio oficial', position: 9, status: 'draft' },
      });
      expect(res.statusCode).toBe(422);
      expect(res.json().problems.join(' ')).toMatch(/canal/);
      expect(res.json().problems.join(' ')).toMatch(/fuente y fecha/);
    });

    it('la editora cambia una línea y queda en la bitácora con su correo', async () => {
      const { headers } = await signedIn(editor);
      const key = BASELINE_CONTENT.helpDirectory[0]?.key as string;
      const res = await app.inject({
        method: 'PUT',
        url: `/admin/v1/content/help/${key}`,
        headers,
        payload: {
          name: 'Línea editada desde el panel',
          phone: '55 1234 5678',
          source: 'Sitio oficial de la institución',
          last_verified_at: '2026-11-19',
          position: 0,
          status: 'published',
        },
      });
      expect(res.statusCode).toBe(204);
      const { rows } = await pool.query(
        "SELECT admin_email, action, entity_key FROM audit_log WHERE action = 'help.save' ORDER BY id DESC LIMIT 1",
      );
      expect(rows[0]).toEqual({ admin_email: 'editora@ejemplo.org', action: 'help.save', entity_key: key });
    });

    it('guarda un módulo entero y lo devuelve igual', async () => {
      const { headers } = await signedIn(editor);
      const list = await app.inject({ method: 'GET', url: '/admin/v1/content/modules', headers });
      const module = list.json().items[0];
      module.title = 'Tema editado desde el panel';
      const { key, ...body } = module;
      const res = await app.inject({ method: 'PUT', url: `/admin/v1/content/modules/${key}`, headers, payload: body });
      expect(res.statusCode).toBe(204);
      const again = await app.inject({ method: 'GET', url: '/admin/v1/content/modules', headers });
      expect(again.json().items[0].title).toBe('Tema editado desde el panel');
      expect(again.json().items[0].lessons.length).toBe(module.lessons.length);
    });

    it('la dueña publica; el cliente verifica firma y huella con su código real y el esquema es válido', async () => {
      const { headers } = await signedIn(owner);
      const published = await app.inject({ method: 'POST', url: '/admin/v1/content/publish', headers, payload: { notes: 'prueba' } });
      expect(published.statusCode).toBe(201);
      expect(published.json().version).toBe(2);
      // Contenido nuevo → avisos push (RF-17, D-08).
      expect(onPublished).toHaveBeenCalledTimes(1);

      const latest = (await app.inject({ method: 'GET', url: '/v1/content/latest' })).json();
      expect(latest.version).toBe(2);
      const descriptor = Buffer.from(latest.descriptor, 'base64');
      const signature = Buffer.from(latest.signature, 'base64');
      const pkg = await app.inject({ method: 'GET', url: '/v1/content/package/2' });
      expect(pkg.statusCode).toBe(200);
      expect(String(pkg.headers['cache-control'])).toContain('immutable');
      const packageBytes = pkg.rawPayload;

      // Firma con node:crypto…
      const publicKey = createPublicKey(parseSigningKey(pair.privateKeyBase64) as KeyObject);
      expect(
        verify('sha256', Buffer.concat([Buffer.from(CONTENT_SIGNATURE_CONTEXT), descriptor]), { key: publicKey, dsaEncoding: 'ieee-p1363' }, signature),
      ).toBe(true);
      expect(JSON.parse(descriptor.toString()).sha256).toBe(createHash('sha256').update(packageBytes).digest('hex'));

      // …y con el MISMO código que usa la app.
      const clientKey = await importContentPublicKey(Buffer.from(pair.publicKeyBase64, 'base64'));
      const verified = await verifyContentPackage(
        { descriptorBytes: descriptor, signature, packageBytes },
        [clientKey],
      );
      expect(verified.ok).toBe(true);
      if (!verified.ok) return;
      expect(collectManifestIssues(verified.manifest)).toEqual([]);
      const manifest = verified.manifest as typeof BASELINE_CONTENT;
      expect(manifest.helpDirectory[0]?.name).toBe('Línea editada desde el panel');
      expect(manifest.helpDirectory[0]?.source).toBe('Sitio oficial de la institución');
      expect(manifest.modules[0]?.title).toBe('Tema editado desde el panel');
      expect(manifest.guides.length).toBe(BASELINE_CONTENT.guides.length);
      // Las rutas del cliente (`/e1/N/L`) usan la posición: debe ser la misma que la del contenido base.
      expect(manifest.modules.map((module) => module.position)).toEqual(BASELINE_CONTENT.modules.map((module) => module.position));
      expect(manifest.modules.map((module) => module.lessons.map((lesson) => lesson.position))).toEqual(
        BASELINE_CONTENT.modules.map((module) => module.lessons.map((lesson) => lesson.position)),
      );

      // Un paquete alterado no pasa la verificación del cliente.
      const tampered = Buffer.from(packageBytes);
      tampered[10] = (tampered[10] as number) ^ 1;
      expect((await verifyContentPackage({ descriptorBytes: descriptor, signature, packageBytes: tampered }, [clientKey])).ok).toBe(false);

      const log = await app.inject({ method: 'GET', url: '/admin/v1/audit-log', headers });
      expect(log.statusCode).toBe(200);
      expect(log.json().items.some((item: { action: string }) => item.action === 'release.publish')).toBe(true);
    });

    it('no publica si quedaría sin líneas de ayuda', async () => {
      await pool.query("UPDATE content_help_entries SET status = 'archived'");
      const { headers } = await signedIn(owner);
      const before = onPublished.mock.calls.length;
      const res = await app.inject({ method: 'POST', url: '/admin/v1/content/publish', headers, payload: {} });
      expect(res.statusCode).toBe(422);
      expect(res.json().code).toBe('publish-blocked');
      // Sin versión nueva no se avisa a nadie.
      expect(onPublished.mock.calls.length).toBe(before);
      await pool.query("UPDATE content_help_entries SET status = 'published'");
    });

    it('las versiones publicadas no se pueden cambiar ni borrar (RNF: historial)', async () => {
      await expect(pool.query("UPDATE content_releases SET notes = 'x'")).rejects.toMatchObject({ code: '23001' });
      await expect(pool.query('DELETE FROM content_releases')).rejects.toMatchObject({ code: '23001' });
    });
  });
});
