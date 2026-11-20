/**
 * Sesiones y límites de intentos del panel (RF-37, D-15).
 * - Sesión: token opaco de 256 bits en cookie; en la base solo su SHA-256. 12 h absolutas.
 * - Límite de intentos EN LA BASE (`login_throttle`): sobrevive a reinicios y a varias réplicas.
 *   Claves seudónimas: HMAC del correo o de la IP con una llave derivada de `ADMIN_KEY`.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';

export const ADMIN_SESSION_COOKIE = '__Secure-contigo_adm';
export const ADMIN_SESSION_HOURS = 12;
const FAILURE_LIMIT = 5;
const WINDOW_MINUTES = 15;
const LOCK_MINUTES = 15;

export type AdminRole = 'editor' | 'publisher' | 'owner';

export interface AdminIdentity {
  readonly id: string;
  readonly email: string;
  readonly role: AdminRole;
}

const sha256 = (value: string): Buffer => createHash('sha256').update(value, 'utf8').digest();

export async function createAdminSession(pool: Pool, adminId: string): Promise<string> {
  const token = randomBytes(32).toString('base64url');
  await pool.query(
    `INSERT INTO admin_sessions (admin_id, family_id, token_hash, expires_at)
     VALUES ($1, gen_random_uuid(), $2, now() + make_interval(hours => $3))`,
    [adminId, sha256(token), ADMIN_SESSION_HOURS],
  );
  return token;
}

/** La persona administradora de la cookie, si la sesión sigue viva y la cuenta está activa. */
export async function adminFromSession(pool: Pool, token: string | undefined): Promise<AdminIdentity | null> {
  if (token === undefined || token === '') return null;
  const { rows } = await pool.query<AdminIdentity>(
    `SELECT a.id, a.email::text AS email, a.role
       FROM admin_sessions s JOIN admin_users a ON a.id = s.admin_id
      WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND a.is_active`,
    [sha256(token)],
  );
  return rows[0] ?? null;
}

export async function revokeAdminSession(pool: Pool, token: string): Promise<void> {
  await pool.query('UPDATE admin_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL', [sha256(token)]);
}

/** Segundos que faltan de bloqueo (0 si no está bloqueado). */
export async function throttleWait(pool: Pool, scope: 'admin_email' | 'ip', keyHash: Buffer): Promise<number> {
  const { rows } = await pool.query<{ wait: number }>(
    `SELECT GREATEST(0, ceil(extract(epoch FROM locked_until - now())))::int AS wait
       FROM login_throttle WHERE scope = $1 AND key_hash = $2 AND locked_until > now()`,
    [scope, keyHash],
  );
  return rows[0]?.wait ?? 0;
}

/** Suma un fallo; al llegar al límite dentro de la ventana, bloquea. */
export async function throttleFail(pool: Pool, scope: 'admin_email' | 'ip', keyHash: Buffer): Promise<void> {
  const { rows } = await pool.query<{ failures: number }>(
    `INSERT INTO login_throttle (scope, key_hash, failures, window_started_at)
     VALUES ($1, $2, 1, now())
     ON CONFLICT (scope, key_hash) DO UPDATE SET
       failures = CASE WHEN login_throttle.window_started_at < now() - make_interval(mins => $3)
                       THEN 1 ELSE login_throttle.failures + 1 END,
       window_started_at = CASE WHEN login_throttle.window_started_at < now() - make_interval(mins => $3)
                                THEN now() ELSE login_throttle.window_started_at END
     RETURNING failures`,
    [scope, keyHash, WINDOW_MINUTES],
  );
  if ((rows[0]?.failures ?? 0) >= FAILURE_LIMIT) {
    await pool.query(
      `UPDATE login_throttle SET locked_until = now() + make_interval(mins => $3)
        WHERE scope = $1 AND key_hash = $2`,
      [scope, keyHash, LOCK_MINUTES],
    );
  }
}

export async function throttleReset(pool: Pool, scope: 'admin_email' | 'ip', keyHash: Buffer): Promise<void> {
  await pool.query('DELETE FROM login_throttle WHERE scope = $1 AND key_hash = $2', [scope, keyHash]);
}

/** Bitácora (AC-7.1). Solo acciones del equipo; nunca datos de usuarias. */
export async function audit(
  db: Pick<Pool, 'query'>,
  admin: AdminIdentity,
  action: string,
  entityType: string,
  entityKey: string | null,
  detail: Record<string, unknown> = {},
): Promise<void> {
  await db.query(
    `INSERT INTO audit_log (admin_id, admin_email, action, entity_type, entity_key, detail)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [admin.id, admin.email, action, entityType, entityKey, JSON.stringify(detail)],
  );
}
