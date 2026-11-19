# Revisión de seguridad: Fase 4

> **Fecha:** 2026-11-18.
> **Quién la hizo:** el coordinador, sin agentes, por instrucción del responsable. No es una auditoría externa.
> **Base:** `threat-model.md`, `links-check.md`, `postgres-schema.md`, `indexeddb-schema.md`, `fase-4-decisiones.md` y las revisiones de las Fases 2 y 3.

## Alcance

| Área | Archivos |
|---|---|
| API del verificador | `apps/api/src/app.ts`, `config.ts`, `links/*.ts`, `server.ts` |
| Proxy del mismo origen | `apps/web/vite.config.ts` (`apiProxy`) |
| Cliente del verificador | `apps/web/src/services/link-check.ts`, `features/help/LinkCheck.tsx` |
| PostgreSQL local | `apps/api/db/setup-local.sql`, `db/migrations/0001_initial.sql`, `src/db/*.ts`, `.env` |
| Academia y verificador de perfiles | `content/academy.ts`, `content/profile-check.ts`, `core/academy`, `core/storage/academy-repository.ts`, `features/academy`, `features/help/ProfileCheck.tsx` |

## Método

1. **Escaneo de llaves (AC-4.6):** `node scripts/check-secrets.ts` (o `corepack pnpm run scan:secrets`). Construye la app con una llave falsa con forma real en el entorno (con y sin el prefijo `VITE_`) y la busca en el build. Busca en el build y en el repositorio cualquier texto con forma de llave de Google y las contraseñas reales de `apps/api/.env`, sin imprimirlas.
2. **Búsqueda de patrones** en el código nuevo: `innerHTML`, `dangerouslySetInnerHTML`, `eval`, `new Function`, `console.*`, `localStorage`, `sessionStorage`, `target="_blank"` y llamadas de red.
3. **Lectura del código** contra el modelo de amenazas: límite de tasa, abuso del proxy, registros, SSRF, CSRF, base de datos.
4. **Correcciones con su prueba.** Para S4-1 y S4-2 se comprobó que el problema existía antes de corregirlo.
5. **Auditoría de dependencias:** `pnpm audit` (consulta el registro público de npm con la lista de paquetes; no envía datos de usuarias).

**Resultados de la búsqueda:**
- **Escaneo de llaves:** sin hallazgos (14 archivos del build, 245 del repositorio). Se plantó a propósito una llave falsa en `docs/` y el escaneo la encontró; luego se borró.
- **Patrones peligrosos:** ninguno en el código nuevo. El contenido de la Academia se pinta como texto; el enlace revisado, también (nunca como `<a>`).
- **Red en el cliente:** una sola llamada, `POST /v1/links/check` al mismo origen, sin cookies, sin `Referer`, sin caché y sin seguir redirecciones.
- **`console` en la API:** solo en las herramientas de base de datos (`setup-cli.ts`, `migrate-cli.ts`); no imprimen la cadena de conexión.
- **Registros reales:** con la API encendida y una petición con `X-Forwarded-For`, el registro no contiene el enlace ni la IP (prueba manual del 2026-11-18).

## Hallazgos

| # | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S4-1 | **Media** | Con `TRUST_PROXY=true`, Fastify confiaba en **toda** la cadena `X-Forwarded-For` y tomaba la IP de más a la izquierda, que **escribe el cliente**. Cambiando esa cabecera en cada petición, cualquiera podía **saltarse el límite de tasa** (y gastar el presupuesto diario de Google) | **Corregido**: `true` confía solo en el último salto (el proxy propio). Prueba: 11 peticiones con IP inventada distinta y la misma IP real dan 429. **La prueba falló antes de la corrección** |
| S4-2 | Baja | `setup-cli.ts` pasaba la contraseña de `contigo_app` a `psql` como **argumento** (`-v app_password=…`). Mientras corre, otros procesos de la computadora pueden leer los argumentos | **Corregido**: va por la variable de entorno `CONTIGO_APP_PASSWORD` y `setup-local.sql` la lee con `\getenv`. Sin la variable, el script se detiene con error. Probado con `psql` 18 y el usuario de la app. **No se volvió a correr completo**: necesita la contraseña de `postgres`, que solo escribe el responsable |
| S4-3 | Baja | No había `.gitignore`. El proyecto no usa Git hoy, pero si algún día se inicializa, `apps/api/.env` (contraseña de la base y, después, la llave de Google) podía subirse | **Corregido**: `.gitignore` en la raíz excluye `.env`, `node_modules`, builds y resultados de pruebas |
| S4-4 | Baja | `pnpm audit`: 1 alta (`picomatch`, ReDoS) y 2 moderadas (`glob`, `minimatch`). Las tres son **herramientas de desarrollo** (Vitest y el generador del service worker) y solo procesan patrones escritos por el proyecto. `pnpm audit --prod` no encuentra nada | **Aceptado por el responsable el 2026-11-18** ("dejarlas por ahora"). Revisar de nuevo cuando salgan versiones corregidas de Vitest y `vite-plugin-pwa` |
| S4-5 | Informativa | Límite de tasa en memoria: una persona con un bloque IPv6 grande (por ejemplo /48) puede crear muchas huellas /64 distintas. Cada huella ocupa poco y se borra en 1 hora como máximo | **Aceptado**: con un solo servidor local, la memoria queda acotada. Al hospedar con varias instancias hará falta un almacén compartido (ya anotado) |
| S4-7 | **Media** | En Cloudflare, el límite de tasa y el presupuesto diario viven en la memoria de cada copia de la función, y Cloudflare corre varias: son **aproximados**. Además, la llave no se puede restringir por IP (Cloudflare no tiene una IP fija) | **Mitigación pendiente del responsable**: tope diario de solicitudes en Google Cloud (cuota de Safe Browsing API) y llave restringida solo a "Safe Browsing API". Antes de publicar a usuarias: contador compartido (Durable Objects) |
| S4-8 | Baja | Al publicar en Cloudflare, `redirect: 'error'` hacía fallar TODA consulta a Google (el `fetch` de Cloudflare no lo admite). Falló de forma segura: "No pudimos verificar" | **Corregido**: `redirect: 'manual'` y cualquier redirección es respuesta inválida (502). Prueba nueva |
| S4-6 | Informativa | `contigo_app` es **dueño** de las bases: la API podría borrar tablas si alguien la comprometiera | **Pendiente para el hospedaje (Fase 6)**: separar el usuario de migraciones (dueño) del usuario de la API (solo lectura y escritura de filas). En local se acepta |

## Lo que se revisó y está bien

- **SSRF:** la API nunca abre el enlace; solo lo manda a Google en el cuerpo de una consulta.
- **CSRF:** solo acepta `application/json`. Un formulario de otro sitio no puede enviar ese tipo sin un preflight, que CORS rechaza, y `text/plain` da 415. A través del proxy, la app es del mismo origen.
- **Proxy:** reenvía solo la ruta exacta `/v1/links/check`, quita cookies y agrega la IP real al final de `X-Forwarded-For`. Con `TRUST_PROXY=loopback`, la API solo cree esa cabecera si la conexión viene de la propia computadora (prueba: desde fuera no se puede falsear).
- **CSP:** sigue en `connect-src 'self'`; la e2e confirma que el navegador no pide nada a otro origen.
- **"Error nunca es seguro":** servidor y cliente. En el cliente, 17 respuestas raras dan error, y la prueba falla si se rompe la regla.
- **Datos guardados:** el verificador de perfiles y el de enlaces no guardan nada (e2e compara todo el almacenamiento del sitio). El avance de la Academia se guarda sin cifrar, sin fechas y con claves opacas; lo dice el aviso de privacidad.
- **Base de datos:** contraseña aleatoria solo en `.env`; las pruebas de base se niegan a correr contra una base que no se llame `contigo_test`.

## Pendiente fuera de esta revisión

- **AC-4.9:** probar con la llave real de Google.
- **Hospedaje (D-17):** proxy del hospedaje sin registrar cuerpos ni IP, `TRUST_PROXY` acorde, TLS hacia la base y usuario de base con permisos mínimos (S4-6).
- **Revisión externa:** esta revisión la hizo el mismo equipo que escribió el código.
