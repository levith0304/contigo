/**
 * Firma de los paquetes de contenido (ADR-003). Formato exacto que verifica el cliente
 * (`apps/web/src/core/content/verify.ts`): ECDSA P-256 con SHA-256, firma cruda de 64 B (r‖s),
 * sobre `CONTENT_SIGNATURE_CONTEXT ‖ bytes del descriptor`.
 *
 * La llave privada llega por `CONTENT_SIGNING_KEY` (PKCS#8 DER en Base64). Nunca en el repositorio.
 * La pública (65 B, punto sin comprimir) va en el build del cliente.
 */
import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';

export const CONTENT_SIGNATURE_CONTEXT = 'contigo/v1/content-release\n';

export function parseSigningKey(value: string | undefined): KeyObject | null {
  if (value === undefined || value.trim() === '') return null;
  const key = createPrivateKey({ key: Buffer.from(value.trim(), 'base64'), format: 'der', type: 'pkcs8' });
  if (key.asymmetricKeyType !== 'ec' || key.asymmetricKeyDetails?.namedCurve !== 'prime256v1') {
    throw new Error('Configuración inválida: CONTENT_SIGNING_KEY debe ser una llave EC P-256');
  }
  return key;
}

/** Llave pública en el formato del cliente: `0x04 ‖ X ‖ Y` (65 B). */
export function publicKeyRaw(privateKey: KeyObject): Buffer {
  const jwk = createPublicKey(privateKey).export({ format: 'jwk' }) as { x: string; y: string };
  return Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);
}

export function signDescriptor(privateKey: KeyObject, descriptor: Buffer): Buffer {
  return sign('sha256', Buffer.concat([Buffer.from(CONTENT_SIGNATURE_CONTEXT, 'utf8'), descriptor]), {
    key: privateKey,
    dsaEncoding: 'ieee-p1363',
  });
}

/** Par nuevo para el script de generación y para las pruebas. */
export function newSigningKeyPair(): { privateKeyBase64: string; publicKeyBase64: string } {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  return {
    privateKeyBase64: privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
    publicKeyBase64: publicKeyRaw(privateKey).toString('base64'),
  };
}
