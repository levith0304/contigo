# Contigo — Esquema PostgreSQL 16 (Fase 0)

Rol: database-engineer. Estado: **[PROPUESTA]**, pendiente de aprobación. Archivo SQL: `postgres-schema.sql`.
Fuente: `docs/requerimientos.md`. Marcas: [CONFIRMADO] viene del documento; [SUPOSICIÓN], [PROPUESTA], [PENDIENTE] según se indica.

## Verificación

Se cargó el SQL completo en una instancia temporal de **PostgreSQL 16.15** (`initdb` + `pg_ctl` + `psql`, ON_ERROR_STOP) sin errores, y se ejecutaron pruebas de comportamiento (ver abajo). Lo **no** probado: rendimiento, carga concurrente, la sección 6 de privilegios (está comentada), ni la integración con el backend.

Pruebas ejecutadas y resultado observado: correo único sin distinguir mayúsculas (citext); inserción idempotente con `ON CONFLICT (entry_id) DO NOTHING`; segundo ingreso `first` para la misma lección rechazado; signo incoherente rechazado; gasto mayor al saldo rechazado **al COMMIT**; gasto + desbloqueo válidos en una transacción; desbloqueo con asiento de otro formato o de un ingreso rechazado (FK compuesta); UPDATE/DELETE sobre `coin_ledger` rechazados; formato gratuito con precio y formato neutro de pago rechazados; opción correcta duplicada rechazada; `content_publish_problems` detecta módulo sin umbral, pregunta con una sola opción y lección sin secciones; `audit_log` rechaza UPDATE pero admite el `SET NULL` al borrar un admin; `DELETE FROM users` borra en cascada sesiones, progreso, quiz, libro y formatos y deja solo una lápida (uuid + fecha); `purge_operational_data` ejecutada. `TRUNCATE coin_ledger` falló por la FK de `unlocked_formats` antes de llegar al trigger propio (el trigger de TRUNCATE existe pero no se probó de forma aislada).

## Diagrama ER

```mermaid
erDiagram
  users ||--o{ sessions : "CASCADE"
  users ||--o{ lesson_progress : "CASCADE"
  users ||--o{ quiz_results : "CASCADE"
  users ||--o{ coin_ledger : "CASCADE"
  users ||--o{ unlocked_formats : "CASCADE"
  coin_ledger ||--o| unlocked_formats : "FK compuesta (entrada,usuaria,formato,kind)"
  users ||..o{ account_deletions : "trigger: solo uuid+fecha"

  admin_users ||--o{ admin_sessions : "CASCADE"
  admin_users ||--o{ audit_log : "SET NULL"
  admin_users ||--o{ content_releases : "SET NULL (published_by)"
  admin_users ||--o{ content_modules : "SET NULL (updated_by)"

  content_modules ||--o{ content_lessons : "CASCADE"
  content_lessons ||--o{ content_sections : "CASCADE"
  content_modules ||--o{ content_questions : "CASCADE"
  content_questions ||--o{ content_question_options : "CASCADE"

  login_throttle { text scope  bytea key_hash }
  content_help_entries { text key }
  content_report_formats { text key }
```

Referencias **sin FK a propósito** (por clave estable de contenido): `lesson_progress.lesson_key`, `quiz_results.module_key`, `coin_ledger.ref_key`, `unlocked_formats.format_key` ↔ `content_*.key`. Motivo: en Fases 1-6 el contenido vive en JSON del repo y no en la BD; el respaldo (RF-31) debe funcionar igual.

## Decisiones

1. **RF-31 por construcción**: no hay tabla de incidentes, evidencias, expedientes, contactos, PIN ni preferencias. Revisión de PR: cualquier tabla nueva con esos datos se rechaza.
2. **Usuarias (RNF-5)**: `users` = `id`, `email` (citext), `password_hash`, `created_at`, `updated_at`. Sin IP, dispositivo, nombre ni teléfono. `sessions` guarda solo SHA-256 del refresh token, sin IP/user-agent.
3. **Límite de intentos (RF-30)** en `login_throttle`: contadores por `HMAC(pepper, correo|ip)`; sin FK a `users` (no revela si el correo existe; RF-30 lo exige) y sin datos en claro. Umbrales y ventanas: [PENDIENTE].
4. **Libro de monedas (RNF-4/RF-25/RF-27)**: `entry_id` uuid generado en cliente (idempotencia y fusión RF-31). Solo-anexar por triggers (UPDATE/DELETE/TRUNCATE prohibidos; DELETE permitido únicamente cuando la dueña ya no existe, es decir, en la cascada de RF-32). Saldo derivado (`coin_balance`), nunca almacenado; saldo no negativo por constraint trigger **diferido**. Cinco tipos de asiento: `earn_lesson_first|repeat`, `earn_quiz_first|repeat`, `spend_format` ([CONFIRMADO] RNF-4: solo se acredita por lección completa y resultado del quiz). Índices únicos parciales: un solo `first` por lección/módulo y un solo gasto por formato.
5. **Desbloqueos (RF-26/27)**: cada fila de `unlocked_formats` apunta con FK compuesta a su asiento de gasto (misma usuaria, mismo formato, `kind=spend_format`). Los formatos gratuitos no se registran (RF-12: siempre disponibles).
6. **Contenido en dos capas [PROPUESTA]**: tablas de trabajo con `status` (`draft|published|archived`) + `content_releases` inmutable cuyo `manifest` jsonb es lo que consume el cliente (mismo esquema que los paquetes del repo). La "versión de publicación" es `content_releases.version`. Vista `content_publish_problems` debe estar vacía antes de publicar. Claves de contenido opacas (`^[a-z0-9][a-z0-9_-]{0,63}$`), recomendadas no descriptivas (ver riesgo en indexeddb-schema.md).
7. **Administración (RF-37)**: `admin_users` separada de `users`; roles mínimos `editor|publisher|owner` [PROPUESTA]; `audit_log` solo-anexar (excepción: `admin_id` → NULL al borrar un admin, con `admin_email` como instantánea). La bitácora **nunca** registra datos de usuarias.
8. **URLs verificadas (RF-24)**: no se almacenan.
9. **Extensión**: solo `citext` (contrib estándar, "trusted" desde PG13). `gen_random_uuid()` es nativo. Si la plataforma gestionada no la ofrece, alternativa: `text` + índice único sobre `lower(email)`.
10. **Enumeraciones** como `text + CHECK` (evolucionan con una migración simple).

## Trazabilidad tabla → requisito

| Tabla / objeto | RF / RNF |
|---|---|
| `users`, `account_deletions` | RF-29, RF-32, RNF-5 |
| `sessions` | RF-30, RNF-1 (tokens solo hash) |
| `login_throttle` | RF-30 |
| `lesson_progress` | RF-22, RF-31 |
| `quiz_results` | RF-21, RF-31 |
| `coin_ledger`, `coin_balance` | RF-25, RF-27, RF-31, RNF-4 |
| `unlocked_formats` | RF-26, RF-27, RF-31 |
| `content_modules/lessons/sections` | RF-20, RF-22 (secciones), RF-36 (`is_basic`), RF-37 |
| `content_questions/options` | RF-21, RF-37 |
| `content_help_entries` | RF-02, RF-37 |
| `content_report_formats` | RF-12, RF-26, RF-37 |
| `content_releases` | RF-37, RF-36 (versión instalada/offline) |
| `admin_users`, `admin_sessions`, `audit_log` | RF-37 |
| `purge_operational_data` | RF-32 (lápidas), RNF-5 (minimización) |
| *Sin tabla* | RF-28/RNF-2/RNF-3 (pagos) y RF-38 (estadísticas): fuera de alcance. Extensión futura compatible: tablas nuevas `payment_*` (sin datos de tarjeta; sin FK a progreso de incidentes, que no existe) y `usage_events_agg` (solo contadores agregados). No se crean ahora. |

## Política de fusión multi-dispositivo (RF-31) [PROPUESTA]

| Dato | Regla |
|---|---|
| Lecciones | unión de `sections_read`; `completed_at` = menor no nulo |
| Quiz | mejor `best_score_pct`; `attempts` = máximo; `passed` = OR |
| Libro de monedas | unión por `entry_id` (`ON CONFLICT DO NOTHING`); el cliente envía todo y el servidor devuelve la unión |
| Formatos | unión |

**Conflicto abierto [PENDIENTE]**: dos dispositivos sin conexión pueden acreditar ambos la recompensa "first" de la misma lección con `entry_id` distintos. El índice único rechaza el segundo. Propuesta: el backend lo degrada a `*_repeat` (monto de repetición) en lugar de rechazar, y el cliente reemplaza su copia local al sincronizar. Esto exige que la restauración permita corregir asientos locales y es una excepción a "solo-anexar en cliente"; requiere decisión de producto. Si tras degradar un asiento el saldo quedara negativo por un gasto ya hecho, la transacción de fusión falla por la regla de saldo ≥ 0; cómo resolverlo es [PENDIENTE] (no hay solución implementada).

**Límite de confianza [CONFIRMADO por diseño]**: lecturas y quiz ocurren en el cliente (RF-22, RF-21), por lo que el servidor no puede probar que una recompensa fue merecida. RNF-4 se garantiza en el servidor solo en lo estructural (signos, unicidad, saldo ≥ 0) y por validación del backend (montos máximos, tope diario por `received_at` en zona `America/Mexico_City` [SUPOSICIÓN]). Los montos y el tope son [PENDIENTE] (RF-25 no da cifras).

## Eliminación de cuenta y retención (RF-32)

- **Eliminar cuenta** = `DELETE FROM users WHERE id = $1` en una transacción (tras doble confirmación en la app). Cascada real a `sessions`, `lesson_progress`, `quiz_results`, `coin_ledger`, `unlocked_formats`. No hay soft delete.
- **Residual aceptado [PROPUESTA]**: `account_deletions(user_id, deleted_at)`; solo uuid aleatorio, sin correo. Se purga a los 35 días.
- **`login_throttle`**: contiene HMAC de correo, no datos en claro. Al eliminar la cuenta el backend debería borrar la fila `scope='user_email'` de ese correo (conoce el correo en ese momento); si no, se purga a los 2 días.
- **Respaldos de la BD** [PROPUESTA]: retención máxima **30 días**, cifrados; los datos borrados persisten en ellos hasta que expiran; al restaurar uno hay que reaplicar `account_deletions`. Comunicar este plazo en el aviso de privacidad (RF-19) [PENDIENTE: texto legal].
- **Logs de aplicación/proxy**: no deben contener correos ni IP más allá de lo estrictamente operativo; retención [PENDIENTE] (backend/security).
- `audit_log` no contiene datos de usuarias; su retención es [PENDIENTE].
- Los datos locales del dispositivo **no** se tocan al eliminar la cuenta (RF-32: solo si la usuaria lo decide).
- Datos de administradores: se prefiere `is_active=false`; el borrado deja `admin_email` en `audit_log` (instantánea) — decisión legal [PENDIENTE].

## Qué datos NUNCA llegan al servidor (RF-08, RF-31, RNF-1)

Incidentes, evidencias (imágenes y enlaces), expedientes y PDF generados, contactos de confianza, PIN, llaves de cifrado y metadatos de cifrado, preferencias de accesibilidad (RF-33), versión discreta instalada (RF-15), resultados del verificador de perfiles (RF-23, no se almacena nada), y enlaces verificados (RF-24: el backend los reenvía a Google Safe Browsing y no los persiste; el aviso RF-19 debe decirlo). El servidor solo conoce: correo, hash, sesiones, y —con cuenta— progreso, monedas y formatos.

## Pendientes y notas para backend/security

- Verificación de correo y recuperación de contraseña: ningún RF las pide; sin ellas, una contraseña olvidada = cuenta inaccesible. [PENDIENTE producto].
- Privilegios por rol (sección 6 del SQL): comentada; recomendada.
- Contenido no cubierto por RF-37 (guías RF-03/RF-11, FAQ RF-34): se asume estático en el repo.
- Idempotencia/fusión: el contrato OpenAPI debe aceptar `entry_id` del cliente y devolver la unión.
