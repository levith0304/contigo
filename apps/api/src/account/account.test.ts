/**
 * Respaldo (RF-31) y eliminación de cuenta (RF-32) contra PostgreSQL REAL (`contigo_test`).
 * Sin TEST_DATABASE_URL se omiten. Usan la misma API que la app: registro, respaldo, eliminación.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.ts';
import { readConfig } from '../config.ts';
import { migrate } from '../db/migrate.ts';
import { createPool, type Pool } from '../db/pool.ts';
import { createSimulatedProvider } from '../links/provider.ts';
import { parseAuthKey } from '../auth/tokens.ts';
import { PAID_FORMAT_PRICE } from '../backup/backup.ts';

const url = process.env.TEST_DATABASE_URL;
const enabled = url !== undefined && url !== '' && new URL(url).pathname === '/contigo_test';
if (!enabled) console.warn('Pruebas de respaldo y eliminación omitidas: falta TEST_DATABASE_URL apuntando a contigo_test.');

const ORIGIN = 'http://localhost:4173';
const PASSWORD = 'contraseña-de-prueba-1';
const DAY1 = '2026-11-01';
const DAY2 = '2026-11-02';

describe.skipIf(!enabled)('respaldo y eliminación con PostgreSQL real', () => {
  let pool: Pool;
  let app: ReturnType<typeof buildApp>;

  beforeAll(async () => {
    pool = createPool(url as string);
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE');
    await pool.query('CREATE SCHEMA public');
    await migrate(pool);
    app = buildApp({
      config: readConfig({ CORS_ALLOWED_ORIGINS: ORIGIN }),
      provider: createSimulatedProvider(),
      auth: { pool, key: parseAuthKey('llave-de-prueba-de-al-menos-32-caracteres!') as Buffer },
    });
  });
  afterAll(async () => {
    await app?.close();
    await pool?.end();
  });

  /** Registra a una usuaria y devuelve su token de acceso y su id. */
  // Cada alta llega desde una IP distinta: el límite de altas por IP (5 por hora) no es lo que se prueba aquí.
  let signUps = 0;
  async function signUp(email: string) {
    signUps += 1;
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/register',
      payload: { email, password: PASSWORD },
      headers: { origin: ORIGIN },
      remoteAddress: `10.20.${Math.floor(signUps / 250)}.${(signUps % 250) + 1}`,
    });
    expect(res.statusCode).toBe(201);
    const body = res.json() as { access_token: string; user: { id: string } };
    return { token: body.access_token, id: body.user.id };
  }
  const auth = (token: string) => ({ authorization: `Bearer ${token}` });
  const snapshot = (over: Partial<Record<string, unknown[]>> = {}) => ({
    ledger: [],
    lesson_progress: [],
    quiz_results: [],
    unlocked_formats: [],
    ...over,
  });
  const merge = (token: string, snap: unknown) =>
    app.inject({ method: 'POST', url: '/v1/me/backup/merge', payload: { client_schema_version: 1, snapshot: snap }, headers: { ...auth(token), origin: ORIGIN } });
  const earn = (id: string, kind: string, amount: number, ref: string, day = DAY1) => ({ entry_id: id, kind, amount, ref_key: ref, occurred_on: day });

  describe('respaldo (RF-31)', () => {
    it('una cuenta nueva tiene respaldo vacío con revisión 0 y ETag', async () => {
      const u = await signUp('resp-vacio@example.com');
      const res = await app.inject({ method: 'GET', url: '/v1/me/backup', headers: auth(u.token) });
      expect(res.statusCode).toBe(200);
      expect(res.headers.etag).toBe('"r0"');
      expect(res.json()).toMatchObject({ revision: 0, balance: 0 });
      const cached = await app.inject({ method: 'GET', url: '/v1/me/backup', headers: { ...auth(u.token), 'if-none-match': '"r0"' } });
      expect(cached.statusCode).toBe(304);
    });

    it('fusiona monedas: suma el saldo, deduplica por id y reporta conflictos', async () => {
      const u = await signUp('resp-monedas@example.com');
      const first = await merge(u.token, snapshot({ ledger: [earn('00000000-0000-4000-8000-000000000001', 'earn_lesson_first', 10, 'm1-l1')] }));
      expect(first.statusCode).toBe(200);
      expect(first.json().report).toMatchObject({ ledger_accepted: 1, ledger_duplicates: 0 });
      expect(first.json().state.balance).toBe(10);

      const again = await merge(u.token, snapshot({ ledger: [earn('00000000-0000-4000-8000-000000000001', 'earn_lesson_first', 10, 'm1-l1')] }));
      expect(again.json().report).toMatchObject({ ledger_accepted: 0, ledger_duplicates: 1 });
      expect(again.json().state.balance).toBe(10);

      const changed = await merge(u.token, snapshot({ ledger: [earn('00000000-0000-4000-8000-000000000001', 'earn_lesson_first', 10, 'm1-l2')] }));
      expect(changed.json().report.conflicts).toEqual([{ id: '00000000-0000-4000-8000-000000000001', reason: 'different-content' }]);
      expect(changed.json().state.balance).toBe(10);
    });

    it('un segundo primer premio de la misma lección (otro dispositivo) pasa a repetición', async () => {
      const u = await signUp('resp-dos-telefonos@example.com');
      await merge(u.token, snapshot({ ledger: [earn('00000000-0000-4000-8000-000000000011', 'earn_lesson_first', 10, 'm1-l1')] }));
      const res = await merge(u.token, snapshot({ ledger: [earn('00000000-0000-4000-8000-000000000012', 'earn_lesson_first', 10, 'm1-l1', DAY2)] }));
      expect(res.json().report.converted).toEqual([{ id: '00000000-0000-4000-8000-000000000012', to: 'earn_lesson_repeat' }]);
      expect(res.json().state.balance).toBe(12);
    });

    it('un gasto que dejaría el saldo en negativo se rechaza, aunque venga antes en el archivo', async () => {
      const u = await signUp('resp-saldo@example.com');
      const res = await merge(
        u.token,
        snapshot({
          ledger: [
            earn('00000000-0000-4000-8000-000000000021', 'spend_format', -PAID_FORMAT_PRICE, 'f1', DAY1),
            earn('00000000-0000-4000-8000-000000000022', 'earn_quiz_first', 20, 'm1', DAY1),
          ],
        }),
      );
      expect(res.json().report.ledger_rejected).toEqual([{ id: '00000000-0000-4000-8000-000000000021', reason: 'insufficient_balance' }]);
      expect(res.json().state.balance).toBe(20);
    });

    it('con saldo suficiente el formato se desbloquea, y no se paga dos veces', async () => {
      const u = await signUp('resp-formato@example.com');
      await merge(
        u.token,
        snapshot({
          ledger: [
            earn('00000000-0000-4000-8000-000000000031', 'earn_quiz_first', 20, 'm1'),
            earn('00000000-0000-4000-8000-000000000034', 'earn_quiz_first', 20, 'm2'),
            earn('00000000-0000-4000-8000-000000000035', 'earn_quiz_first', 20, 'm3'),
          ],
        }),
      );
      const spend = earn('00000000-0000-4000-8000-000000000032', 'spend_format', -PAID_FORMAT_PRICE, 'f1', DAY2);
      const res = await merge(u.token, snapshot({ ledger: [spend], unlocked_formats: [{ format_key: 'f1', ledger_entry_id: spend.entry_id }] }));
      expect(res.json().state.balance).toBe(60 - PAID_FORMAT_PRICE);
      expect(res.json().state.snapshot.unlocked_formats).toEqual([{ format_key: 'f1', ledger_entry_id: spend.entry_id }]);

      const second = earn('00000000-0000-4000-8000-000000000033', 'spend_format', -PAID_FORMAT_PRICE, 'f1', DAY2);
      const dup = await merge(u.token, snapshot({ ledger: [second] }));
      expect(dup.json().report.ledger_rejected).toEqual([{ id: second.entry_id, reason: 'already-owned' }]);
    });

    it('rechaza montos que no siguen las reglas (lección con 99 monedas)', async () => {
      const u = await signUp('resp-montos@example.com');
      const res = await merge(u.token, snapshot({ ledger: [earn('00000000-0000-4000-8000-000000000041', 'earn_lesson_first', 99, 'm1-l1')] }));
      expect(res.json().report.ledger_rejected).toEqual([{ id: '00000000-0000-4000-8000-000000000041', reason: 'invalid-amount' }]);
      expect(res.json().state.balance).toBe(0);
    });

    it('une progreso de lecciones y resultados: secciones unidas, mejor porcentaje y aprobado si alguna vez', async () => {
      const u = await signUp('resp-progreso@example.com');
      await merge(
        u.token,
        snapshot({
          lesson_progress: [{ lesson_key: 'm1-l1', sections_read: ['a', 'b'], completed: false }],
          quiz_results: [{ module_key: 'm1', best_correct: 3, best_total: 5, attempts: 2, passed: false }],
        }),
      );
      const res = await merge(
        u.token,
        snapshot({
          lesson_progress: [{ lesson_key: 'm1-l1', sections_read: ['b', 'c'], completed: true }],
          quiz_results: [{ module_key: 'm1', best_correct: 4, best_total: 5, attempts: 1, passed: true }],
        }),
      );
      const state = res.json().state.snapshot;
      expect(state.lesson_progress[0].sections_read.sort()).toEqual(['a', 'b', 'c']);
      expect(state.lesson_progress[0].completed).toBe(true);
      expect(state.quiz_results[0]).toMatchObject({ best_correct: 4, best_total: 5, best_score_pct: 80, passed: true, attempts: 2 });
    });

    it('un resultado peor no baja el mejor, y la respuesta con más aciertos que preguntas se rechaza', async () => {
      const u = await signUp('resp-peor@example.com');
      await merge(u.token, snapshot({ quiz_results: [{ module_key: 'm2', best_correct: 5, best_total: 5, attempts: 1, passed: true }] }));
      const worse = await merge(u.token, snapshot({ quiz_results: [{ module_key: 'm2', best_correct: 2, best_total: 5, attempts: 1, passed: false }] }));
      expect(worse.json().state.snapshot.quiz_results[0]).toMatchObject({ best_correct: 5, best_score_pct: 100 });
      const bad = await merge(u.token, snapshot({ quiz_results: [{ module_key: 'm3', best_correct: 6, best_total: 5, attempts: 1, passed: true }] }));
      expect(bad.statusCode).toBe(422);
    });

    it('no acepta campos desconocidos (incidentes, evidencias o contactos no caben)', async () => {
      const u = await signUp('resp-cerrado@example.com');
      const res = await app.inject({
        method: 'POST',
        url: '/v1/me/backup/merge',
        payload: { client_schema_version: 1, snapshot: { ...snapshot(), incidents: [{ text: 'x' }] } },
        headers: { ...auth(u.token), origin: ORIGIN },
      });
      expect(res.statusCode).toBe(400);
    });

    it('cada cuenta ve solo su respaldo', async () => {
      const a = await signUp('resp-a@example.com');
      const b = await signUp('resp-b@example.com');
      await merge(a.token, snapshot({ ledger: [earn('00000000-0000-4000-8000-000000000051', 'earn_lesson_first', 10, 'm9-l1')] }));
      const other = await app.inject({ method: 'GET', url: '/v1/me/backup', headers: auth(b.token) });
      expect(other.json()).toMatchObject({ revision: 0, balance: 0 });
    });

    it('sin sesión, el respaldo responde 401', async () => {
      const res = await app.inject({ method: 'GET', url: '/v1/me/backup' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('eliminar cuenta (RF-32)', () => {
    it('contraseña incorrecta no crea reto; el reto exige la frase y borra todo en cascada', async () => {
      const u = await signUp('borrar@example.com');
      await merge(u.token, snapshot({ ledger: [earn('00000000-0000-4000-8000-000000000061', 'earn_lesson_first', 10, 'm1-l1')] }));

      const wrong = await app.inject({
        method: 'POST',
        url: '/v1/me/deletion-challenges',
        payload: { password: 'otra-contraseña-mala', acknowledge_irreversible: true },
        headers: { ...auth(u.token), origin: ORIGIN },
      });
      expect(wrong.statusCode).toBe(403);
      expect(wrong.json().code).toBe('reauthentication-failed');

      const challenge = await app.inject({
        method: 'POST',
        url: '/v1/me/deletion-challenges',
        payload: { password: PASSWORD, acknowledge_irreversible: true },
        headers: { ...auth(u.token), origin: ORIGIN },
      });
      expect(challenge.statusCode).toBe(201);
      const { challenge_id, confirmation_phrase } = challenge.json();
      expect(confirmation_phrase).toBe('ELIMINAR MI CUENTA');

      const badPhrase = await app.inject({
        method: 'POST',
        url: `/v1/me/deletion-challenges/${challenge_id}/confirm`,
        payload: { confirmation_phrase: 'eliminar' },
        headers: { ...auth(u.token), origin: ORIGIN },
      });
      expect(badPhrase.statusCode).toBe(422);

      const done = await app.inject({
        method: 'POST',
        url: `/v1/me/deletion-challenges/${challenge_id}/confirm`,
        payload: { confirmation_phrase },
        headers: { ...auth(u.token), origin: ORIGIN },
      });
      expect(done.statusCode).toBe(204);
      expect(String(done.headers['set-cookie'])).toContain('Max-Age=0');

      const { rows: left } = await pool.query(
        `SELECT (SELECT count(*) FROM users WHERE email = 'borrar@example.com')::int AS users,
                (SELECT count(*) FROM coin_ledger WHERE user_id = $1)::int AS coins,
                (SELECT count(*) FROM sessions WHERE user_id = $1)::int AS sessions,
                (SELECT count(*) FROM backup_revisions WHERE user_id = $1)::int AS revisions,
                (SELECT count(*) FROM deletion_challenges WHERE user_id = $1)::int AS challenges,
                (SELECT count(*) FROM account_deletions WHERE user_id = $1)::int AS tombstones`,
        [u.id],
      );
      expect(left[0]).toEqual({ users: 0, coins: 0, sessions: 0, revisions: 0, challenges: 0, tombstones: 1 });

      const after = await app.inject({ method: 'GET', url: '/v1/me', headers: auth(u.token) });
      expect(after.statusCode).toBe(401);
    });

    it('un reto vencido responde 410', async () => {
      const u = await signUp('vencido@example.com');
      const challenge = await app.inject({
        method: 'POST',
        url: '/v1/me/deletion-challenges',
        payload: { password: PASSWORD, acknowledge_irreversible: true },
        headers: { ...auth(u.token), origin: ORIGIN },
      });
      const { challenge_id } = challenge.json();
      await pool.query(
        "UPDATE deletion_challenges SET created_at = now() - interval '10 minutes', expires_at = now() - interval '1 minute' WHERE id = $1",
        [challenge_id],
      );
      const res = await app.inject({
        method: 'POST',
        url: `/v1/me/deletion-challenges/${challenge_id}/confirm`,
        payload: { confirmation_phrase: 'ELIMINAR MI CUENTA' },
        headers: { ...auth(u.token), origin: ORIGIN },
      });
      expect(res.statusCode).toBe(410);
      expect(res.json().code).toBe('challenge-expired');
    });

    it('sin acknowledge_irreversible no hay reto', async () => {
      const u = await signUp('sin-ack@example.com');
      const res = await app.inject({
        method: 'POST',
        url: '/v1/me/deletion-challenges',
        payload: { password: PASSWORD, acknowledge_irreversible: false },
        headers: { ...auth(u.token), origin: ORIGIN },
      });
      expect(res.statusCode).toBe(400);
    });
  });
});
