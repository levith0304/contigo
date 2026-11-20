/**
 * Acceso a la base para cuentas y sesiones (RF-29, RF-30). Solo SQL parametrizado.
 * Nada de esto guarda la contraseña en claro ni el refresh token en claro (solo su SHA-256).
 */
import type { Pool, PoolClient } from 'pg';
import { hashRefreshToken, newRefreshToken } from './tokens.ts';

export interface AccountRow {
  id: string;
  email: string;
  created_at: Date;
}

export class EmailTakenError extends Error {
  constructor() {
    super('email-unavailable');
    this.name = 'EmailTakenError';
  }
}

const UNIQUE_VIOLATION = '23505';
const SESSION_IDLE_DAYS = 30;
const SESSION_ABSOLUTE_DAYS = 90;

export async function createAccount(pool: Pool, email: string, passwordHash: string): Promise<AccountRow> {
  try {
    const { rows } = await pool.query<AccountRow>(
      'INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email::text AS email, created_at',
      [email, passwordHash],
    );
    return rows[0] as AccountRow;
  } catch (error) {
    if ((error as { code?: string }).code === UNIQUE_VIOLATION) throw new EmailTakenError();
    throw error;
  }
}

export async function findAccountByEmail(
  pool: Pool,
  email: string,
): Promise<(AccountRow & { password_hash: string }) | null> {
  const { rows } = await pool.query<AccountRow & { password_hash: string }>(
    'SELECT id, email::text AS email, created_at, password_hash FROM users WHERE email = $1',
    [email],
  );
  return rows[0] ?? null;
}

export async function findAccountById(pool: Pool, id: string): Promise<AccountRow | null> {
  const { rows } = await pool.query<AccountRow>(
    'SELECT id, email::text AS email, created_at FROM users WHERE id = $1',
    [id],
  );
  return rows[0] ?? null;
}

/** Abre una sesión nueva (familia nueva). Devuelve el refresh token en claro: solo para la cookie. */
export async function startSession(pool: Pool, userId: string): Promise<string> {
  const { token, hash } = newRefreshToken();
  await pool.query(
    `INSERT INTO sessions (user_id, family_id, token_hash, expires_at)
     VALUES ($1, gen_random_uuid(), $2, now() + make_interval(days => $3))`,
    [userId, hash, SESSION_IDLE_DAYS],
  );
  return token;
}

export type RefreshOutcome =
  | { kind: 'rotated'; userId: string; token: string }
  | { kind: 'invalid' }
  | { kind: 'revoked' };

/**
 * Rota el refresh token. Si llega uno ya usado (o de una familia revocada), revoca la familia
 * entera (detección de reutilización, `openapi.yaml`).
 */
export async function rotateSession(pool: Pool, presented: string): Promise<RefreshOutcome> {
  const hash = hashRefreshToken(presented);
  const client: PoolClient = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query<{
      id: string;
      user_id: string;
      family_id: string;
      revoked_at: Date | null;
      expires_at: Date;
      family_start: Date;
      now: Date;
    }>(
      `SELECT s.id, s.user_id, s.family_id, s.revoked_at, s.expires_at, now() AS now,
              (SELECT min(f.created_at) FROM sessions f WHERE f.family_id = s.family_id) AS family_start
         FROM sessions s WHERE s.token_hash = $1 FOR UPDATE`,
      [hash],
    );
    const row = rows[0];
    if (row === undefined) {
      await client.query('ROLLBACK');
      return { kind: 'invalid' };
    }
    if (row.revoked_at !== null) {
      await client.query(
        'UPDATE sessions SET revoked_at = now() WHERE family_id = $1 AND revoked_at IS NULL',
        [row.family_id],
      );
      await client.query('COMMIT');
      return { kind: 'revoked' };
    }
    const absoluteEnd = new Date(row.family_start.getTime() + SESSION_ABSOLUTE_DAYS * 86_400_000);
    if (row.expires_at <= row.now || absoluteEnd <= row.now) {
      await client.query('ROLLBACK');
      return { kind: 'invalid' };
    }
    const next = newRefreshToken();
    const expiresAt = new Date(Math.min(row.now.getTime() + SESSION_IDLE_DAYS * 86_400_000, absoluteEnd.getTime()));
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO sessions (user_id, family_id, token_hash, expires_at)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [row.user_id, row.family_id, next.hash, expiresAt],
    );
    await client.query(
      'UPDATE sessions SET revoked_at = now(), last_used_at = now(), replaced_by = $2 WHERE id = $1',
      [row.id, inserted.rows[0]?.id],
    );
    await client.query('COMMIT');
    return { kind: 'rotated', userId: row.user_id, token: next.token };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Cierra la familia de sesiones del refresh token presentado. Sin efecto si no existe. */
export async function revokeFamily(pool: Pool, presented: string): Promise<void> {
  await pool.query(
    `UPDATE sessions SET revoked_at = now()
      WHERE revoked_at IS NULL
        AND family_id = (SELECT family_id FROM sessions WHERE token_hash = $1)`,
    [hashRefreshToken(presented)],
  );
}
