/**
 * Llaves del panel (RF-37). Una sola variable de entorno, `ADMIN_KEY` (≥32 caracteres), de la que
 * se derivan llaves separadas por uso, para que una no sirva para otra cosa:
 * - cifrar el secreto TOTP (AES-256-GCM);
 * - huellas de los contadores de intentos (HMAC) en `login_throttle`;
 * - tokens CSRF del panel (HMAC).
 *
 * La llave de firma del contenido (`CONTENT_SIGNING_KEY`) es otra: la privada ECDSA P-256.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';

export interface AdminKeys {
  readonly totp: Buffer;
  readonly throttle: Buffer;
  readonly csrf: Buffer;
}

export function parseAdminKey(value: string | undefined): AdminKeys | null {
  if (value === undefined || value.trim() === '') return null;
  const raw = value.trim();
  if (raw.length < 32) throw new Error('Configuración inválida: ADMIN_KEY debe tener al menos 32 caracteres');
  const derive = (purpose: string) => createHash('sha256').update(`contigo-admin/${purpose}\n`).update(raw).digest();
  return { totp: derive('totp'), throttle: derive('throttle'), csrf: derive('csrf') };
}

/** `iv (12) ‖ tag (16) ‖ cifrado`. */
export function seal(key: Buffer, plain: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}

export function open(key: Buffer, sealed: Buffer): Buffer {
  const iv = sealed.subarray(0, 12);
  const tag = sealed.subarray(12, 28);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]);
}

export function keyedHash(key: Buffer, value: string): Buffer {
  return createHmac('sha256', key).update(value).digest();
}
