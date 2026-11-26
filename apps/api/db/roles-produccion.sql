-- =============================================================================
-- Rol de la API en producción (S4-6, S6-5). NO es una migración: se corre UNA vez, a mano, como
-- dueño de la base (en Supabase, el usuario `postgres`), DESPUÉS de aplicar las migraciones.
--
-- La API se conecta con `contigo_api`, que puede leer y escribir filas pero NO crear, cambiar ni
-- borrar tablas. Las migraciones se siguen corriendo con el dueño.
--
-- Antes de correrlo: cambia CAMBIA_ESTA_CONTRASEÑA por una contraseña larga y aleatoria, y guárdala
-- solo en los secretos del host (nunca en el repositorio).
-- =============================================================================

CREATE ROLE contigo_api LOGIN PASSWORD 'CAMBIA_ESTA_CONTRASEÑA';

GRANT USAGE ON SCHEMA public TO contigo_api;

-- Cuentas, respaldo y panel: filas completas.
GRANT SELECT, INSERT, UPDATE, DELETE ON
  users, sessions, login_throttle, lesson_progress, quiz_results, unlocked_formats,
  backup_revisions, deletion_challenges, push_subscriptions,
  admin_users, admin_sessions,
  content_modules, content_lessons, content_sections, content_questions, content_question_options,
  content_help_entries, content_report_formats, content_static
TO contigo_api;

-- Solo agregar (RNF-4, bitácora, versiones inmutables, lápidas de cuentas borradas).
GRANT SELECT, INSERT ON coin_ledger, audit_log, content_releases, account_deletions TO contigo_api;

-- Vistas de solo lectura.
GRANT SELECT ON coin_balance, content_publish_problems TO contigo_api;

-- Números de versión del contenido y de la bitácora.
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO contigo_api;

-- En Supabase todas las tablas tienen RLS (db/supabase-endurecer.sql). `contigo_api` no es dueño, así
-- que necesita una política que le deje usar sus filas; los permisos de arriba siguen limitando qué hace.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relkind = 'r' LOOP
    EXECUTE format('CREATE POLICY contigo_api_filas ON public.%I TO contigo_api USING (true) WITH CHECK (true)', t.relname);
  END LOOP;
END $$;

-- Nota: los borrados en cascada (eliminar cuenta, RF-32) y los `ON DELETE SET NULL` los ejecuta
-- PostgreSQL con los permisos del dueño de cada tabla; por eso `contigo_api` no necesita DELETE en
-- `coin_ledger` ni UPDATE en `audit_log`.
