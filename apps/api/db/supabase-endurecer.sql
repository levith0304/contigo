-- =============================================================================
-- Endurecimiento para Supabase (producción). NO es una migración: depende de los roles propios de
-- Supabase (`anon`, `authenticated`), que no existen en local. Correr como `postgres` después de
-- CADA migración (las tablas nuevas vuelven a recibir los permisos por defecto de Supabase).
--
-- Por qué: Supabase publica el esquema `public` en su API de datos (PostgREST) y, por defecto, da a
-- `anon` y `authenticated` todos los permisos sobre las tablas nuevas. Contigo NO usa esa API: todo
-- pasa por la API propia. Así que esos roles no deben poder tocar nada.
-- =============================================================================

-- 1. Ningún permiso para los roles de la API de datos de Supabase.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM anon, authenticated;

-- 2. Lo mismo para lo que creen migraciones futuras con `postgres`.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

-- 3. Defensa en profundidad: RLS activo en todas las tablas, sin políticas para `anon` ni
--    `authenticated` (aunque alguien les vuelva a dar permisos, no ven ninguna fila). El dueño
--    (`postgres`) no queda afectado. El rol `contigo_api` recibe su política en roles-produccion.sql.
DO $$
DECLARE
  t record;
BEGIN
  FOR t IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
            WHERE n.nspname = 'public' AND c.relkind = 'r' LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t.relname);
  END LOOP;
END $$;
