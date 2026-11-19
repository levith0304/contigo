-- Migración 0001: esquema inicial.
-- Copia de docs/architecture/contracts/postgres-schema.sql SIN su BEGIN/COMMIT:
-- el ejecutor (src/db/migrate.ts) aplica cada migración en una sola transacción, junto con su registro.
-- NO editar una migración ya aplicada: se agrega otra (la suma de verificación lo detecta).

-- =============================================================================
-- Contigo — Esquema inicial PostgreSQL 16  (FASE 0: contrato, no funcionalidad)
-- Rol autor: database-engineer.   Estado: [PROPUESTA] pendiente de aprobación.
-- Trazabilidad completa en postgres-schema.md.
--
-- PRINCIPIOS (no negociables, ver requerimientos.md):
--  * RF-31 / RF-08: el servidor NUNCA almacena incidentes, evidencias,
--    expedientes ni contactos. Por diseño NO existe ninguna tabla para ello.
--    Cualquier tabla futura con ese propósito violaría RF-31 y debe rechazarse
--    en revisión.
--  * RNF-5: usuarios = correo + hash de contraseña + metadatos mínimos.
--  * RF-32: borrado real en cascada; sin "soft delete" de datos personales.
--  * RNF-4: libro de monedas de solo-anexar.
--  * RF-28 (pagos) y RF-38 (estadísticas): FUERA DE ALCANCE; sin tablas.
--
-- EXTENSIONES: solo `citext` (módulo contrib estándar de PostgreSQL, "trusted"
-- desde PG13: lo puede crear el dueño de la BD sin superusuario). Se usa para
-- correos sin distinguir mayúsculas. UUID: gen_random_uuid() es nativo desde
-- PG13 (no requiere pgcrypto).
--
-- CONVENCIONES: timestamptz siempre (UTC); claves primarias uuid; enumeraciones
-- como text + CHECK (más fácil de evolucionar en migraciones que CREATE TYPE).
-- Las "claves de contenido" (`key`) son identificadores estables y opacos que
-- comparten el cliente (IndexedDB) y el servidor; el progreso NO tiene FK al
-- contenido para que el respaldo funcione con contenido empaquetado en el repo
-- (Fases 1-6) y con contenido administrado por el panel (Fase 7).
--
-- Validación: ver postgres-schema.md, sección "Verificación".
-- =============================================================================


CREATE EXTENSION IF NOT EXISTS citext;

-- -----------------------------------------------------------------------------
-- Utilidades
-- -----------------------------------------------------------------------------

-- Mantiene updated_at (usada por varias tablas editables).
CREATE FUNCTION set_updated_at() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;

-- =============================================================================
-- 1. CUENTA DE USUARIA (RF-29, RF-30, RF-32, RNF-5)
-- =============================================================================

-- RNF-5 / RF-29: SOLO correo + hash + metadatos mínimos (creación/actualización).
-- No hay nombre, teléfono, IP, dispositivo ni verificación de correo
-- (verificación y recuperación de contraseña: [PENDIENTE], ningún RF las pide).
CREATE TABLE users (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext      NOT NULL,
  -- Cadena PHC del hash (p. ej. argon2id). Nunca texto plano (RF-29, RNF-5).
  -- El algoritmo y parámetros los decide security-engineer.
  password_hash text        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT users_email_unique UNIQUE (email),
  CONSTRAINT users_email_shape  CHECK (char_length(email) BETWEEN 3 AND 254
                                       AND position('@' IN email) > 1),
  CONSTRAINT users_hash_shape   CHECK (char_length(password_hash) >= 20)
);
COMMENT ON TABLE users IS
  'RF-29/RNF-5. Solo correo + hash + fechas. DELETE FROM users WHERE id=... es la eliminación real de cuenta (RF-32): cascada a todo dato de la usuaria.';

CREATE TRIGGER users_updated_at BEFORE UPDATE ON users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Lápida mínima de cuentas eliminadas (RF-32) [PROPUESTA]: guarda SOLO el uuid
-- (aleatorio, sin correo ni otro dato) y la fecha, para que, si hubiera que
-- restaurar un respaldo de la BD, se vuelvan a ejecutar las eliminaciones.
-- Se purga al vencer la retención de respaldos (ver purge_operational_data).
CREATE TABLE account_deletions (
  user_id    uuid        PRIMARY KEY,
  deleted_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE account_deletions IS
  'RF-32 [PROPUESTA]. Solo uuid + fecha; sin dato personal. Permite re-aplicar borrados tras restaurar un respaldo. Se purga tras la retención de respaldos.';

CREATE FUNCTION users_record_deletion() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO account_deletions (user_id) VALUES (OLD.id) ON CONFLICT DO NOTHING;
  RETURN OLD;
END $$;

CREATE TRIGGER users_after_delete AFTER DELETE ON users
  FOR EACH ROW EXECUTE FUNCTION users_record_deletion();

-- -----------------------------------------------------------------------------
-- Sesiones / refresh tokens (RF-30). Solo se guarda el HASH del token.
-- Sin IP ni user-agent (minimización, RNF-5).
-- -----------------------------------------------------------------------------
CREATE TABLE sessions (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id      uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  -- Familia de rotación: si se reutiliza un token ya rotado se revoca la familia
  -- (detección de robo). La lógica es del backend; aquí solo el soporte.
  family_id    uuid        NOT NULL,
  -- SHA-256 (32 bytes) del refresh token opaco. El token en claro nunca se guarda.
  token_hash   bytea       NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  replaced_by  uuid        REFERENCES sessions(id) ON DELETE SET NULL,
  CONSTRAINT sessions_token_hash_unique UNIQUE (token_hash),
  CONSTRAINT sessions_token_hash_len    CHECK (octet_length(token_hash) = 32),
  CONSTRAINT sessions_expiry            CHECK (expires_at > created_at)
);
CREATE INDEX sessions_user_idx    ON sessions (user_id);
CREATE INDEX sessions_family_idx  ON sessions (family_id);
CREATE INDEX sessions_expires_idx ON sessions (expires_at);
COMMENT ON TABLE sessions IS
  'RF-30. Refresh tokens: solo hash SHA-256. Cierre de sesión = revoked_at.';

-- -----------------------------------------------------------------------------
-- Limitación de intentos de inicio de sesión (RF-30: límite de intentos).
-- Contadores por clave seudonimizada: key_hash = HMAC-SHA256(pepper_servidor,
-- correo_normalizado | ip). NO hay FK a users (no revela si el correo existe,
-- RF-30) ni se guarda correo/IP en claro. Umbrales y ventanas: [PENDIENTE].
-- -----------------------------------------------------------------------------
CREATE TABLE login_throttle (
  scope             text        NOT NULL,
  key_hash          bytea       NOT NULL,
  failures          integer     NOT NULL DEFAULT 0,
  window_started_at timestamptz NOT NULL DEFAULT now(),
  locked_until      timestamptz,
  PRIMARY KEY (scope, key_hash),
  CONSTRAINT login_throttle_scope    CHECK (scope IN ('user_email', 'admin_email', 'ip')),
  CONSTRAINT login_throttle_hash_len CHECK (octet_length(key_hash) = 32),
  CONSTRAINT login_throttle_failures CHECK (failures >= 0)
);
CREATE INDEX login_throttle_window_idx ON login_throttle (window_started_at);
COMMENT ON TABLE login_throttle IS
  'RF-30. Contadores de fallos por HMAC de correo/IP; sin datos en claro; se purga por antigüedad.';

-- =============================================================================
-- 2. RESPALDO DE PROGRESO (RF-31, RF-22, RF-21, RF-25, RF-26, RF-27, RNF-4)
--    Alcance exacto de RF-31: progreso de Academia, monedas, formatos
--    desbloqueados. NADA más (ni incidentes, ni preferencias RF-33).
--    Política de fusión multi-dispositivo (RF-31) [PROPUESTA]:
--      lecciones: unión de sections_read y completed_at = mínimo no nulo;
--      quiz: mejor puntaje (porcentaje), attempts = máximo;
--      monedas: unión del libro por entry_id (idempotente);
--      formatos: unión.
-- =============================================================================

-- RF-22: una lección cuenta como leída solo si se vieron todas sus secciones.
-- (La verificación "todas las secciones" depende del contenido y la hace el
-- cliente/backend; la BD solo garantiza coherencia básica.)
CREATE TABLE lesson_progress (
  user_id       uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_key    text        NOT NULL,
  sections_read text[]      NOT NULL DEFAULT '{}',
  completed_at  timestamptz,
  updated_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_key),
  CONSTRAINT lesson_progress_key_len  CHECK (char_length(lesson_key) BETWEEN 1 AND 100),
  CONSTRAINT lesson_progress_sections CHECK (cardinality(sections_read) <= 200),
  CONSTRAINT lesson_progress_done     CHECK (completed_at IS NULL OR cardinality(sections_read) > 0)
);
COMMENT ON TABLE lesson_progress IS
  'RF-22/RF-31. lesson_key = clave estable de contenido (sin FK a propósito).';

-- RF-21: mejor resultado por módulo. El puntaje determina monedas (RF-25).
CREATE TABLE quiz_results (
  user_id         uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module_key      text        NOT NULL,
  best_correct    smallint    NOT NULL,
  best_total      smallint    NOT NULL,
  -- Porcentaje entero redondeado, derivado (evita inconsistencias).
  best_score_pct  smallint    GENERATED ALWAYS AS
                    (((best_correct * 100) + (best_total / 2)) / best_total) STORED,
  passed          boolean     NOT NULL,
  attempts        integer     NOT NULL DEFAULT 1,
  best_at         timestamptz NOT NULL,
  last_attempt_at timestamptz NOT NULL,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, module_key),
  CONSTRAINT quiz_results_key_len  CHECK (char_length(module_key) BETWEEN 1 AND 100),
  CONSTRAINT quiz_results_range    CHECK (best_total > 0 AND best_correct BETWEEN 0 AND best_total),
  CONSTRAINT quiz_results_attempts CHECK (attempts >= 1)
);
COMMENT ON TABLE quiz_results IS
  'RF-21/RF-31. Un renglón por módulo con el mejor puntaje. El umbral de aprobación (RF-21) está en content_modules.pass_threshold_pct.';

-- -----------------------------------------------------------------------------
-- Libro de monedas — SOLO-ANEXAR (RNF-4, RF-25, RF-27).
-- * entry_id lo genera el CLIENTE (UUIDv4): idempotencia y fusión (RF-31).
--   El backend inserta con ON CONFLICT (entry_id) DO NOTHING.
-- * Nunca UPDATE ni DELETE (trigger). La única excepción es la cascada de
--   eliminación de cuenta (RF-32).
-- * Saldo = SUM(amount); no se almacena (vista coin_balance).
-- * Monedas SOLO por: lectura completa de lección y resultado del quiz (RNF-4);
--   gasto SOLO por desbloqueo de formato (RF-26). No hay otro tipo.
-- Montos de recompensa, tope diario y recompensa de repetición: [PENDIENTE]
-- (RF-25 no define cifras); se validan en backend, no hay constantes aquí.
-- -----------------------------------------------------------------------------
CREATE TABLE coin_ledger (
  entry_id    uuid        PRIMARY KEY,                       -- generado en el cliente
  user_id     uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind        text        NOT NULL,
  amount      integer     NOT NULL,                          -- >0 ingreso, <0 gasto
  -- Lección (earn_lesson_*), módulo (earn_quiz_*) o formato (spend_format).
  ref_key     text        NOT NULL,
  occurred_at timestamptz NOT NULL,                          -- reloj del cliente (informativo)
  received_at timestamptz NOT NULL DEFAULT now(),            -- reloj del servidor (base del tope diario)
  CONSTRAINT coin_ledger_kind CHECK (kind IN
    ('earn_lesson_first', 'earn_lesson_repeat',
     'earn_quiz_first',   'earn_quiz_repeat',
     'spend_format')),
  CONSTRAINT coin_ledger_sign CHECK (
    (kind = 'spend_format' AND amount < 0) OR
    (kind <> 'spend_format' AND amount > 0)),
  CONSTRAINT coin_ledger_ref_len CHECK (char_length(ref_key) BETWEEN 1 AND 100),
  -- Para la FK compuesta de unlocked_formats.
  CONSTRAINT coin_ledger_entry_user_ref UNIQUE (entry_id, user_id, ref_key, kind)
);
COMMENT ON TABLE coin_ledger IS
  'RNF-4/RF-25/RF-27. Solo-anexar. entry_id generado en cliente. Sin saldo almacenado.';

CREATE INDEX coin_ledger_user_time_idx ON coin_ledger (user_id, received_at, entry_id);

-- RF-25 "recompensa completa solo la primera vez": como máximo UN ingreso
-- "first" por (usuaria, lección|módulo).
CREATE UNIQUE INDEX coin_ledger_one_first_reward
  ON coin_ledger (user_id, kind, ref_key)
  WHERE kind IN ('earn_lesson_first', 'earn_quiz_first');

-- Un formato solo se paga una vez por usuaria (RF-26).
CREATE UNIQUE INDEX coin_ledger_one_spend_per_format
  ON coin_ledger (user_id, ref_key)
  WHERE kind = 'spend_format';

-- Solo-anexar: prohíbe UPDATE y DELETE directos.
-- El DELETE solo se permite cuando la usuaria dueña YA no existe en users, es
-- decir, durante la cascada de DELETE FROM users (RF-32).
CREATE FUNCTION coin_ledger_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'coin_ledger es de solo-anexar (RNF-4): UPDATE prohibido'
      USING ERRCODE = 'restrict_violation';
  ELSIF TG_OP = 'DELETE' THEN
    IF EXISTS (SELECT 1 FROM users WHERE id = OLD.user_id) THEN
      RAISE EXCEPTION 'coin_ledger es de solo-anexar (RNF-4): DELETE prohibido'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  ELSE -- TRUNCATE
    RAISE EXCEPTION 'coin_ledger es de solo-anexar (RNF-4): TRUNCATE prohibido'
      USING ERRCODE = 'restrict_violation';
  END IF;
END $$;

CREATE TRIGGER coin_ledger_no_update BEFORE UPDATE ON coin_ledger
  FOR EACH ROW EXECUTE FUNCTION coin_ledger_append_only();
CREATE TRIGGER coin_ledger_no_delete BEFORE DELETE ON coin_ledger
  FOR EACH ROW EXECUTE FUNCTION coin_ledger_append_only();
CREATE TRIGGER coin_ledger_no_truncate BEFORE TRUNCATE ON coin_ledger
  FOR EACH STATEMENT EXECUTE FUNCTION coin_ledger_append_only();

-- Saldo nunca negativo (RNF-4: "gastar únicamente según las reglas").
-- Restricción DIFERIDA: se evalúa al COMMIT, de modo que una fusión que inserta
-- ingresos y gastos en una sola transacción no depende del orden de inserción.
CREATE FUNCTION coin_ledger_check_balance() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  v_balance bigint;
BEGIN
  SELECT COALESCE(SUM(amount), 0) INTO v_balance
    FROM coin_ledger WHERE user_id = NEW.user_id;
  IF v_balance < 0 THEN
    RAISE EXCEPTION 'saldo de monedas negativo (RNF-4) para la usuaria %', NEW.user_id
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;

CREATE CONSTRAINT TRIGGER coin_ledger_balance_nonneg
  AFTER INSERT ON coin_ledger
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW WHEN (NEW.amount < 0)
  EXECUTE FUNCTION coin_ledger_check_balance();

-- Saldo derivado (RF-25/RF-27). Las usuarias sin movimientos no aparecen: el
-- backend debe tratar la ausencia como saldo 0.
CREATE VIEW coin_balance AS
SELECT user_id,
       SUM(amount)                                 AS balance,
       COALESCE(SUM(amount) FILTER (WHERE amount > 0), 0)  AS total_earned,
       COALESCE(-SUM(amount) FILTER (WHERE amount < 0), 0) AS total_spent,
       COUNT(*)                                    AS entries,
       MAX(received_at)                            AS last_entry_at
  FROM coin_ledger
 GROUP BY user_id;

-- Formatos desbloqueados con monedas (RF-26/RF-27). Los formatos GRATUITOS no
-- se registran aquí: siempre disponibles (RF-12). Cada desbloqueo está atado a
-- su asiento de gasto: misma usuaria, mismo formato y kind='spend_format'.
CREATE TABLE unlocked_formats (
  user_id         uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  format_key      text        NOT NULL,
  ledger_entry_id uuid        NOT NULL,
  ledger_kind     text        NOT NULL DEFAULT 'spend_format',
  unlocked_at     timestamptz NOT NULL,
  PRIMARY KEY (user_id, format_key),
  CONSTRAINT unlocked_formats_kind CHECK (ledger_kind = 'spend_format'),
  CONSTRAINT unlocked_formats_ledger_fk
    FOREIGN KEY (ledger_entry_id, user_id, format_key, ledger_kind)
    REFERENCES coin_ledger (entry_id, user_id, ref_key, kind),
  CONSTRAINT unlocked_formats_ledger_unique UNIQUE (ledger_entry_id)
);
COMMENT ON TABLE unlocked_formats IS
  'RF-26/RF-27/RF-31. Un desbloqueo = un asiento spend_format del libro (RNF-4).';

-- =============================================================================
-- 3. ADMINISTRACIÓN (RF-37) — personal del equipo, separado de las usuarias
-- =============================================================================

-- Roles mínimos [PROPUESTA]:
--   editor    : crea/edita borradores de contenido.
--   publisher : lo anterior + publica versiones (content_releases).
--   owner     : lo anterior + gestiona administradores y lee la bitácora.
-- MFA y política de contraseñas del panel: [PENDIENTE] (security-engineer).
CREATE TABLE admin_users (
  id            uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext      NOT NULL,
  password_hash text        NOT NULL,
  role          text        NOT NULL DEFAULT 'editor',
  is_active     boolean     NOT NULL DEFAULT true,   -- desactivar en vez de borrar conserva la autoría
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz,
  CONSTRAINT admin_users_email_unique UNIQUE (email),
  CONSTRAINT admin_users_email_shape  CHECK (char_length(email) BETWEEN 3 AND 254
                                             AND position('@' IN email) > 1),
  CONSTRAINT admin_users_hash_shape   CHECK (char_length(password_hash) >= 20),
  CONSTRAINT admin_users_role         CHECK (role IN ('editor', 'publisher', 'owner'))
);
COMMENT ON TABLE admin_users IS
  'RF-37. Equipo autorizado; tabla distinta de users para que una usuaria nunca pueda ser administradora por error.';
CREATE TRIGGER admin_users_updated_at BEFORE UPDATE ON admin_users
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE admin_sessions (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id     uuid        NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  family_id    uuid        NOT NULL,
  token_hash   bytea       NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  expires_at   timestamptz NOT NULL,
  revoked_at   timestamptz,
  replaced_by  uuid        REFERENCES admin_sessions(id) ON DELETE SET NULL,
  CONSTRAINT admin_sessions_token_hash_unique UNIQUE (token_hash),
  CONSTRAINT admin_sessions_token_hash_len    CHECK (octet_length(token_hash) = 32),
  CONSTRAINT admin_sessions_expiry            CHECK (expires_at > created_at)
);
CREATE INDEX admin_sessions_admin_idx   ON admin_sessions (admin_id);
CREATE INDEX admin_sessions_expires_idx ON admin_sessions (expires_at);

-- Bitácora de auditoría (RF-37): solo-anexar. Registra acciones de
-- ADMINISTRACIÓN sobre el contenido. NUNCA registra datos de usuarias finales
-- (ni siquiera su eliminación: ver account_deletions) ni incidentes.
CREATE TABLE audit_log (
  id           bigint      GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  occurred_at  timestamptz NOT NULL DEFAULT now(),
  admin_id     uuid        REFERENCES admin_users(id) ON DELETE SET NULL,
  admin_email  text        NOT NULL,        -- instantánea: sobrevive si se elimina al admin
  action       text        NOT NULL,        -- p. ej. 'lesson.update', 'release.publish', 'admin.create'
  entity_type  text        NOT NULL,
  entity_key   text,                        -- clave estable del contenido afectado
  detail       jsonb       NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT audit_log_action_len CHECK (char_length(action) BETWEEN 1 AND 100),
  CONSTRAINT audit_log_detail_obj CHECK (jsonb_typeof(detail) = 'object')
);
CREATE INDEX audit_log_time_idx   ON audit_log (occurred_at DESC);
CREATE INDEX audit_log_admin_idx  ON audit_log (admin_id);
CREATE INDEX audit_log_entity_idx ON audit_log (entity_type, entity_key);

-- Solo-anexar, con una única excepción: poner admin_id en NULL cuando se
-- elimina al administrador (ON DELETE SET NULL); el resto de columnas es inmutable.
CREATE FUNCTION audit_log_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.admin_id IS NULL
       AND (to_jsonb(NEW) - 'admin_id') = (to_jsonb(OLD) - 'admin_id') THEN
      RETURN NEW;
    END IF;
    RAISE EXCEPTION 'audit_log es de solo-anexar: UPDATE prohibido'
      USING ERRCODE = 'restrict_violation';
  ELSIF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'audit_log es de solo-anexar: DELETE prohibido'
      USING ERRCODE = 'restrict_violation';
  ELSE
    RAISE EXCEPTION 'audit_log es de solo-anexar: TRUNCATE prohibido'
      USING ERRCODE = 'restrict_violation';
  END IF;
END $$;

CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_append_only();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION audit_log_append_only();
-- Retención de la bitácora: [PENDIENTE].

-- =============================================================================
-- 4. CONTENIDO VERSIONADO (RF-37; consumido por RF-02, RF-12, RF-20, RF-21, RF-26, RF-36)
--
-- Modelo de dos capas [PROPUESTA]:
--  (a) tablas de TRABAJO normalizadas, editables por el panel, con status:
--        draft     = en edición, NO entra en la próxima publicación
--        published = entra en la próxima publicación
--        archived  = retirado (se conserva por historial; no se publica)
--  (b) content_releases: instantáneas INMUTABLES numeradas (versión de
--      publicación). `manifest` es el JSON versionado que consume el cliente y
--      tiene el MISMO esquema que los paquetes JSON del repo en Fases 1-6
--      (ver tipos ContentManifest en indexeddb-schema.md).
--  El cliente sólo ve la última release; nunca las tablas de trabajo.
--
-- Fuera de este esquema (no están en RF-37): guías RF-03/RF-11 y FAQ RF-34
-- permanecen como contenido estático del repo [PENDIENTE confirmar]; el manifiesto
-- admite añadir colecciones sin romper clientes (campo schemaVersion).
-- =============================================================================

CREATE TABLE content_releases (
  version         integer     GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  manifest        jsonb       NOT NULL,
  manifest_sha256 bytea       NOT NULL,
  notes           text,
  published_by    uuid        REFERENCES admin_users(id) ON DELETE SET NULL,
  published_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT content_releases_manifest_obj CHECK (jsonb_typeof(manifest) = 'object'),
  CONSTRAINT content_releases_sha_len      CHECK (octet_length(manifest_sha256) = 32)
);
COMMENT ON TABLE content_releases IS
  'RF-37/RF-36. Instantánea inmutable = versión de publicación. Los clientes comparan su versión instalada con la última.';

-- Releases inmutables (solo se permite anular published_by al borrar al admin).
CREATE FUNCTION content_releases_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.published_by IS NULL
     AND (to_jsonb(NEW) - 'published_by') = (to_jsonb(OLD) - 'published_by') THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'content_releases es inmutable: % prohibido', TG_OP
    USING ERRCODE = 'restrict_violation';
END $$;

CREATE TRIGGER content_releases_no_update BEFORE UPDATE ON content_releases
  FOR EACH ROW EXECUTE FUNCTION content_releases_immutable();
CREATE TRIGGER content_releases_no_delete BEFORE DELETE ON content_releases
  FOR EACH ROW EXECUTE FUNCTION content_releases_immutable();
CREATE TRIGGER content_releases_no_truncate BEFORE TRUNCATE ON content_releases
  FOR EACH STATEMENT EXECUTE FUNCTION content_releases_immutable();

-- Módulos (RF-20). Las claves son opacas (p. ej. 'm1'); se recomienda no usar
-- slugs descriptivos porque el progreso las guarda en claro en el dispositivo.
CREATE TABLE content_modules (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  key                 text        NOT NULL,
  title               text        NOT NULL,
  summary             text,
  position            integer     NOT NULL DEFAULT 0,
  -- RF-21 "puntaje mínimo para aprobar". Valor: [PENDIENTE]. NULL = sin definir;
  -- un módulo publicado con NULL aparece en content_publish_problems.
  pass_threshold_pct  smallint,
  status              text        NOT NULL DEFAULT 'draft',
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  updated_by          uuid        REFERENCES admin_users(id) ON DELETE SET NULL,
  CONSTRAINT content_modules_key_unique UNIQUE (key),
  CONSTRAINT content_modules_key_shape  CHECK (key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  CONSTRAINT content_modules_status     CHECK (status IN ('draft', 'published', 'archived')),
  CONSTRAINT content_modules_threshold  CHECK (pass_threshold_pct IS NULL OR pass_threshold_pct BETWEEN 0 AND 100)
);

-- Lecciones cortas (RF-20). is_basic marca las "lecciones básicas" que deben
-- funcionar sin conexión (RF-36/RNF-7) [SUPOSICIÓN: el documento no define cuáles].
CREATE TABLE content_lessons (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id  uuid        NOT NULL REFERENCES content_modules(id) ON DELETE CASCADE,
  key        text        NOT NULL,
  title      text        NOT NULL,
  position   integer     NOT NULL DEFAULT 0,
  is_basic   boolean     NOT NULL DEFAULT false,
  status     text        NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid        REFERENCES admin_users(id) ON DELETE SET NULL,
  CONSTRAINT content_lessons_key_unique UNIQUE (key),
  CONSTRAINT content_lessons_key_shape  CHECK (key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  CONSTRAINT content_lessons_status     CHECK (status IN ('draft', 'published', 'archived'))
);
CREATE INDEX content_lessons_module_idx ON content_lessons (module_id, position);

-- Secciones de una lección: unidad de "vista" para RF-22.
CREATE TABLE content_sections (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id  uuid        NOT NULL REFERENCES content_lessons(id) ON DELETE CASCADE,
  key        text        NOT NULL,
  title      text,
  body_md    text        NOT NULL,           -- Markdown restringido (sin HTML); sanitización en cliente
  position   integer     NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid        REFERENCES admin_users(id) ON DELETE SET NULL,
  CONSTRAINT content_sections_key_unique UNIQUE (lesson_id, key),
  CONSTRAINT content_sections_key_shape  CHECK (key ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
);
CREATE INDEX content_sections_lesson_idx ON content_sections (lesson_id, position);

-- Preguntas del quiz final de módulo (RF-21).
CREATE TABLE content_questions (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  module_id   uuid        NOT NULL REFERENCES content_modules(id) ON DELETE CASCADE,
  key         text        NOT NULL,
  prompt      text        NOT NULL,
  explanation text,                           -- retroalimentación (RF-21)
  position    integer     NOT NULL DEFAULT 0,
  status      text        NOT NULL DEFAULT 'draft',
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  uuid        REFERENCES admin_users(id) ON DELETE SET NULL,
  CONSTRAINT content_questions_key_unique UNIQUE (module_id, key),
  CONSTRAINT content_questions_key_shape  CHECK (key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  CONSTRAINT content_questions_status     CHECK (status IN ('draft', 'published', 'archived'))
);
CREATE INDEX content_questions_module_idx ON content_questions (module_id, position);

-- Opciones. [SUPOSICIÓN] opción única correcta por pregunta (RF-21 no lo define).
-- El índice parcial garantiza A LO MÁS una; "al menos una" se revisa en
-- content_publish_problems antes de publicar.
CREATE TABLE content_question_options (
  id          uuid    PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid    NOT NULL REFERENCES content_questions(id) ON DELETE CASCADE,
  key         text    NOT NULL,
  text        text    NOT NULL,
  is_correct  boolean NOT NULL DEFAULT false,
  position    integer NOT NULL DEFAULT 0,
  CONSTRAINT content_options_key_unique UNIQUE (question_id, key),
  CONSTRAINT content_options_key_shape  CHECK (key ~ '^[a-z0-9][a-z0-9_-]{0,63}$')
);
CREATE UNIQUE INDEX content_options_one_correct
  ON content_question_options (question_id) WHERE is_correct;

-- Directorio de ayuda (RF-02). "Datos verificados y actualizables": se registra
-- la fecha de última verificación. Los números 55 5533 5533 y 088 son datos
-- iniciales de contenido, no del esquema. Las URLs verificadas por el verificador
-- de enlaces (RF-24) NO se almacenan.
CREATE TABLE content_help_entries (
  id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  key              text        NOT NULL,
  name             text        NOT NULL,
  description      text,
  phone            text,                       -- llamar (RF-02)
  sms_number       text,                       -- escribir por SMS
  whatsapp_number  text,                       -- escribir por WhatsApp
  web_url          text,
  availability     text,                       -- horario, p. ej. '24 h'
  last_verified_at date,                       -- RF-02 "verificados"
  position         integer     NOT NULL DEFAULT 0,
  status           text        NOT NULL DEFAULT 'draft',
  updated_at       timestamptz NOT NULL DEFAULT now(),
  updated_by       uuid        REFERENCES admin_users(id) ON DELETE SET NULL,
  CONSTRAINT content_help_key_unique UNIQUE (key),
  CONSTRAINT content_help_key_shape  CHECK (key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  CONSTRAINT content_help_status     CHECK (status IN ('draft', 'published', 'archived')),
  CONSTRAINT content_help_contact    CHECK (phone IS NOT NULL OR sms_number IS NOT NULL
                                            OR whatsapp_number IS NOT NULL OR web_url IS NOT NULL),
  CONSTRAINT content_help_web_scheme CHECK (web_url IS NULL OR web_url ~ '^https?://')
);

-- Formatos de denuncia (RF-12 gratuitos, RF-26 adicionales).
--  * RF-26: un formato solo cambia la PRESENTACIÓN, no el contenido => la
--    columna `presentation` es un JSON de estilo (tipografía, encabezado...);
--    la estructura/contenido de la denuncia es común y vive en el código (RF-10).
--  * RF-12: gratuitos siempre disponibles; el neutro no muestra marca Contigo.
--  * RF-26: precio en monedas solo para los de pago; sin cajas sorpresa => precio fijo.
CREATE TABLE content_report_formats (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  key          text        NOT NULL,
  name         text        NOT NULL,
  description  text,
  is_free      boolean     NOT NULL DEFAULT true,
  price_coins  integer,
  is_neutral   boolean     NOT NULL DEFAULT false,   -- RF-12: sin marca Contigo
  presentation jsonb       NOT NULL DEFAULT '{}'::jsonb,
  position     integer     NOT NULL DEFAULT 0,
  status       text        NOT NULL DEFAULT 'draft',
  updated_at   timestamptz NOT NULL DEFAULT now(),
  updated_by   uuid        REFERENCES admin_users(id) ON DELETE SET NULL,
  CONSTRAINT content_formats_key_unique UNIQUE (key),
  CONSTRAINT content_formats_key_shape  CHECK (key ~ '^[a-z0-9][a-z0-9_-]{0,63}$'),
  CONSTRAINT content_formats_status     CHECK (status IN ('draft', 'published', 'archived')),
  CONSTRAINT content_formats_presentation CHECK (jsonb_typeof(presentation) = 'object'),
  CONSTRAINT content_formats_price      CHECK (
    (is_free AND price_coins IS NULL) OR (NOT is_free AND price_coins IS NOT NULL AND price_coins > 0)),
  CONSTRAINT content_formats_neutral_free CHECK (NOT is_neutral OR is_free)
);
COMMENT ON TABLE content_report_formats IS
  'RF-12/RF-26. Solo presentación. Un formato gratuito nunca tiene precio ni requisito de lecciones.';

-- updated_at automático en tablas de contenido editables.
CREATE TRIGGER content_modules_updated_at   BEFORE UPDATE ON content_modules          FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER content_lessons_updated_at   BEFORE UPDATE ON content_lessons          FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER content_sections_updated_at  BEFORE UPDATE ON content_sections         FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER content_questions_updated_at BEFORE UPDATE ON content_questions        FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER content_help_updated_at      BEFORE UPDATE ON content_help_entries     FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TRIGGER content_formats_updated_at   BEFORE UPDATE ON content_report_formats   FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Comprobaciones previas a publicar (el backend debe exigir 0 filas antes de
-- crear una release). Solo lectura.
CREATE VIEW content_publish_problems AS
  SELECT 'module'::text AS entity_type, m.key AS entity_key,
         'módulo publicado sin pass_threshold_pct (RF-21)'::text AS problem
    FROM content_modules m
   WHERE m.status = 'published' AND m.pass_threshold_pct IS NULL
  UNION ALL
  SELECT 'question', q.key,
         'pregunta publicada sin exactamente una opción correcta (RF-21)'
    FROM content_questions q
   WHERE q.status = 'published'
     AND (SELECT count(*) FROM content_question_options o
           WHERE o.question_id = q.id AND o.is_correct) <> 1
  UNION ALL
  SELECT 'question', q.key, 'pregunta publicada con menos de 2 opciones (RF-21)'
    FROM content_questions q
   WHERE q.status = 'published'
     AND (SELECT count(*) FROM content_question_options o WHERE o.question_id = q.id) < 2
  UNION ALL
  SELECT 'lesson', l.key, 'lección publicada sin secciones (RF-22)'
    FROM content_lessons l
   WHERE l.status = 'published'
     AND NOT EXISTS (SELECT 1 FROM content_sections s WHERE s.lesson_id = l.id)
  UNION ALL
  SELECT 'lesson', l.key, 'lección publicada dentro de un módulo no publicado'
    FROM content_lessons l JOIN content_modules m ON m.id = l.module_id
   WHERE l.status = 'published' AND m.status <> 'published'
  UNION ALL
  SELECT 'question', q.key, 'pregunta publicada dentro de un módulo no publicado'
    FROM content_questions q JOIN content_modules m ON m.id = q.module_id
   WHERE q.status = 'published' AND m.status <> 'published';

-- =============================================================================
-- 5. MANTENIMIENTO / RETENCIÓN  [PROPUESTA — valores a confirmar]
-- =============================================================================
-- Elimina datos operativos caducados. Se invoca desde un job periódico.
-- Parámetros por defecto propuestos (no definidos por ningún RF):
--   sesiones vencidas/revocadas: 30 días tras vencer; contadores de login: 2 días;
--   lápidas de cuentas eliminadas: 35 días (= retención máxima de respaldos 30 d + margen).
CREATE FUNCTION purge_operational_data(
  p_session_grace    interval DEFAULT interval '30 days',
  p_throttle_max_age interval DEFAULT interval '2 days',
  p_tombstone_ttl    interval DEFAULT interval '35 days'
) RETURNS TABLE (sessions_deleted bigint, admin_sessions_deleted bigint,
                 throttle_deleted bigint, tombstones_deleted bigint)
LANGUAGE plpgsql AS $$
DECLARE
  a bigint; b bigint; c bigint; d bigint;
BEGIN
  DELETE FROM sessions
   WHERE expires_at < now() - p_session_grace
      OR revoked_at < now() - p_session_grace;
  GET DIAGNOSTICS a = ROW_COUNT;

  DELETE FROM admin_sessions
   WHERE expires_at < now() - p_session_grace
      OR revoked_at < now() - p_session_grace;
  GET DIAGNOSTICS b = ROW_COUNT;

  DELETE FROM login_throttle
   WHERE window_started_at < now() - p_throttle_max_age
     AND (locked_until IS NULL OR locked_until < now());
  GET DIAGNOSTICS c = ROW_COUNT;

  DELETE FROM account_deletions WHERE deleted_at < now() - p_tombstone_ttl;
  GET DIAGNOSTICS d = ROW_COUNT;

  RETURN QUERY SELECT a, b, c, d;
END $$;

-- =============================================================================
-- 6. PRIVILEGIOS  [PROPUESTA — ejecutar por el DBA, NO forma parte de la migración]
-- Roles de aplicación sugeridos (ejemplo; descomentar y adaptar):
--
--   CREATE ROLE contigo_app LOGIN;     -- API pública
--   GRANT SELECT, INSERT, UPDATE, DELETE ON users, sessions, login_throttle,
--         lesson_progress, quiz_results, unlocked_formats TO contigo_app;
--   GRANT SELECT, INSERT ON coin_ledger TO contigo_app;      -- sin UPDATE/DELETE (RNF-4)
--   GRANT DELETE ON users TO contigo_app;                    -- RF-32 (cascada)
--   GRANT SELECT ON coin_balance, content_releases TO contigo_app;
--   GRANT INSERT ON account_deletions TO contigo_app;        -- lo escribe el trigger
--   -- La API pública NO debe tener acceso a content_* de trabajo, admin_* ni audit_log.
--
--   CREATE ROLE contigo_admin LOGIN;   -- API del panel (Fase 7)
--   GRANT SELECT, INSERT, UPDATE, DELETE ON content_modules, content_lessons,
--         content_sections, content_questions, content_question_options,
--         content_help_entries, content_report_formats, admin_sessions TO contigo_admin;
--   GRANT SELECT, INSERT ON content_releases, audit_log TO contigo_admin;
--   GRANT SELECT, INSERT, UPDATE, DELETE ON admin_users TO contigo_admin;
--   -- contigo_admin NO tiene acceso a tablas de usuarias.
-- (Nota: el trigger users_record_deletion y los ON DELETE de FK se ejecutan con
--  los privilegios del dueño de la tabla; revisar con el DBA si se separan dueños.)
-- =============================================================================

