/**
 * Identificación VAPID para Web Push (RFC 8292), sin dependencias: ES256 con `node:crypto`.
 *
 * Los avisos de Contigo NO llevan contenido (RF-17, decisión D-08 del 2026-11-25): el servicio de push
 * solo recibe "despierta a este dispositivo" y el service worker muestra un texto neutro fijo. Por eso no
 * hace falta cifrar carga útil (RFC 8291) ni guardar las llaves `p256dh`/`auth` de la suscripción.
 *
 * - `PUSH_VAPID_PRIVATE_KEY`: llave privada P-256 en PKCS#8 DER, Base64url (secreta).
 * - La pública (65 bytes, sin comprimir, Base64url) se deriva de la privada y la app la pide a la API.
 */
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';

const TOKEN_TTL_S = 12 * 3600;
const RENEW_BEFORE_S = 3600;

export interface Vapid {
  /** Llave pública para `applicationServerKey` (Base64url). */
  readonly publicKey: string;
  /** Valor de la cabecera `Authorization` para un endpoint de push. */
  authorization(endpoint: string): string;
}

function b64url(value: string | Buffer): string {
  return Buffer.from(value).toString('base64url');
}

function rawPublicKey(key: KeyObject): string {
  const jwk = key.export({ format: 'jwk' });
  if (jwk.x === undefined || jwk.y === undefined) throw new Error('Llave VAPID inválida');
  return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]).toString('base64url');
}

/** Par nuevo para `push:keys`. */
export function newVapidKeys(): { privateKey: string; publicKey: string } {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  return {
    privateKey: Buffer.from(privateKey.export({ format: 'der', type: 'pkcs8' })).toString('base64url'),
    publicKey: rawPublicKey(createPublicKey(privateKey)),
  };
}

/** `mailto:` o `https://`: los servicios de push (Apple incluido) rechazan otro sujeto. */
export function isVapidSubject(value: string): boolean {
  return /^mailto:[^\s@]+@[^\s@]+$/.test(value) || /^https:\/\/[^\s/]+/.test(value);
}

export function createVapid(privateKeyB64: string, subject: string, now: () => number = Date.now): Vapid {
  let key: KeyObject;
  try {
    key = createPrivateKey({ key: Buffer.from(privateKeyB64, 'base64url'), format: 'der', type: 'pkcs8' });
  } catch {
    throw new Error('Configuración inválida: PUSH_VAPID_PRIVATE_KEY');
  }
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Configuración inválida: PUSH_VAPID_PRIVATE_KEY debe ser P-256');
  }
  if (!isVapidSubject(subject)) throw new Error('Configuración inválida: PUSH_VAPID_SUBJECT');

  const publicKey = rawPublicKey(createPublicKey(key));
  const header = b64url(JSON.stringify({ typ: 'JWT', alg: 'ES256' }));
  const tokens = new Map<string, { token: string; exp: number }>();

  return {
    publicKey,
    authorization(endpoint: string): string {
      const audience = new URL(endpoint).origin;
      const nowS = Math.floor(now() / 1000);
      let cached = tokens.get(audience);
      if (cached === undefined || cached.exp - nowS < RENEW_BEFORE_S) {
        const exp = nowS + TOKEN_TTL_S;
        const payload = b64url(JSON.stringify({ aud: audience, exp, sub: subject }));
        const signature = sign('sha256', Buffer.from(`${header}.${payload}`), { key, dsaEncoding: 'ieee-p1363' });
        cached = { token: `${header}.${payload}.${b64url(signature)}`, exp };
        tokens.set(audience, cached);
      }
      return `vapid t=${cached.token}, k=${publicKey}`;
    },
  };
}
