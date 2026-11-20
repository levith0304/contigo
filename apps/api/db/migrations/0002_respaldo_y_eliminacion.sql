-- =============================================================================
-- Fase 6 (RF-31 respaldo, RF-32 eliminar cuenta). Se aplica sobre 0001.
-- =============================================================================

-- Fecha del asiento en el día de Ciudad de México (`AAAA-MM-DD`), igual que el cliente
-- (`fase-5-decisiones.md`). `occurred_at` se rellena desde el mediodía de ese día.
-- Nota: esta migración asume que `coin_ledger` aún no tiene datos reales (no hay producción). Si
-- tuviera filas, el NOT NULL falla y hay que completar `occurred_on` antes, a mano; el libro
-- nunca se reescribe desde código (RNF-4).
ALTER TABLE coin_ledger ADD COLUMN occurred_on date NOT NULL;

-- Revisión del respaldo (base del ETag, `openapi.yaml` BackupState). Contador monótono por usuaria.
CREATE TABLE backup_revisions (
  user_id    uuid        PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision   integer     NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT backup_revisions_nonneg CHECK (revision >= 0)
);
COMMENT ON TABLE backup_revisions IS
  'RF-31. Contador del respaldo por usuaria (ETag). Sin datos personales.';

-- Retos de eliminación (RF-32, dos pasos). Solo guardan el id, quién lo pidió y cuándo caduca.
CREATE TABLE deletion_challenges (
  id         uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id    uuid        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  CONSTRAINT deletion_challenges_expiry CHECK (expires_at > created_at)
);
CREATE INDEX deletion_challenges_user_idx ON deletion_challenges (user_id);
COMMENT ON TABLE deletion_challenges IS
  'RF-32. Reto de un solo uso (5 min) para la segunda confirmación de eliminar cuenta.';
