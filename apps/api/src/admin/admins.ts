/**
 * Alta de administradores FUERA DE BANDA (D-15): no hay autorregistro. Genera una contraseña aleatoria
 * y un secreto TOTP; los devuelve una sola vez para entregarlos por un canal seguro. En la base solo
 * quedan el hash de la contraseña y el secreto cifrado.
 */
import { randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import { hashPassword } from '../auth/password.ts';
import { seal, type AdminKeys } from './keys.ts';
import type { AdminRole } from './session.ts';
import { base32, newTotpSecret, otpauthUri } from './totp.ts';

export interface NewAdmin {
  readonly email: string;
  readonly role: AdminRole;
  readonly password: string;
  readonly totpSecret: Buffer;
  readonly totpBase32: string;
  readonly otpauth: string;
}

export async function createAdmin(pool: Pool, keys: AdminKeys, rawEmail: string, role: AdminRole): Promise<NewAdmin> {
  const email = rawEmail.normalize('NFKC').trim().toLowerCase();
  const password = randomBytes(18).toString('base64url');
  const totpSecret = newTotpSecret();
  await pool.query(
    `INSERT INTO admin_users (email, password_hash, role, totp_secret_enc) VALUES ($1, $2, $3, $4)`,
    [email, await hashPassword(password), role, seal(keys.totp, totpSecret)],
  );
  await pool.query(
    `INSERT INTO audit_log (admin_id, admin_email, action, entity_type, entity_key, detail)
     VALUES (NULL, 'script', 'admin.create', 'admin', $1, $2)`,
    [email, JSON.stringify({ role })],
  );
  return { email, role, password, totpSecret, totpBase32: base32(totpSecret), otpauth: otpauthUri(email, totpSecret) };
}
