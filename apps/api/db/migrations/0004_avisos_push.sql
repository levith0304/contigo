-- =============================================================================
-- RF-17 (avisos push neutros). Se aplica sobre 0003.
-- Solo el endpoint del servicio de push del navegador: sin cuenta, sin IP, sin llaves de cifrado
-- (los avisos no llevan contenido). Decisión D-08: único evento, contenido nuevo publicado.
-- =============================================================================

CREATE TABLE push_subscriptions (
  id           bigserial   PRIMARY KEY,
  endpoint     text        NOT NULL UNIQUE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_sent_at timestamptz,
  CONSTRAINT push_subscriptions_endpoint_https CHECK (endpoint LIKE 'https://%' AND length(endpoint) <= 1024)
);
COMMENT ON TABLE push_subscriptions IS
  'RF-17. Endpoints de push para avisar de contenido nuevo. Sin datos de la persona.';

-- Producción (Supabase): si ya existe el rol de la API, darle acceso y la misma política RLS que al
-- resto de tablas (db/roles-produccion.sql, db/supabase-endurecer.sql). En local no hace nada.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'contigo_api') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON push_subscriptions TO contigo_api;
    GRANT USAGE, SELECT ON SEQUENCE push_subscriptions_id_seq TO contigo_api;
    ALTER TABLE push_subscriptions ENABLE ROW LEVEL SECURITY;
    CREATE POLICY contigo_api_filas ON push_subscriptions TO contigo_api USING (true) WITH CHECK (true);
  END IF;
END $$;
