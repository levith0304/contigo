# Revisión de seguridad: Fase 6 (cuenta opcional, respaldo y eliminación)

> **Fecha:** 2026-11-19.
> **Quién la hizo:** el coordinador, sin agentes. **No es una auditoría externa.** El plan pide revisión de `security-engineer`; esta es la revisión interna del corte.
> **Base:** `docs/architecture/fase-6-decisiones.md`, `contracts/openapi.yaml`, `backend-skeleton.md`, `threat-model.md`.

## Alcance

- API: `apps/api/src/auth/*`, `apps/api/src/account/routes.ts`, `apps/api/src/backup/backup.ts`, migraciones `0001` y `0002`.
- Cliente: `apps/web/src/services/account.ts`, `apps/web/src/features/account/Account.tsx`, proxy de `apps/web/vite.config.ts`.

## Hallazgos

| # | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S6-1 | Media | Los límites de intentos (login, altas, respaldo, eliminación) están **en memoria del proceso**. Un reinicio o varias réplicas los reinician. | **Abierto.** Pasar a `login_throttle` (base) antes de publicar cuentas |
| S6-2 | Media | **Sin correo de recuperación** (D-14): perder la contraseña = perder el respaldo. Es una decisión, no un fallo, pero hay que avisarlo. | **Aceptado** por el responsable; la pantalla de cuenta lo dice antes de crearla |
| S6-3 | Media | El registro revela si un correo ya tiene cuenta (`409 email-unavailable`). Se mitiga con el límite de altas por IP (5 por hora). | **Aceptado** (D-14, `openapi.yaml`) |
| S6-4 | Media | La API **no sabe** si una lección se leyó ni valida el tope diario de repeticiones; la cadena de huellas del libro no se recalcula en el servidor. Un cliente modificado puede subir monedas que "ganó" sin leer. | **Aceptado** y documentado (`openapi.yaml`, suposiciones). La validación fuerte depende de rediseñar la fuente de verdad; no es un fallo nuevo |
| S6-5 | Baja | Usuario de la base: `contigo_app` es dueño de las tablas (S4-6). Una comprometida API podría borrar tablas. | **Abierto.** Separar el rol de migraciones del rol de la API antes del hospedaje (D1) |
| S6-6 | Baja | El reto de eliminación caduca a los 5 minutos, es de un solo uso y el borrado es en cascada. Verificado con prueba de reto vencido (410) y de frase incorrecta (422). | **Cerrado** en código |
| S6-7 | Baja | El token de acceso vive solo en memoria de la pestaña; el refresh token va en cookie `HttpOnly; Secure; SameSite=Strict; Path=/v1/auth`. El JavaScript no puede leerlo. | **Cerrado** en código |
| S6-8 | Informativa | El respaldo **no** envía incidentes, evidencias, expedientes ni contactos. El esquema de la API los rechaza (`additionalProperties: false`). Verificado con prueba. | **Cerrado** en código |
| S6-9 | Informativa | Con la cuenta apagada (sin `AUTH_TOKEN_KEY` o sin base) las rutas responden 503 y la ayuda sigue igual (RNF-7). Verificado con prueba y e2e. | **Cerrado** |

## Lo que se revisó y está bien

- Contraseñas con Argon2id (`node:crypto`), sin texto plano; verificación con hash ficticio cuando el correo no existe.
- Error de inicio de sesión idéntico para correo inexistente y contraseña incorrecta (prueba que compara la respuesta).
- JWT HS256 con audiencia y emisor propios; rechaza `alg: none`, otra audiencia y payload alterado (pruebas).
- CSRF en renovar y cerrar sesión: cookie `__Host-` más token firmado en la cabecera, y comprobación de `Origin`.
- Rotación del refresh token con detección de reutilización: el token viejo revoca la familia (prueba).
- Libro de monedas en el servidor: solo se agrega; saldo nunca negativo; duplicados de `entry_id` ignorados o reportados.
- Ninguna respuesta ni registro lleva la contraseña, el refresh token ni el token CSRF.

## Pendientes antes de publicar cuentas

1. S6-1: límites de intentos en la base.
2. S6-5: rol de base separado (migraciones frente a API).
3. Restauración en otro dispositivo (RF-31): implementada en el cliente (`services/restore.ts`), con los límites de `estado-fase-6.md` §2d. Falta una prueba de dos dispositivos reales.
4. Actualizar `openapi.yaml` con la forma real del respaldo (ver `fase-6-decisiones.md`).
5. Revisión externa de `security-engineer` o auditoría independiente; esta revisión no la sustituye.
