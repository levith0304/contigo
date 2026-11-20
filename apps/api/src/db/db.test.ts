/**
 * Pruebas contra PostgreSQL REAL (base `contigo_test`, `TEST_DATABASE_URL` en apps/api/.env).
 * Cada corrida borra y recrea el esquema `public` de la base de PRUEBAS y aplica las migraciones.
 * Sin TEST_DATABASE_URL, se omiten (y lo dicen).
 *
 * Repite las comprobaciones de `postgres-schema.md` ("Verificación") y prueba el ejecutor de
 * migraciones y `/health` con la base real.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.ts';
import { readConfig } from '../config.ts';
import { loadMigrations, migrate, MigrationError } from './migrate.ts';
import { createPool, ping, type Pool } from './pool.ts';

const url = process.env.TEST_DATABASE_URL;
const enabled = url !== undefined && url !== '' && new URL(url).pathname === '/contigo_test';
if (!enabled) console.warn('Pruebas de PostgreSQL omitidas: falta TEST_DATABASE_URL apuntando a contigo_test.');

describe.skipIf(!enabled)('PostgreSQL real (contigo_test)', () => {
  let pool: Pool;

  beforeAll(async () => {
    pool = createPool(url as string);
    // Solo en la base de pruebas: empezar de cero.
    await pool.query('DROP SCHEMA IF EXISTS public CASCADE');
    await pool.query('CREATE SCHEMA public');
  });
  afterAll(async () => {
    await pool?.end();
  });

  describe('migraciones', () => {
    it('aplica todas las migraciones en una base vacía y quedan registradas con su suma', async () => {
      const all = loadMigrations();
      expect(await migrate(pool)).toEqual(all.map((m) => m.id));
      const { rows } = await pool.query('SELECT id, checksum FROM schema_migrations ORDER BY id');
      expect(rows).toEqual(all.map((m) => ({ id: m.id, checksum: m.checksum })));
    });

    it('correrla otra vez no aplica nada', async () => {
      expect(await migrate(pool)).toEqual([]);
    });

    it('si una migración aplicada cambia, se detiene', async () => {
      const [first] = loadMigrations();
      await expect(migrate(pool, [{ ...first!, checksum: 'otra-suma' }])).rejects.toBeInstanceOf(MigrationError);
    });

    it('una migración que falla no deja nada a medias', async () => {
      const broken = { id: '9999_rota', sql: 'CREATE TABLE prueba_parcial (id int); SELECT * FROM tabla_que_no_existe;', checksum: 'x' };
      await expect(migrate(pool, [...loadMigrations(), broken])).rejects.toBeInstanceOf(MigrationError);
      const { rows } = await pool.query("SELECT to_regclass('public.prueba_parcial') AS tabla");
      expect(rows[0].tabla).toBeNull();
      expect((await pool.query("SELECT 1 FROM schema_migrations WHERE id = '9999_rota'")).rowCount).toBe(0);
    });
  });

  describe('principios del esquema', () => {
    it('RF-31 / RF-08: no existe ninguna tabla para incidentes, evidencias, expedientes ni contactos', async () => {
      const { rows } = await pool.query<{ table_name: string }>(
        "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'",
      );
      const names = rows.map((row) => row.table_name);
      expect(names).toContain('users');
      for (const name of names) {
        expect({ name, forbidden: /incident|evidenc|expediente|contact|record|draft/i.test(name) }).toEqual({ name, forbidden: false });
      }
    });

    it('correo único sin distinguir mayúsculas (citext)', async () => {
      await pool.query("INSERT INTO users (email, password_hash) VALUES ('Ana@Ejemplo.test', repeat('h', 40))");
      await expect(
        pool.query("INSERT INTO users (email, password_hash) VALUES ('ana@ejemplo.test', repeat('h', 40))"),
      ).rejects.toMatchObject({ code: '23505' });
    });

    it('RNF-4: el libro de monedas no permite UPDATE ni DELETE', async () => {
      const { rows } = await pool.query<{ id: string }>(
        "INSERT INTO users (email, password_hash) VALUES ('monedas@ejemplo.test', repeat('h', 40)) RETURNING id",
      );
      const userId = rows[0]!.id;
      await pool.query(
        "INSERT INTO coin_ledger (entry_id, user_id, kind, amount, ref_key, occurred_at, occurred_on) VALUES (gen_random_uuid(), $1, 'earn_lesson_first', 10, 'm1-l1', now(), current_date)",
        [userId],
      );
      await expect(pool.query('UPDATE coin_ledger SET amount = 999 WHERE user_id = $1', [userId])).rejects.toMatchObject({ code: '23001' });
      await expect(pool.query('DELETE FROM coin_ledger WHERE user_id = $1', [userId])).rejects.toMatchObject({ code: '23001' });
      // Un segundo "primer premio" de la misma lección se rechaza.
      await expect(
        pool.query(
          "INSERT INTO coin_ledger (entry_id, user_id, kind, amount, ref_key, occurred_at, occurred_on) VALUES (gen_random_uuid(), $1, 'earn_lesson_first', 10, 'm1-l1', now(), current_date)",
          [userId],
        ),
      ).rejects.toMatchObject({ code: '23505' });
    });

    it('RF-32: borrar la cuenta borra en cascada y deja solo una lápida (uuid + fecha)', async () => {
      const { rows } = await pool.query<{ id: string }>(
        "INSERT INTO users (email, password_hash) VALUES ('borrar@ejemplo.test', repeat('h', 40)) RETURNING id",
      );
      const userId = rows[0]!.id;
      await pool.query("INSERT INTO lesson_progress (user_id, lesson_key, sections_read) VALUES ($1, 'm1-l1', '{s1}')", [userId]);
      await pool.query(
        "INSERT INTO coin_ledger (entry_id, user_id, kind, amount, ref_key, occurred_at, occurred_on) VALUES (gen_random_uuid(), $1, 'earn_quiz_first', 5, 'm1', now(), current_date)",
        [userId],
      );

      await pool.query('DELETE FROM users WHERE id = $1', [userId]);

      for (const table of ['lesson_progress', 'coin_ledger', 'sessions', 'quiz_results', 'unlocked_formats']) {
        const count = await pool.query(`SELECT count(*)::int AS n FROM ${table} WHERE user_id = $1`, [userId]);
        expect({ table, n: count.rows[0].n }).toEqual({ table, n: 0 });
      }
      const tombstone = await pool.query('SELECT * FROM account_deletions WHERE user_id = $1', [userId]);
      expect(tombstone.rowCount).toBe(1);
      expect(Object.keys(tombstone.rows[0]).sort()).toEqual(['deleted_at', 'user_id']);
    });
  });

  describe('/health con la base real', () => {
    it('200 con la base arriba', async () => {
      expect(await ping(pool)).toBe(true);
      const app = buildApp({ config: readConfig({}), provider: { check: async () => [] }, database: { ping: () => ping(pool) } });
      expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
    });

    it('503 si la base no responde (puerto equivocado), sin mostrar la cadena de conexión', async () => {
      const wrong = new URL(url as string);
      wrong.port = '1';
      const deadPool = createPool(wrong.toString());
      const app = buildApp({ config: readConfig({}), provider: { check: async () => [] }, database: { ping: () => ping(deadPool) } });
      const response = await app.inject({ method: 'GET', url: '/health' });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toMatchObject({ code: 'service-unavailable' });
      expect(response.body).not.toContain(new URL(url as string).password);
      await deadPool.end();
    });
  });
});
