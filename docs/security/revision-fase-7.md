# Revisión de seguridad: Fase 7 (panel de administración y contenido publicado)

> **Fecha:** 2026-11-19.
> **Quién la hizo:** el coordinador, sin agentes. **No es una auditoría externa.**
> **Base:** `fase-7-decisiones.md`, ADR-003, `backend-skeleton.md`, `threat-model.md`.

## Alcance

`apps/api/src/admin/*`, `apps/api/admin-ui/*`, migración `0003`, y en la app `services/content.ts` y `content/content-keys.ts`.

## Hallazgos

| # | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S7-1 | Alta (mitigada) | Un paquete de contenido falso cambiaría teléfonos de ayuda. | **Mitigado:** firma ECDSA P-256 sobre el descriptor y SHA-256 del paquete; la app solo acepta llaves de su build y falla cerrado (sin llaves no instala nada). Probado: alterado y otra llave se rechazan |
| S7-2 | Alta (**reabierta**) | Robo de contraseña de administración. | Diseño: TOTP obligatorio, código de un solo uso, bloqueo en la base tras 5 fallos, mismo error para cualquier fallo. **Desde 2026-11-20 el TOTP está APAGADO en producción por decisión del responsable** (`ADMIN_TOTP_REQUIRED=false`): con solo la contraseña se puede cambiar el contenido, incluidos teléfonos de ayuda. Queda el bloqueo tras 5 fallos y la contraseña aleatoria de 24 caracteres. Recomendación: volver a activarlo o restringir `/admin` con Cloudflare Access |
| S7-3 | Media | La llave de firma vive en el servidor de la API (`CONTENT_SIGNING_KEY`). Si la API se compromete, se pueden firmar paquetes. | **Aceptado por ahora.** Mejora: firmar fuera de línea o en un servicio de llaves del hospedaje. La app admite varias llaves para rotar |
| S7-4 | Media | El panel vive en el mismo servidor que la API pública. | **Mitigado en parte:** otra tabla, otra cookie (`Path=/admin`), CSP estricta propia, `X-Frame-Options: DENY`, `noindex`. Mejora al hospedar: restringir `/admin` por red o por acceso del proveedor |
| S7-5 | Baja | El contenido escrito por el equipo podría intentar inyectar HTML. | **Mitigado:** el panel usa `textContent` (sin `innerHTML`); la app ya muestra el Markdown restringido sin HTML (`parseBody`) |
| S7-6 | Baja | Un paquete válido pero hecho para retroceder a contenido viejo. | **Mitigado:** la app solo instala versiones más nuevas que la activa; las versiones en la base son inmutables (prueba) |
| S7-7 | Baja | El contenido nuevo se activa al siguiente arranque; un teléfono que no abre la app con internet sigue con lo anterior. | **Aceptado** (ADR-003): no cambia nada a mitad de un flujo de ayuda |
| S7-8 | Informativa | La bitácora no guarda datos de usuarias, solo acciones del equipo. Es de solo agregar (trigger). | **Cerrado** |

## Pendiente antes de publicar el panel

1. Hospedaje (D1) con Postgres administrado; `ADMIN_KEY` y `CONTENT_SIGNING_KEY` como secretos.
2. Restringir el acceso a `/admin` en el hospedaje (S7-4).
3. Rol de base separado para migraciones y API (S6-5).
4. Revisión externa.
