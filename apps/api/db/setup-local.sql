-- Configuración local de PostgreSQL para Contigo (D-17: servidor local). Se corre UNA vez,
-- como superusuario `postgres`, con `corepack pnpm run db:setup` (pasa la contraseña de
-- `contigo_app` desde .env por la variable de entorno CONTIGO_APP_PASSWORD, nunca en la línea de
-- comandos, donde otros procesos la verían; revisión de seguridad de la Fase 4, S4-2).
-- Se puede repetir sin efectos dobles.
--
-- - Usuario `contigo_app`: sin superusuario, sin crear bases ni roles (mínimo privilegio).
-- - Bases `contigo` (desarrollo) y `contigo_test` (pruebas), con `contigo_app` como dueño.
--   El dueño puede crear la extensión `citext` (es "trusted" desde PG13).
\set ON_ERROR_STOP on
\getenv app_password CONTIGO_APP_PASSWORD
\if :{?app_password}
\else
  DO $$ BEGIN RAISE EXCEPTION 'Falta CONTIGO_APP_PASSWORD: usa node src/db/setup-cli.ts.'; END $$;
\endif

SELECT format('CREATE ROLE contigo_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', :'app_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'contigo_app') \gexec

-- Si el rol ya existía, su contraseña se alinea con la de .env.
SELECT format('ALTER ROLE contigo_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD %L', :'app_password') \gexec

SELECT 'CREATE DATABASE contigo OWNER contigo_app ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'contigo') \gexec

SELECT 'CREATE DATABASE contigo_test OWNER contigo_app ENCODING ''UTF8'' TEMPLATE template0'
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'contigo_test') \gexec

-- Solo `contigo_app` (y los superusuarios) se conectan a estas bases.
REVOKE CONNECT ON DATABASE contigo FROM PUBLIC;
REVOKE CONNECT ON DATABASE contigo_test FROM PUBLIC;
GRANT CONNECT ON DATABASE contigo TO contigo_app;
GRANT CONNECT ON DATABASE contigo_test TO contigo_app;

\echo 'Listo: usuario contigo_app y bases contigo y contigo_test.'
