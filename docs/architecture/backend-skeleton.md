# Esqueleto documentado del backend de Contigo (Fase 0)

> Estado: **propuesta de Fase 0, no aprobada. No hay código.** Este documento describe qué se construirá y con qué reglas, no lo implementa.
> Contratos: `contracts/openapi.yaml` (API) y `contracts/links-check.md` (verificador de enlaces). Requisitos: `docs/requerimientos.md`.
> Etiquetas: [CONFIRMADO] dicho por requerimientos.md; [SUPOSICIÓN]; [PROPUESTA]; [PENDIENTE]; [NO VERIFICADO].
> Stack de trabajo (propuesta del coordinador, no aprobada): Node.js + TypeScript + Fastify + PostgreSQL 16 + OpenAPI 3.1. Versiones concretas de librerías: [NO VERIFICADO] (sin red para instalar/consultar en esta sesión; se fijarán al iniciar la implementación). Entorno local visto: Node v22.23.4.

## 1. Principios rectores

1. **RNF-7 manda.** Pedir ayuda no depende del backend. Funciones sin backend: RF-01, RF-02, RF-03, RF-04, RF-11, RF-12, RF-34, RF-36 (y todo el bloque local). El backend solo aporta: verificador de enlaces (RF-24), cuenta y respaldo (RF-29..32, RF-25/27), contenido actualizable (RF-37 → distribución para RF-20/21/02/11/12/26/36).
2. **El servidor nunca recibe incidentes, evidencias, expedientes ni contactos** (RF-08, RF-31). No existe ningún endpoint, tabla ni campo para ellos; los esquemas de entrada son cerrados (`additionalProperties: false`).
3. **Contract-first.** `openapi.yaml` es la fuente de verdad: validación de entrada/salida, tipos del cliente y pruebas salen de él [PROPUESTA].
4. **Mínimo de datos.** Cuenta = correo + contraseña con hash (RF-29, RNF-5). Nada de telemetría de usuarias, identificadores de dispositivo ni estadísticas (RF-38 fuera de alcance).
5. **Falla cerrada en lo que protege, abierta en lo que ayuda.** El verificador de enlaces nunca convierte un error en "seguro". La ayuda nunca queda bloqueada por el servidor.
6. **Sin endpoints** para RF-17 (notificaciones: [PENDIENTE], el documento no define eventos), RF-28 ni RF-38.

## 2. Estructura de carpetas y módulos propuesta

```
backend/
├─ package.json / tsconfig.json
├─ openapi/                       # enlace o copia de contracts/openapi.yaml (fuente de verdad)
├─ src/
│  ├─ server.ts                   # arranque, apagado ordenado, lectura de configuración
│  ├─ app.ts                      # construcción de la app Fastify: registra plugins y módulos
│  ├─ config/                     # esquema de variables de entorno, validación al arrancar
│  ├─ plugins/                    # transversales (cada uno aislado y probado)
│  │  ├─ request-id.ts            # id por petición (cabecera de respuesta X-Request-Id)
│  │  ├─ security-headers.ts
│  │  ├─ cors.ts                  # dos políticas: pública y administración
│  │  ├─ rate-limit.ts            # contadores + cabeceras RateLimit-*
│  │  ├─ error-handler.ts         # todo error → application/problem+json
│  │  ├─ logging.ts               # registro por lista blanca de campos
│  │  ├─ auth-user.ts             # verifica JWT de usuaria (aud=contigo-user)
│  │  ├─ auth-admin.ts            # verifica JWT de admin (aud=contigo-admin, otra llave) + scopes
│  │  └─ csrf.ts                  # token firmado + verificación de Origin
│  ├─ modules/                    # un módulo por contexto; cada uno: routes → service → repository
│  │  ├─ health/                  # GET /health
│  │  ├─ links/                   # RF-24 (POST /v1/links/check)
│  │  │   ├─ validate-url.ts      # reglas 1-10 de links-check.md
│  │  │   └─ links.service.ts
│  │  ├─ auth/                    # RF-29, RF-30 (registro, login, refresh, logout, csrf)
│  │  ├─ account/                 # RF-32 (reto de eliminación en dos pasos), GET /v1/me
│  │  ├─ backup/                  # RF-31, RF-25, RF-27, RNF-4 (fusión de libro/progreso/formatos)
│  │  ├─ content-public/          # manifiesto y recursos versionados (lectura)
│  │  └─ admin/                   # RF-37: auth-admin, borradores, publicar, bitácora
│  ├─ providers/
│  │  └─ threat/                  # interfaz ThreatProvider + adaptadores
│  │      ├─ safebrowsing-v4.ts   # MVP propuesto
│  │      └─ webrisk.ts           # reservado por RF-28 (no implementar aún)
│  ├─ domain/                     # reglas puras sin Fastify ni SQL: fusión de respaldo, reglas de monedas,
│  │                              # validación de contenido para publicar (RF-12, RF-21, RF-22, RF-26)
│  ├─ db/                         # conexión, transacciones, repositorios; migraciones = las del database-engineer
│  ├─ content-publisher/          # genera archivos estáticos inmutables + manifiesto (atómico)
│  ├─ shared/                     # errores tipados, ids (UUID v7), tiempo, cripto (hash, HMAC), huella de IP
│  └─ jobs/                       # tareas programadas: limpieza de sesiones y retos caducados
├─ scripts/
│  └─ create-admin.ts             # alta de administradores fuera de banda (no hay API de registro)
└─ test/
   ├─ unit/        ├─ contract/        ├─ integration/        ├─ security/        └─ fixtures/
```

Las rutas existen solo en este documento: **[PROPUESTA]**, nada está creado.

### Capas y reglas de dependencia
`routes` (validación con esquema del contrato) → `service` (casos de uso, transacciones) → `domain` (reglas puras) y `repository` (SQL). `providers` se inyectan a los servicios. Reglas:
- `domain` no importa Fastify, SQL ni red (se prueba sin infraestructura).
- Los `repository` son los únicos que escriben SQL; **consultas siempre parametrizadas**.
- Todo acceso a datos de una usuaria obtiene el `user_id` **del token**, nunca del cuerpo o ruta (evita IDOR). Por eso no hay `/users/{id}/...`.
- Ningún módulo importa otro módulo directamente; comparten solo `domain`, `shared` y `db`.

## 3. Trazabilidad requisito → módulo/endpoint

| Requisito | Módulo | Endpoint(s) | Nota |
|---|---|---|---|
| RF-24, RF-19, RNF-1 | links | `POST /v1/links/check` | Detalle: `links-check.md` |
| RF-29 | auth | `POST /v1/auth/register` | Solo correo + contraseña |
| RF-30 | auth | `POST /v1/auth/login`, `/logout`, `/refresh`, `GET /v1/auth/csrf` | Error genérico; límite de intentos |
| RF-32 | account | `POST /v1/me/deletion-challenges`, `.../{id}/confirm` | Doble confirmación en 2 pasos |
| RF-31, RF-25, RF-27, RNF-4 | backup | `GET /v1/me/backup`, `POST /v1/me/backup/merge` | Idempotente por id de entrada |
| RF-20, RF-21, RF-02, RF-12, RF-26, RF-36 | content-public | `GET /v1/content/manifest`, `/versions/{v}/{modules,lessons,quiz-questions,directory,formats}` | Contenido inmutable cacheable |
| RF-37 | admin | `/admin/v1/auth/*`, `/admin/v1/content/*`, `/admin/v1/audit-log` | Auth separada |
| RNF-7 | health + diseño | `GET /health` | Medición de disponibilidad |
| RF-01, 03, 04, 11, 34 | **ninguno** | n/a | Locales / empaquetados con la PWA |
| RF-05..10, 13..16, 18, 23, 33, 35 | **ninguno** | n/a | Locales (RF-08: prohibido enviarlos) |
| RF-17 | **ninguno** | n/a | [PENDIENTE] eventos no definidos |
| RF-22 | backup (solo respaldo) | merge | El progreso vive en el dispositivo |
| RF-28, RF-38, RNF-2, RNF-3 | **ninguno** | n/a | Fuera de alcance |

**Hueco detectado [PENDIENTE]:** RF-37 administra lecciones, preguntas, directorio y formatos, pero RF-03 (guía "qué hacer ahora"), RF-11 (guía de cómo denunciar, "información actualizada") y RF-34 (FAQ) también necesitan actualizarse. El documento no los incluye en RF-37. Propuesta: viajan con la compilación de la PWA hasta que se decida si se vuelven contenido administrable.

## 4. Configuración por entorno

Entornos: `development`, `test`, `staging`, `production` (`NODE_ENV`). Configuración **solo por variables de entorno**; se valida con esquema **al arrancar** y el proceso termina si falta algo obligatorio, **excepto** `SAFE_BROWSING_API_KEY` (el servicio arranca y el verificador responde 503; RNF-7). Se entrega `.env.example` con nombres y sin valores. Los secretos viven en el almacén de secretos del hosting, nunca en el repositorio ni en imágenes. "Secreto = sí" significa: nunca en logs ni en errores.

| Variable | Obl. | Secreto | Descripción |
|---|---|---|---|
| `NODE_ENV` | sí | no | Entorno |
| `PORT`, `HOST` | sí | no | Escucha del servidor |
| `LOG_LEVEL` | no | no | `info` por omisión |
| `PUBLIC_API_BASE_URL` | sí | no | Para `Location` y enlaces |
| `CORS_ALLOWED_ORIGINS` | sí | no | Lista blanca de orígenes de la PWA (coma) |
| `CORS_ADMIN_ALLOWED_ORIGINS` | sí | no | Orígenes del panel de administración |
| `TRUSTED_PROXY_CIDRS` | sí* | no | Redes de proxy confiables para `X-Forwarded-For` (*si hay proxy) |
| `MAX_BODY_BYTES` | no | no | Tope general (por omisión 1 MiB; `/links/check` 4 KiB) |
| `DATABASE_URL` | sí | **sí** | Conexión PostgreSQL 16 |
| `DATABASE_POOL_MAX`, `DATABASE_SSL_MODE` | no | no | Pool y TLS hacia la BD |
| `JWT_USER_PRIVATE_KEY`, `JWT_USER_PUBLIC_KEYS` | sí | **sí** (privada) | Firma de tokens de usuaria; varias públicas por rotación (`kid`) |
| `JWT_ADMIN_PRIVATE_KEY`, `JWT_ADMIN_PUBLIC_KEYS` | sí | **sí** | **Distintas** de las de usuaria |
| `ACCESS_TOKEN_TTL_SECONDS` | no | no | 900 [PROPUESTA] |
| `REFRESH_TTL_DAYS`, `REFRESH_ABSOLUTE_TTL_DAYS` | no | no | 30 y 90 [PROPUESTA] |
| `ADMIN_ACCESS_TTL_SECONDS`, `ADMIN_SESSION_ABSOLUTE_HOURS` | no | no | 600 y 12 [PROPUESTA] |
| `COOKIE_DOMAIN`, `COOKIE_SECURE` | sí | no | Alcance de cookies (ver decisión de dominio) |
| `CSRF_SECRET` | sí | **sí** | Firma de tokens CSRF |
| `IP_HASH_SALT_SEED` | sí | **sí** | Semilla de la sal rotativa para huellas de IP (límites de tasa y bitácora) |
| `ARGON2_MEMORY_KIB`, `ARGON2_TIME_COST`, `ARGON2_PARALLELISM` | no | no | Parámetros de hash de contraseñas [PROPUESTA: Argon2id; valores a calibrar en el hosting real] |
| `PASSWORD_PEPPER` | no | **sí** | Opcional [PENDIENTE decidir] |
| `ADMIN_TOTP_ENCRYPTION_KEY` | sí | **sí** | Cifrado en reposo de secretos TOTP de administradores |
| `SAFE_BROWSING_API_KEY` | no* | **sí** | Llave de Google (*sin ella el verificador responde 503) |
| `SAFE_BROWSING_CLIENT_ID`, `SAFE_BROWSING_TIMEOUT_MS` | no | no | Identificador del cliente; 4000 [PROPUESTA] |
| `THREAT_PROVIDER` | no | no | `safebrowsing_v4` (propuesto) o `webrisk` |
| `LINKS_CHECK_DAILY_BUDGET` | no | no | Tope diario de llamadas a Google |
| `LINKS_CHECK_CACHE_TTL_SECONDS` | no | no | 0 = caché apagada (propuesto) |
| `RATE_LIMIT_STORE`, `REDIS_URL` | no | **sí** (URL) | `memory` o almacén compartido [PENDIENTE hosting] |
| `RATE_LIMIT_*` | no | no | Un valor por política de la sección 8 |
| `CONTENT_STORAGE_PATH` o `CONTENT_BUCKET_*` | sí | parte secreto | Destino de los archivos estáticos publicados |
| `CONTENT_STATIC_BASE_URL` | sí | no | Va en el manifiesto (`static_base_url`) |
| `EMAIL_PROVIDER_*` | solo si hay verificación/recuperación | **sí** | [PENDIENTE] correo transaccional |
| `ERROR_REPORTING_DSN` | no | **sí** | Opcional; con borrado de datos (sección 7) |

## 5. Manejo de errores

- **Un solo punto** (`error-handler`) convierte cualquier error en `application/problem+json` (RFC 9457) con `type`, `title`, `status`, `detail`, `code`, `request_id` y, si aplica, `errors[]` (JSON Pointer).
- Errores de dominio con clases tipadas (`ValidationError`, `ConflictError`, `AuthError`, `RateLimitError`, `UpstreamError`…) mapeados a `status` y `code` estables (enumerados en `Problem.code` del contrato).
- **Nunca** se devuelve traza de pila, SQL, nombres de tablas, ni el valor enviado por la usuaria. `detail` en español sencillo (RNF-9).
- Errores desconocidos → `500 internal-error` genérico + `request_id`; el detalle va solo al log interno (sin datos personales).
- Validación del contrato: el cuerpo mal formado → `400`; reglas semánticas → `422` con `errors[]`.
- `404` para recursos de otra usuaria (no se distingue "no existe" de "no es tuyo").
- Login: **un único** error `401 invalid-credentials`, mismo texto y tiempo equiparado (hash ficticio para correos inexistentes) [RF-30].
- Verificador: errores de Google → 502/503/504 con `result:"error"` (nunca "seguro").
- Cierre ordenado: al recibir la señal de terminación, dejar de aceptar conexiones y terminar las en curso (plazo máximo 10 s).

## 6. Autenticación: notas de implementación [PROPUESTA]

- Contraseñas: Argon2id, parámetros por variable; política 10..128 caracteres; se compara correo normalizado (recorte, minúsculas, NFKC). Comprobación contra listas de contraseñas filtradas: [PENDIENTE] (requiere fuente de datos; no se asume).
- Token de acceso: JWT asimétrico (EdDSA o ES256), `kid` para rotación, `aud` por contexto, `exp` corto, `sub` = id de usuaria. Sin datos personales en el token.
- Refresh token: aleatorio de 256 bits, **solo se guarda su hash**, con `family_id`, rotación en cada uso y revocación de la familia si se reutiliza uno viejo. Cookie `__Secure-contigo_rt` HttpOnly/Secure/SameSite=Strict/`Path=/v1/auth`.
- CSRF: token firmado atado a la cookie CSRF + comprobación de `Origin` en endpoints por cookie.
- Límite de intentos de login: contadores por huella de correo y por huella de IP **sin distinguir si la cuenta existe**.
- Administración: otro conjunto de llaves/cookies/audiencia; TOTP (RFC 6238) obligatorio; alta con `scripts/create-admin.ts`; bloqueo tras intentos fallidos; sesión absoluta de 12 h; cada acción relevante a la bitácora.
- Eliminación de cuenta: dos pasos (reto de 5 min con contraseña + frase), transacción única que borra todo lo de la usuaria; luego revoca sesiones.

## 7. Registro (logging) sin datos personales

Política de **lista blanca**: se registra solo lo que se decide registrar (no "todo menos lo sensible").

- Campos permitidos por petición: `request_id`, marca de tiempo, método, **plantilla de ruta** (`/v1/me/backup`, no la URL real), estado, duración, bytes, versión del servicio.
- **Prohibido** en logs, trazas, métricas y reportes de error: correos, contraseñas, tokens (acceso/refresh/CSRF/reset), cookies, cabecera `Authorization`, cuerpos de petición/respuesta, *query strings*, **enlaces del verificador**, IP en claro, llave de Google y cualquier contenido de respaldo.
- Identificadores de cuenta (UUID) no se escriben en logs de acceso. Los eventos de seguridad (intentos fallidos, bloqueos) se cuentan como **métricas agregadas**, no como líneas con correo. Los de administración van a la bitácora de la BD (acciones de equipo, no de usuarias).
- Redacción automática como **segunda** línea de defensa (rutas `req.headers.authorization`, `req.headers.cookie`, `res.headers["set-cookie"]`, `body.password`, `body.email`, `body.url`…), no como la primera.
- Herramienta de errores externa (si se usa): desactivar captura de cuerpos/cabeceras/IP y filtrar antes de enviar; [PENDIENTE] decidir si se usa (un tercero recibiría datos).
- Retención de logs: 14 días [PROPUESTA; PENDIENTE decidir]. Acceso restringido.
- Prueba automática: capturar logs durante las pruebas de integración y fallar si aparece cualquier cadena de prueba sensible (correo, contraseña, enlace, token).
- LFPDPPP (RNF-1): el documento exige cumplirla sin detallar; revisión legal [PENDIENTE]. Este diseño minimiza datos por defecto.

## 8. Límites de tasa

Mecanismo: plugin `rate-limit` con ventanas por **política**; clave = huella `HMAC(sal diaria rotativa, IP normalizada)` o id de usuaria/administrador según la política; almacén `memory` (una instancia) o compartido (varias) [PENDIENTE hosting]. Cabeceras `RateLimit-Limit/Remaining/Reset` y `Retry-After` en `429` (ver contrato). Los valores son [PROPUESTA] a calibrar:

| Política | Clave | Límite |
|---|---|---|
| `links.check` | IP | 10/min y 60/h; global bajo la cuota de Google |
| `auth.login` | huella(correo) e IP | 5 fallos/15 min por correo; 20/15 min por IP |
| `auth.register` | IP | 5/h |
| `auth.refresh` | sesión | 30/h |
| `auth.password-reset.*` (propuesto) | huella(correo) e IP | 3/h y 10/h |
| `account.deletion` | usuaria | 5/h (retos), 10/h (confirmaciones) |
| `backup.*` | usuaria | 20-30/min |
| `content.*` | IP | 120/min (idealmente absorbido por CDN) |
| `admin.login` | huella(correo) e IP | 5 fallos/15 min |
| `admin.*` | administrador | 60-120/min; publicar 10/h |
| `health` | IP | 60/min |

Detrás de proxy: confiar en `X-Forwarded-For` solo desde `TRUSTED_PROXY_CIDRS`. IPv6 agrupada por /64.

## 9. CORS

- **Pública:** lista blanca exacta (`CORS_ALLOWED_ORIGINS`), nunca `*` en endpoints con estado. `Vary: Origin`.
  - `/v1/links/check`: `POST, OPTIONS`; **sin credenciales**.
  - `/v1/auth/*`, `/v1/me/*`: con credenciales (cookie de refresco) y cabeceras `Authorization, Content-Type, X-CSRF-Token`.
  - `/v1/content/*`: solo `GET, HEAD, OPTIONS`; sin credenciales. Los archivos estáticos publicados pueden usar `*` porque son públicos y de solo lectura [PROPUESTA].
- **Administración:** lista aparte (`CORS_ADMIN_ALLOWED_ORIGINS`), idealmente un origen único.
- CORS no sustituye a autenticación ni a límites de tasa (los clientes que no son navegadores lo ignoran).
- `Access-Control-Max-Age: 600`.

## 10. Cabeceras de seguridad

Aplicadas a toda respuesta de la API [PROPUESTA]:

| Cabecera | Valor |
|---|---|
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` (sin `preload` hasta decidir dominio) |
| `X-Content-Type-Options` | `nosniff` |
| `Content-Security-Policy` (API) | `default-src 'none'; frame-ancestors 'none'` |
| `Referrer-Policy` | `no-referrer` |
| `Cross-Origin-Resource-Policy` | `same-site` (API); `cross-origin` para contenido público |
| `Permissions-Policy` | todo denegado |
| `Cache-Control` | `no-store` en todo salvo contenido (inmutable: `public, max-age=31536000, immutable`; manifiesto: `public, max-age=300, stale-while-revalidate=86400`) |
| `Content-Language` | `es-MX` |
| Quitar | `X-Powered-By`, versión de servidor |

Además: solo HTTPS (RF-30, RNF-1) con TLS terminado en el proxy; límite de tamaño de cuerpo y de cabeceras; `requestTimeout` y `headersTimeout`; solo `application/json`. La CSP de la PWA es responsabilidad del frontend.

## 11. Contenido: publicación estática y RNF-7

- El administrador edita **borradores** (RF-37); `publish` valida todo, congela una versión inmutable (entero creciente), genera archivos JSON estáticos + `manifest.json` con SHA-256 y los sube al destino de contenido; el manifiesto se actualiza **al final y de forma atómica**.
- Las rutas `/v1/content/*` se **sirven desde esos archivos** (o directamente desde CDN/almacenamiento), **no desde la base de datos**: si PostgreSQL cae, el contenido sigue disponible. Esta es la pieza central de RNF-7 en el backend.
- El service worker precarga recursos con `offline: true` (RF-36). Directorio (RF-02) y formatos gratuitos (RF-12) además van **empaquetados en la PWA** como piso mínimo.
- Reglas de publicación (RF-12, RF-21, RF-22, RF-26) en `domain/`, con pruebas.
- Retención de versiones antiguas: [PENDIENTE] (propuesta: conservar todas; son pequeñas).
- Los valores de `reward_rules` (RF-21/25, RNF-4) **no están definidos**: [PENDIENTE]; el contrato ya reserva dónde irían.

### Matriz de degradación (RNF-7)

| Componente caído | Se pierde | NO se pierde |
|---|---|---|
| PostgreSQL | Cuenta, respaldo, administración | Contenido publicado, verificador, ayuda, todo lo local |
| Google Safe Browsing | Verificador (503/504, nunca "seguro") | Todo lo demás |
| API completa | Cuenta, respaldo, verificador, administración | Ayuda y contenido ya cacheado (RF-36); contenido nuevo si el almacenamiento estático sigue arriba |
| Almacenamiento estático | Contenido nuevo | Contenido cacheado y empaquetado |
| Correo transaccional (si existe) | Verificación/recuperación | Todo lo demás |

`/health` mide la BD (y solo ella) para decidir `ok/degraded`; la caída de Google **no** afecta `/health`. La disponibilidad de RNF-7 (>= 95 % en el periodo de evaluación) se mide con un monitor externo a `/health` cada minuto [PROPUESTA].

## 12. Estrategia de pruebas de contrato

1. **Lint del contrato** en CI (reglas de OpenAPI 3.1 y de estilo). Herramienta: [PENDIENTE elegir; ninguna instalada en esta sesión]. Mientras tanto existe una verificación estructural básica hecha en la Fase 0 (ver reporte), no equivalente a un validador completo.
2. **Validación de respuestas contra el esquema** en cada prueba de integración (la respuesta real debe cumplir `openapi.yaml`; incluidas las de error `problem+json`).
3. **Contrato como mock para el frontend:** el cliente se desarrolla contra un servidor simulado generado del mismo YAML; así se detecta divergencia temprano. [PROPUESTA; herramienta pendiente]
4. **Proveedor externo simulado** (Google) con casos de la tabla de `links-check.md` sección 11; garantía de que error nunca produce `no_known_threats`.
5. **Pruebas con PostgreSQL 16 real** (contenedor) para respaldo, fusión e idempotencia: reenviar la misma entrada N veces = mismo estado; el orden de dispositivos no cambia el resultado (propiedad de conmutatividad); saldo = suma del libro; ninguna entrada se modifica ni borra.
6. **Pruebas de seguridad:** token de usuaria rechazado en `/admin/v1/*` y viceversa; CSRF y `Origin`; IDOR (no hay forma de pedir datos de otra usuaria); enumeración de correos en login (mismo código, texto y tiempo aproximado); límites de tasa; doble confirmación imposible de saltar con una petición; ningún campo extra aceptado en el respaldo (incidentes/evidencias/contactos rechazados).
7. **Pruebas de privacidad:** captura de logs sin datos sensibles (sección 7); la llave de Google no aparece en el *bundle* del cliente ni en el repositorio (escaneo de secretos).
8. **Pruebas de contenido:** reglas de publicación (RF-12: formato neutro sin marca; RF-26: gratuitos con precio 0; RF-21: una opción correcta; RF-22: >= 1 sección), ETag/`If-None-Match` → 304, versiones inmutables.
9. **Pruebas de resiliencia (RNF-7):** apagar la BD y comprobar que contenido y verificador siguen; apagar Google (simulado) y comprobar degradación.
10. **Carga básica** de los endpoints públicos para calibrar límites; metas de latencia de la API [PROPUESTA]: contenido p95 < 300 ms, respaldo p95 < 800 ms. (RNF-6 habla de pantallas del cliente < 3 s, no de la API.)
11. **Definición de terminado por endpoint:** esquema en el contrato, pruebas de éxito y de cada error documentado, límite de tasa probado, sin PII en logs, trazabilidad a RF/RNF.

## 13. Despliegue mínimo [PROPUESTA]

- Un contenedor **sin estado** para la API (varias réplicas posibles si el almacén de contadores es compartido).
- PostgreSQL 16 administrado, con copias de seguridad y TLS. Migraciones como paso separado del despliegue (las del database-engineer).
- Almacenamiento/CDN estático para contenido publicado y para el manifiesto.
- Proxy inverso con TLS (certificados automáticos) que: aplica HSTS, no registra cuerpos, enmascara IP en logs o no registra acceso en `/v1/links/check`, limita tamaños.
- Entornos: `staging` previo a `production`, llaves de Google y de firma **distintas** por entorno.
- Secretos en el almacén del hosting; rotación documentada.
- Monitoreo mínimo: monitor externo a `/health` (RNF-7), métricas agregadas (peticiones por política, 429, estado de Google, uso de cuota) **sin etiquetas con datos personales o enlaces**, alertas de llave rechazada y cuota al 80 %.
- Copias de la BD: recuperación (RPO/RTO) [PENDIENTE]; plazo de purga de copias tras eliminar una cuenta (RF-32) [PENDIENTE legal].
- Cumplimiento: TLS siempre; HTTP solo local (RNF-1).

## 14. Qué hace falta decidir

| # | Decisión | Opciones / propuesta | ¿Bloquea? |
|---|---|---|---|
| D1 | **Hosting** y región (latencia en México, costo, salida con IP fija, almacén de secretos, CDN) | Sin definir | Bloquea despliegue, no el desarrollo |
| D2 | **Dominio y topología** sitio/origen de PWA y API (cookies `SameSite=Strict`) | Mismo sitio (`app.` y `api.`) propuesto; si no, rediseñar sesión | **Bloquea** el diseño final de sesión/CSRF |
| D3 | **Correo transaccional** para RF-29/30 | Solo necesario si hay verificación de correo o recuperación de contraseña. RF-29/30 **no** los exigen. | No bloquea el MVP sin ellos |
| D4 | **Recuperación de contraseña** (no definida en el documento) | Sin ella, perder la contraseña = perder el respaldo (RF-31). Opción: aceptar el riesgo en MVP | Decisión de producto |
| D5 | **Verificación de correo** | Cerraría la enumeración en registro; añade correo y fricción | Decisión de producto |
| D6 | **Versión/proveedor de Google** (v4 Lookup vs v5 hash-prefix) y vigencia | Ver `links-check.md` §5 | No bloquea contrato; sí implementación |
| D7 | **"Uso no comercial" vs RF-28 / Web Risk** y revisión legal del texto RF-19 | Ver `links-check.md` §12 | No bloquea MVP |
| D8 | **Valores de recompensa** (puntaje mínimo, monedas, tope diario, repetición) | Definir y publicar como `reward_rules` | **Bloquea** la validación de reglas en servidor y el contenido de Academia |
| D9 | **Política de rechazo de entradas de libro** (sobregiro, tope diario) y aceptar que el puntaje no es infalsificable (se califica en el dispositivo) | Propuesta en `mergeBackup` | Decisión con base de datos |
| D10 | **Guías (RF-03, RF-11) y FAQ (RF-34) administrables** | Hoy fuera de RF-37 | Decisión de producto |
| D11 | **MFA y roles de administración** | TOTP + scopes propuestos | No bloquea el contrato |
| D12 | **Retención** de logs, bitácora, versiones de contenido; purga de copias | 14 días / por definir | Legal/operación |
| D13 | **RF-17 notificaciones**: eventos que las generan | [PENDIENTE] del documento; sin endpoints | No bloquea |
| D14 | **Almacén de contadores** (memoria vs Redis/PostgreSQL) | Depende de D1 y del número de réplicas | No bloquea |
| D15 | Herramientas: validador OpenAPI, generador de tipos, servidor simulado | Elegir al arrancar la implementación | No bloquea |
| D16 | Huella de IP efímera para abuso del verificador (24 h) o cero | Ver `links-check.md` §8 | No bloquea |

## 15. Puntos de alineación con la base de datos (para el database-engineer)

1. **Libro de monedas:** `id` UUID v7 **generado por el cliente**, único por usuaria; columnas `kind`, `amount` (signo según `kind`), `occurred_at` (hora del dispositivo), `received_at` (servidor), `content_version`, `module_id`, `lesson_id`, `quiz_score`, `full_reward`, `format_id`. Solo `INSERT`; sin `UPDATE`/`DELETE` (RNF-4). Saldo **derivado** (suma), no columna editable.
2. **Formatos desbloqueados:** referencian `ledger_entry_id` (FK a una entrada `spend_unlock` aceptada).
3. **Progreso de lección:** por (usuaria, lección): conjunto de secciones leídas + `read_completed_at`; **quiz por (usuaria, módulo):** mejor puntaje, intentos, aprobado, último intento. Reglas de fusión monótonas (unión/máximo/OR).
4. **Revisión del respaldo:** contador monótono por usuaria (base del ETag).
5. **Retos de eliminación:** tabla de retos con caducidad (5 min) y un solo uso; eliminación en **una transacción** con borrado en cascada de todo lo de la usuaria (RF-32). Definir qué pasa con copias de seguridad.
6. **Sesiones:** refresh tokens guardados **como hash**, con `family_id`, `rotated_at`, `revoked_at`, expiración inactiva y absoluta.
7. **Contenido:** versión publicada **inmutable** (entero creciente) + **borrador** con revisión global y por elemento (ETag), estado respecto a lo publicado (`new/modified/unchanged/deleted`); el contenido publicado también se materializa como archivos estáticos.
8. **Tipos de contenido:** `modules`, `lessons` (con secciones ordenadas), `quiz_questions` (opciones + una correcta), `directory_entries` (con `verified_at` y `source_url`), `formats` (`is_free`, `is_neutral`, `shows_brand`, `price_coins`). Reglas de integridad: neutro ⇒ sin marca (RF-12); gratuito ⇒ precio 0 (RF-26).
9. **Administradores y bitácora:** administradores con secreto TOTP cifrado y scopes; bitácora append-only **sin datos de usuarias**, con huella de IP (no IP en claro). Sin relación con usuarias.
10. **Prohibiciones de esquema:** ninguna tabla/columna para incidentes, evidencias, expedientes, contactos, enlaces verificados ni estadísticas de uso (RF-08, RF-31, RF-24, RF-38 fuera).
11. **Correo:** una sola columna de correo normalizado con índice único; sin otros datos personales (RNF-5). Si hay verificación/recuperación (D3-D5): tablas de tokens de un solo uso con hash y caducidad.

## 16. Riesgos principales

| Riesgo | Mitigación propuesta |
|---|---|
| Que una dependencia externa bloquee la ayuda (RNF-7) | Contenido estático fuera de la BD; la ayuda es local; matriz de degradación |
| Falso "sin amenazas" por error de implementación o falla de Google | Regla de oro y pruebas de la sección 11 de `links-check.md` |
| Cambio o baja de la API de Google; restricción "no comercial" | Adaptador `ThreatProvider`; prueba real al inicio; riesgo ligado a RF-28 |
| Fuga de datos en logs o errores | Logging por lista blanca + prueba automática |
| Pérdida de respaldo por olvido de contraseña | Decisión D4 |
| Puntaje/monedas falsificables (cálculo local) | Aceptación explícita (D9); validaciones de coherencia y tope diario en servidor |
| Secuestro de sesión | Refresh en HttpOnly + rotación + CSRF; token de acceso solo en memoria |
