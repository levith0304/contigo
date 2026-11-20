# Fase 6: decisiones cerradas

> **Fuente:** aprobación del responsable del proyecto, 2026-11-19 ("Sí, apruebo" a las propuestas de D-14 y D2, presentadas en la revisión de estado de la Fase 6 del mismo día).
> **Prioridad:** si un ADR o contrato en estado "Propuesto" contradice este documento, **prevalece este documento**.

## D-14: correo y recuperación (aprobado)

- **No hay verificación de correo** ni recuperación de contraseña en el MVP. No hay correo transaccional ni proveedor de correo.
- Consecuencia 1: el registro responde `409 email-unavailable` si el correo ya existe. Se acepta que el registro revele si un correo está en uso; se mitiga con el límite de tasa por IP (5 por hora, `openapi.yaml`). El inicio de sesión sí es uniforme (RF-30).
- Consecuencia 2: **olvidar la contraseña = perder el respaldo** (RF-31). La interfaz de cuenta debe decirlo antes de crearla. El aviso de privacidad lo dirá.
- Quedan fuera los endpoints `/v1/auth/password-reset/*` y `/v1/auth/email-verification/confirm` (marcados `x-status: proposed`).
- **Edad mínima (C-17):** decidido por el responsable el 2026-11-19: **no se pide edad** en el registro (RF-29 solo pide correo y contraseña). La revisión legal de esta elección queda pendiente (C-24).

## Decisiones del responsable del 2026-11-19 (hospedaje y administración)

- **Hospedaje (D1):** Cloudflare para la API, con Postgres administrado en región cercana a México. Pendiente: elegir el proveedor de Postgres y la región concreta antes de desplegar cuentas.
- **Administración (D-15, Fase 7):** cuentas de administración creadas por script fuera de banda, con contraseña Argon2id y TOTP obligatorio, como en el contrato.

## D2: topología de sitio (aprobado)

- La app y la API son **el mismo sitio** (`app.<dominio>` y `api.<dominio>`, o el mismo origen con proxy). Así las cookies `SameSite=Strict` funcionan.
- En local, `localhost:4173` (app) y `127.0.0.1:8787` (API) se tratan como mismo sitio por el proxy de `vite preview`, que reenvía `/v1/*` al mismo origen de la app.
- **Pendiente:** el dominio real depende de D1 (hospedaje, aún sin definir).

## Decisiones técnicas del coordinador (primer corte)

Estas no estaban en el contrato como decisiones cerradas. Se documentan para que el responsable las pueda revisar.

| Tema | Decisión | Por qué |
|---|---|---|
| Hash de contraseñas | **Argon2id** con `node:crypto` (Node ≥24.7), parámetros m=19 MiB, t=2, p=1 **[PROPUESTA: mínimos OWASP]** | Sin dependencia nueva (CLAUDE.md: no instalar dependencias innecesarias). Calibrar en el hospedaje real |
| Token de acceso | JWT HS256, 15 min, `aud=contigo-user`, llave `AUTH_TOKEN_KEY` (≥32 caracteres) solo por variable de entorno | Contrato `openapi.yaml`. Sin llave, la cuenta responde 503 y la ayuda sigue funcionando (RNF-7) |
| Refresh token | Opaco de 256 bits en cookie `__Secure-contigo_rt`; en la base solo su SHA-256; rotación en cada uso; reutilizar uno viejo revoca la familia | Contrato y `backend-skeleton.md` §sesiones |
| CSRF | Cookie `__Host-contigo_csrf` HttpOnly + token firmado (HMAC con la llave) en `X-CSRF-Token` para refresh y logout; `Origin` contra la lista blanca | Contrato, patrón *signed double-submit* |
| Vigencia de la sesión | 30 días sin uso; 90 días absolutos desde el inicio de la familia | Cookie `Max-Age=2592000` del contrato; el tope absoluto es propuesta |
| Límite de intentos de login | 5 **fallos** por correo y 20 por IP en 15 min (como el contrato). **Primer corte:** contadores en memoria del proceso; **pendiente** llevarlos a `login_throttle` (base de datos) antes del cierre, para que sobrevivan a un reinicio | Desviación temporal documentada |

## Alcance de este corte

- **Dentro:** registro, inicio de sesión, renovar sesión, cerrar sesión, token CSRF, `GET /v1/me` (datos mínimos).
- **Fuera de este corte, pendiente en la fase:** respaldo y fusión (`/v1/me/backup`, RF-31), eliminación de cuenta en dos pasos (RF-32), interfaz de cuenta en la app, límite de intentos en base de datos, y la validación en servidor de las monedas (S5-1, S5-2).
- Al cierre de la fase: `docs/estado-fase-6.md`, `docs/security/revision-fase-6.md` y la comprobación del aviso de privacidad (AC-6.7).

## Segundo corte: respaldo y eliminación (2026-11-19)

- **Modelo del respaldo:** el de la app (`core/storage/types.ts`: `CoinEntry`, `AcademyProgress`, `QuizResult`, `UnlockedFormat`) y el de la migración 0001. El contrato `openapi.yaml` (BackupSnapshot, LedgerEntry) quedó con nombres anteriores (`earn_lesson_read`, `spend_unlock`); **pendiente actualizar el contrato** a `backup/backup.ts`. Las reglas y la fusión sí son las del contrato.
- **Reglas de monedas en el servidor:** lección 10 / repaso 2; quiz 4 por acierto (16 o 20) / repaso 2; formatos de pago 50 (`f1`, `f2`, `f3`). Un gasto que dejaría el saldo en negativo se rechaza (`insufficient_balance`), y los gastos se procesan después de los ingresos del mismo día.
- **Dos dispositivos, misma primera vez:** el segundo cobro pasa a repetición (`converted` en el reporte). Cierra el pendiente de `fase-5-decisiones.md`.
- **Eliminar cuenta:** primer paso con contraseña (reto de 5 min, un solo reto vigente); segundo paso con la frase `ELIMINAR MI CUENTA`. El borrado en cascada quita todo lo de la usuaria y deja solo la lápida con su id.
- **Migración 0002:** `coin_ledger.occurred_on` (fecha del día, `AAAA-MM-DD`), `backup_revisions` (ETag) y `deletion_challenges`. Asume que el libro aún está vacío (no hay producción).
- **Límites de la fusión:** cuerpo ≤ 1 MiB; ≤ 5000 asientos; ≤ 1000 lecciones; ≤ 200 módulos y desbloqueos.
- **Pendientes que no se cierran aquí:** el tope diario de repeticiones (10 al día) no se valida en el servidor; el servidor no puede comprobar que una lección se leyó (ocurre en el dispositivo, `openapi.yaml` lo marca como suposición); la cadena de huellas del cliente no se recalcula en el servidor; los límites de tasa de estas rutas están en memoria.

## Forma de trabajo

- Sin agentes. Git local; commits solo cuando el responsable lo pida.
- Ningún cambio se publica al sitio de pruebas sin aprobación.
