-- =============================================================================
-- Fase 7 (RF-37): panel de administración y publicación de contenido. Se aplica sobre 0002.
-- =============================================================================

-- TOTP obligatorio (D-15). El secreto va cifrado con AES-256-GCM (llave fuera de la base).
-- `totp_last_step` impide reutilizar un código ya aceptado dentro de su ventana.
ALTER TABLE admin_users ADD COLUMN totp_secret_enc bytea;
ALTER TABLE admin_users ADD COLUMN totp_last_step bigint;

-- Fuente de la verificación de cada línea del directorio (D-18). El cliente exige fuente y fecha
-- juntas o ninguna de las dos.
ALTER TABLE content_help_entries ADD COLUMN source text;
ALTER TABLE content_help_entries ADD CONSTRAINT content_help_verified_pair
  CHECK ((source IS NULL) = (last_verified_at IS NULL));

-- Contenido que viaja en el paquete pero NO se edita en el panel (guías de RF-03/RF-11: fuera de
-- RF-37). Se siembra desde el contenido base del cliente.
CREATE TABLE content_static (
  key        text        PRIMARY KEY,
  data       jsonb       NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT content_static_key CHECK (key IN ('guides')),
  CONSTRAINT content_static_array CHECK (jsonb_typeof(data) = 'array')
);

-- Publicación firmada (ADR-003, `core/content/verify.ts`): se guardan los BYTES exactos del
-- paquete y del descriptor, y la firma. `manifest` (jsonb) queda para consultas.
ALTER TABLE content_releases ADD COLUMN package bytea;
ALTER TABLE content_releases ADD COLUMN descriptor bytea;
ALTER TABLE content_releases ADD COLUMN signature bytea;
ALTER TABLE content_releases ADD CONSTRAINT content_releases_signature_len
  CHECK (signature IS NULL OR octet_length(signature) = 64);

-- El contenido base del build es la versión 1. La primera publicación del panel debe ser más
-- nueva para que el cliente la instale (`activatePending` exige una versión mayor).
ALTER TABLE content_releases ALTER COLUMN version RESTART WITH 2;
