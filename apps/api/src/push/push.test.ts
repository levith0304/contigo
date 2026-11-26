/**
 * Avisos push (RF-17): firma VAPID, endpoints permitidos, rutas y envío. Sin red ni base real.
 */
import { createPublicKey, verify } from 'node:crypto';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.ts';
import { readConfig } from '../config.ts';
import { createSimulatedProvider } from '../links/provider.ts';
import { isPushEndpoint } from './endpoint.ts';
import type { PushDeps } from './routes.ts';
import { notifyAll } from './sender.ts';
import { createVapid, isVapidSubject, newVapidKeys } from './vapid.ts';

const FCM = 'https://fcm.googleapis.com/fcm/send/abc123';
const keys = newVapidKeys();

function fakePool(rows: { endpoint: string }[] = []) {
  const query = vi.fn(async (sql: string) => (sql.startsWith('SELECT') ? { rows } : { rows: [] }));
  return { pool: { query } as unknown as Pool, query };
}

describe('VAPID', () => {
  it('firma un JWT ES256 verificable con la llave pública, para el origen del endpoint', () => {
    const vapid = createVapid(keys.privateKey, 'https://contigo-3up.pages.dev', () => 1_800_000_000_000);
    expect(vapid.publicKey).toBe(keys.publicKey);
    expect(Buffer.from(vapid.publicKey, 'base64url')).toHaveLength(65);

    const header = vapid.authorization(FCM);
    const match = /^vapid t=([^,]+), k=(.+)$/.exec(header);
    expect(match?.[2]).toBe(keys.publicKey);
    const [h = '', p = '', s = ''] = (match?.[1] ?? '').split('.');
    const claims = JSON.parse(Buffer.from(p, 'base64url').toString()) as Record<string, unknown>;
    expect(claims).toEqual({ aud: 'https://fcm.googleapis.com', exp: 1_800_000_000 + 12 * 3600, sub: 'https://contigo-3up.pages.dev' });

    const raw = Buffer.from(keys.publicKey, 'base64url');
    const pub = createPublicKey({
      key: { kty: 'EC', crv: 'P-256', x: raw.subarray(1, 33).toString('base64url'), y: raw.subarray(33).toString('base64url') },
      format: 'jwk',
    });
    expect(verify('sha256', Buffer.from(`${h}.${p}`), { key: pub, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url'))).toBe(true);

    // Se reutiliza mientras le quede más de una hora.
    expect(vapid.authorization(`${FCM}/otro`)).toBe(header);
  });

  it('rechaza llaves y sujetos inválidos', () => {
    expect(() => createVapid('no-es-una-llave', 'https://x.test')).toThrow(/PUSH_VAPID_PRIVATE_KEY/);
    expect(() => createVapid(keys.privateKey, 'http://inseguro.test')).toThrow(/PUSH_VAPID_SUBJECT/);
    expect(isVapidSubject('mailto:equipo@ejemplo.org')).toBe(true);
    expect(isVapidSubject('equipo@ejemplo.org')).toBe(false);
  });
});

describe('endpoints de push', () => {
  it('acepta solo los servicios de push de los navegadores, por HTTPS', () => {
    for (const ok of [
      FCM,
      'https://updates.push.services.mozilla.com/wpush/v2/gAAA',
      'https://web.push.apple.com/QGx',
      'https://wns2-par02p.notify.windows.com/w/?token=AQ',
    ]) {
      expect(isPushEndpoint(ok)).toBe(true);
    }
    for (const bad of [
      'http://fcm.googleapis.com/fcm/send/a',
      'https://fcm.googleapis.com.evil.test/a',
      'https://evil.test/?fcm.googleapis.com',
      'https://user:pw@fcm.googleapis.com/a',
      'https://fcm.googleapis.com:8443/a',
      'https://169.254.169.254/latest',
      'no es una url',
      `https://fcm.googleapis.com/${'a'.repeat(1100)}`,
    ]) {
      expect(isPushEndpoint(bad)).toBe(false);
    }
  });
});

describe('rutas /v1/push', () => {
  const build = (push: PushDeps | null) =>
    buildApp({ config: readConfig({}), provider: createSimulatedProvider(), push });

  it('sin configuración responde 503 genérico', async () => {
    const app = build(null);
    const res = await app.inject({ method: 'GET', url: '/v1/push/key' });
    expect(res.statusCode).toBe(503);
    expect(res.headers['content-type']).toContain('application/problem+json');
    await app.close();
  });

  it('entrega la llave pública, guarda y borra suscripciones válidas', async () => {
    const { pool, query } = fakePool();
    const app = build({ pool, vapid: createVapid(keys.privateKey, 'https://x.test') });

    expect((await app.inject({ method: 'GET', url: '/v1/push/key' })).json()).toEqual({ public_key: keys.publicKey });
    expect((await app.inject({ method: 'POST', url: '/v1/push/subscriptions', payload: { endpoint: FCM } })).statusCode).toBe(201);
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('INSERT INTO push_subscriptions'), [FCM]);
    expect((await app.inject({ method: 'DELETE', url: '/v1/push/subscriptions', payload: { endpoint: FCM } })).statusCode).toBe(204);
    expect(query).toHaveBeenLastCalledWith(expect.stringContaining('DELETE FROM push_subscriptions'), [FCM]);
    await app.close();
  });

  it('un endpoint ajeno se rechaza sin repetirlo en el error ni tocar la base', async () => {
    const { pool, query } = fakePool();
    const app = build({ pool, vapid: createVapid(keys.privateKey, 'https://x.test') });
    const res = await app.inject({ method: 'POST', url: '/v1/push/subscriptions', payload: { endpoint: 'https://interno.test/secreto' } });
    expect(res.statusCode).toBe(400);
    expect(res.body).not.toContain('interno.test');
    expect((await app.inject({ method: 'POST', url: '/v1/push/subscriptions', payload: { endpoint: FCM, extra: 1 } })).statusCode).toBe(400);
    expect(query).not.toHaveBeenCalled();
    await app.close();
  });

  it('limita altas y bajas por red: 20 por hora', async () => {
    const { pool } = fakePool();
    const app = build({ pool, vapid: createVapid(keys.privateKey, 'https://x.test') });
    for (let i = 0; i < 20; i += 1) {
      expect((await app.inject({ method: 'POST', url: '/v1/push/subscriptions', payload: { endpoint: `${FCM}${i}` } })).statusCode).toBe(201);
    }
    const res = await app.inject({ method: 'POST', url: '/v1/push/subscriptions', payload: { endpoint: FCM } });
    expect(res.statusCode).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
    await app.close();
  });
});

describe('envío de avisos', () => {
  it('manda un push vacío con VAPID y TTL, y borra los endpoints que ya no existen', async () => {
    const endpoints = [`${FCM}/1`, `${FCM}/2`, `${FCM}/3`, `${FCM}/4`];
    const { pool, query } = fakePool(endpoints.map((endpoint) => ({ endpoint })));
    const statuses = new Map([
      [endpoints[0], 201],
      [endpoints[1], 410],
      [endpoints[2], 500],
    ]);
    const fetcher = vi.fn(async (url: string | URL, _init?: RequestInit) => {
      const status = statuses.get(String(url));
      if (status === undefined) throw new Error('red caída');
      return new Response(null, { status });
    });
    const report = await notifyAll(pool, createVapid(keys.privateKey, 'https://x.test'), fetcher as unknown as typeof fetch);

    expect(report).toEqual({ sent: 1, removed: 1, failed: 2 });
    const init = fetcher.mock.calls[0]?.[1];
    const headers = new Headers(init?.headers);
    expect(init?.method).toBe('POST');
    expect(init?.body).toBeUndefined();
    expect(headers.get('ttl')).toBe('86400');
    expect(headers.get('authorization')).toMatch(/^vapid t=.+, k=/);
    expect(query).toHaveBeenCalledWith(expect.stringContaining('DELETE FROM push_subscriptions'), [endpoints[1]]);
  });
});
