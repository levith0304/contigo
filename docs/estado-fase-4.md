# Contigo: estado de la Fase 4

**Corte:** 2026-11-18.

**Qué registra:** solo pruebas **realmente ejecutadas**. Decisiones: [architecture/fase-4-decisiones.md](architecture/fase-4-decisiones.md).

**Avance:**
- **Paso 1 (servidor del verificador):** hecho.
- **PostgreSQL local:** integrado el 2026-11-18 a pedido del responsable (cambia la postergación anterior). Hay esquema y migraciones; las rutas que lo usan (cuentas, `/v1/content/*`, respaldo) siguen para las Fases 6 y 7.
- **Paso 2 (Academia y verificador de perfiles):** hecho el 2026-11-18. Contenido en borrador sin verificar (D-18).
- **Paso 3 (verificador de enlaces en la app):** hecho el 2026-11-18, con proxy del mismo origen. Probado contra la API con el simulador y, aparte, la API con Google real (AC-4.9).
- **Paso 4 (QA, seguridad y documentación):** hecho el 2026-11-18. Revisión en [security/revision-fase-4.md](security/revision-fase-4.md): 3 hallazgos corregidos, 1 aceptado y 2 informativos.

**Forma de trabajo:** sin agentes ni Git.

**Sitio de pruebas actualizado (2026-11-18, a pedido del responsable):** https://contigo-3up.pages.dev (Cloudflare Pages, proyecto `contigo`, despliegue `fca8a261`), con `wrangler@4.155.0 pages deploy dist`. Antes de subir: escaneo de llaves sin hallazgos. Verificado en el sitio:
- HTTPS con HSTS, CSP con `connect-src 'self'` y `nosniff`.
- Sirve el build nuevo, con Aprender, el verificador de perfiles y el de enlaces.
- Primera publicación: el verificador de enlaces no funcionaba (Pages solo servía archivos, `POST /v1/links/check` daba 405) y la app lo mostraba como "No pudimos verificar… NO significa que sea seguro".

**Verificador de enlaces hospedado en Cloudflare (opción A, aprobada por el responsable el 2026-11-18):** Pages Function en el mismo proyecto, despliegue `96b9b1ed`.
- **Código:** núcleo común `apps/api/src/links/core.ts` (lo usan la API local y la función); manejador `apps/api/src/edge/link-check.ts`; conexión `apps/web/functions/v1/links/check.ts`; configuración `apps/web/wrangler.toml` (`nodejs_compat`, fecha 2026-10-01).
- **Llave:** secreto cifrado `SAFE_BROWSING_API_KEY` del entorno de producción. Lo guardó el coordinador a pedido del responsable (al responsable no le funcionó el comando): se leyó de `apps/api/.env` y se pasó a `wrangler` por la entrada estándar, sin mostrarlo ni ponerlo en argumentos.
- **Pruebas en el sitio publicado con Google real:** `testsafebrowsing.appspot.com/s/phishing.html` → SOCIAL_ENGINEERING; `/s/malware.html` → MALWARE; `/s/unwanted.html` → UNWANTED_SOFTWARE; `malware.testing.google.test/testing/malware/` → MALWARE; `https://www.google.com/` → sin amenazas. Un enlace inventado con "phishing" da "sin amenazas": el simulador está apagado en producción. En la pantalla de la app: "Amenaza detectada" con la página de prueba de phishing.
- **Fallo encontrado al publicar y corregido:** el `fetch` de Cloudflare rechaza `redirect: 'error'`, así que toda consulta a Google fallaba (la app mostraba "No pudimos verificar", nunca "seguro"). Se cambió a `redirect: 'manual'` y una redirección se trata como respuesta inválida. Prueba nueva que falló antes de corregir. Las pruebas locales no lo vieron porque usaban el simulador.
- **Pruebas de la función:** 21 contra el mismo contrato OpenAPI (3 estados, error nunca seguro, entradas, límite de tasa con `CF-Connecting-IP`, simulador solo en localhost, nada en la consola) y prueba en workerd local (`wrangler pages dev`). API: 98 de 98.
- **Pendiente del responsable:** fijar el tope diario de solicitudes en Google Cloud (cuotas de Safe Browsing API) y confirmar que la llave solo permita "Safe Browsing API" (revisión S4-7).

## 1. Qué se implementó (paso 1)

| Pieza | Requisitos | Dónde |
|---|---|---|
| Paquete `apps/api`: Node 24 + TypeScript (sin compilar) + Fastify 5.12.8 | ADR-001 | `apps/api/` |
| Validación y normalización del enlace, en el orden del §3: solo http/https, sin credenciales embebidas, sin redes privadas o locales (IPv4, IPv6 y mapeadas), ≤2048 caracteres, sin fragmento | RF-24, AC-4.5 | `src/links/validate.ts` |
| Proveedor Safe Browsing v4 (Lookup): tiempo total de 4 s, un reintento solo ante red o 5xx, disyuntor (5 fallos → 30 s), máximo 20 simultáneas. **Error nunca es "seguro"**. Interfaz para cambiar a v5 o Web Risk | RF-24, D-12, AC-4.7 | `src/links/provider.ts` |
| Simulador de Google para desarrollo (`--simulator`) | D-12 | `src/links/provider.ts` |
| Límite de tasa anónimo (10/min y 60/h por huella HMAC de IP; IPv6 por /64) y presupuesto diario global | AC-4.8 | `src/links/rate-limit.ts` |
| Rutas `/health` y `/v1/links/check`: errores como `problem+json`, cuerpo de 4 KiB como máximo, solo JSON, CORS con lista blanca sin credenciales, cabeceras restrictivas | RF-24, RNF-7 | `src/app.ts` |
| Registros mínimos: `request_id`, ruta, estado, duración y resultado. Sin enlace, IP, llave, `pid` ni `hostname` | RF-19, AC-4.8 | `src/app.ts` |
| Configuración por variables de entorno. La llave solo por `SAFE_BROWSING_API_KEY` | RNF-1, AC-4.6 | `src/config.ts`, `.env.example` |

**Decisiones tomadas al implementar** (se pueden revisar):
- Una coincidencia de Google con un tipo de amenaza **desconocido** (si es la única) se trata como respuesta inválida (502, error). Así nunca se vuelve "seguro", y el contrato del cliente solo admite tipos conocidos. `links-check.md` §4.3 lo dejaba abierto.
- Un enlace de más de 2048 caracteres da **422**, como pide la tabla de pruebas de `links-check.md` §11. El `maxLength` del esquema del OpenAPI habría dado 400, así que los documentos no coinciden. Se siguió el contrato detallado.
- `/health` responde 503 solo si hay `DATABASE_URL` y la base no responde. Una caída de Google no lo degrada (OpenAPI).

## 1b. PostgreSQL local

| Pieza | Requisitos | Dónde |
|---|---|---|
| PostgreSQL 18.7 en `127.0.0.1:5432`. Usuario `contigo_app` sin superusuario ni creación de bases/roles; bases `contigo` y `contigo_test` de su propiedad, sin acceso público | RNF-1 | `apps/api/db/setup-local.sql`, `src/db/setup-cli.ts` |
| Ejecutor de migraciones: orden, una transacción cada una, candado consultivo, suma SHA-256 que detiene si una aplicada cambió | — | `src/db/migrate.ts`, `src/db/migrate-cli.ts` |
| Migración `0001_initial`: el contrato `postgres-schema.sql` (19 tablas). Sin tablas de datos del caso | RF-31, RF-32, RNF-4 | `db/migrations/0001_initial.sql` |
| Conexión con límites (5 conexiones, 2 s para conectar, 5 s por consulta) y `/health` con 503 si la base no responde | RNF-7 | `src/db/pool.ts`, `src/app.ts`, `src/server.ts` |
| Contraseña aleatoria solo en `apps/api/.env` (no se muestra ni se registra). La del superusuario la escribió el responsable en la terminal | RNF-1 | `.env`, `.env.example` |

## 1c. Academia y verificador de perfiles (paso 2)

| Pieza | Requisitos | Dónde |
|---|---|---|
| 5 temas (ciberacoso, perfiles falsos, privacidad, evidencias, denuncia), 2 lecciones cada uno, de 94 a 229 palabras. Empaquetados en el manifiesto base: funcionan sin conexión | RF-20, D-16, AC-4.1 | `apps/web/src/content/academy.ts`, `content/baseline.ts` |
| Validación de `modules` en el manifiesto: claves, posiciones, umbral de 1 a 100, una sola opción correcta por pregunta | RF-20, RF-21 | `core/storage/content-manifest.ts` |
| Lectura por partes: una sección a la vez; la lección queda leída solo con todas vistas | RF-22, AC-4.3 | `features/academy/Academy.tsx` |
| Evaluación de 5 preguntas por tema, con puntaje y explicación por pregunta; aprueba con 70 % (4 de 5), reintentos ilimitados, se guarda el mejor resultado | RF-21, D-13, AC-4.2 | `core/academy/index.ts`, `features/academy/Academy.tsx` |
| IndexedDB versión 3: `academy_progress` y `quiz_results`, en claro, sin fechas, claves opacas | RF-21, RF-22 | `core/storage/academy-repository.ts`, `migrations.ts` |
| Revisar un perfil sospechoso: 11 señales (sí / no / no sé) con peso; 3 niveles orientativos con recomendaciones y aviso de que no es una certeza. Nada se guarda | RF-23, AC-4.4 | `content/profile-check.ts`, `features/help/ProfileCheck.tsx` |
| Rutas opacas `/e1…` (Aprender) y `/a7` (perfil); entradas en Inicio | SEC-16 | `app/routes.ts`, `app/App.tsx`, `features/help/Home.tsx` |
| Aviso de privacidad y pantalla de borrado: el avance de Aprender se guarda sin cifrar y se borra con "Borrar mis datos"; las respuestas del verificador no se guardan | RF-19, RF-18 | `features/privacy/privacy-text.ts`, `features/record/WipeData.tsx` |

**Decisiones tomadas al implementar** (se pueden revisar):
- **Sin fechas** en el progreso y los resultados, aunque el contrato las proponía: en claro dirían cuándo se estudió cada tema (mismo motivo que el hallazgo 3 de la Fase 2). Documentado en `indexeddb-schema.md` §11.
- **Una parte a la vez** en vez de detectar el desplazamiento: es fiable en teléfonos y se puede probar.
- **5 preguntas por tema**: con 70 %, aprueban 4 o 5 correctas.
- **La evaluación no exige leer antes**: RF-21 no lo pide y así se puede repasar.
- **Verificador de perfiles**: las señales, sus pesos (1 a 3) y los cortes (≥3 puntos: algunas; ≥6 o una señal grave: muchas) los propuso el coordinador. Necesitan la misma revisión que la Academia.
- **Lenguaje**: sin marcar género gramatical, igual que el resto de la app (lo revisa una prueba).

## 1d. Verificador de enlaces en la app (paso 3)

| Pieza | Requisitos | Dónde |
|---|---|---|
| Pantalla "Revisar un enlace" (`/#/a8`), entrada en Inicio. Aviso ANTES de enviar: el enlace pasa por el servidor y llega a Google | RF-24, AC-4.11 | `apps/web/src/features/help/LinkCheck.tsx` |
| Cliente: POST a `/v1/links/check` del mismo origen, sin cookies, sin `Referer`, sin caché, sin seguir redirecciones, 12 s máximo. Solo muestra "sin amenazas" con un 200 de forma exacta y sin amenazas; todo lo demás es "no pudimos verificar" | RF-24, AC-4.5, AC-4.7 | `apps/web/src/services/link-check.ts` |
| Proxy del mismo origen en `vite dev` y `vite preview`: solo esa ruta, agrega `X-Forwarded-For`, quita cookies. La CSP sigue en `connect-src 'self'` | RNF-1, AC-1.9, D-17 | `apps/web/vite.config.ts`, `security-headers.ts` |
| `TRUST_PROXY=loopback` en la API: confía en `X-Forwarded-For` solo si la petición viene de la propia computadora | AC-4.8 | `apps/api/src/config.ts` |
| Aviso de privacidad: nueva sección "Al revisar un enlace" (pasa por el servidor, llega a Google, no se guarda, huella diaria para el límite) | RF-19, AC-4.11 | `features/privacy/privacy-text.ts` |
| Pruebas e2e con la API real (simulador) como segundo servidor, en el puerto 8788 | — | `apps/web/playwright.config.ts` |

**Decisiones tomadas al implementar** (se pueden revisar):
- **Proxy del mismo origen** en lugar de abrir la CSP a otro origen: la app no habla con nadie más que con su propio origen. En el hospedaje (D-17), el proxy del hospedaje tendrá que hacer el mismo reenvío.
- **La app muestra sus propios avisos**, idénticos a los de la API (una prueba lo comprueba), en vez de confiar en el texto que llega: así el "no garantiza" aparece siempre.
- **El enlace se muestra como texto**, nunca como enlace que se pueda tocar.
- **Sin internet**, el botón se desactiva y no se envía nada.

## 2. Criterios de aceptación

| Criterio | Estado | Evidencia |
|---|---|---|
| AC-4.5: solo http/https; 3 estados; "no garantiza seguridad" siempre en el primero | ✅ Cumplido en servidor y app | 61 pruebas del servidor: los 3 estados validados contra los esquemas del OpenAPI; 14 entradas inválidas dan 422 sin llamar a Google; el aviso de no garantía siempre va en "sin amenazas". **App (e2e con la API real y el simulador):** sin amenazas con el aviso, amenaza detectada, error que dice "NO significa que sea seguro" y `ftp://` rechazado con mensaje junto al campo |
| AC-4.6: la llave no está en el bundle del cliente ni en el repositorio | ✅ Cumplido | `node scripts/check-secrets.ts`: build con una llave falsa en el entorno (con y sin `VITE_`); ni la llave falsa, ni nada con forma de llave de Google, ni las contraseñas de `.env` aparecen en el build (14 archivos) ni en el repositorio (245). **Verificado que el escaneo detecta**: una llave plantada en `docs/` se encontró. Con la llave real, volver a correrlo |
| AC-4.7: si Google falla o tarda, la respuesta es "error", nunca "sin amenazas" | ✅ Cumplido en servidor y app | **Servidor**, con Google simulado: 400, 401, 403, 429, 500 (con reintento), red caída, tiempo agotado, JSON roto, objeto inesperado, sin llave, disyuntor y presupuesto agotado; ninguno da `no_known_threats`. **App:** 17 respuestas raras (200 sin campos, "sin amenazas" con amenazas, tipos desconocidos, 3xx, 4xx, 5xx) dan error; red caída, HTML en lugar de JSON y tiempo agotado también (unitarias y e2e). **Verificado que la prueba detecta el fallo**: si una respuesta incoherente se toma como "sin amenazas", falla |
| AC-4.8: los registros no contienen el enlace ni la IP; 429 al superar el límite | ✅ Cumplido en local | Los registros de todas las pruebas se capturan y se revisan (sin enlace, IP, llave ni `hostname`). La 11.ª petición en un minuto da 429 con `Retry-After`. Las inválidas cuentan. **No verificado:** los registros del proxy del hospedaje (D-17) |
| AC-4.9: prueba con URLs de prueba de Google | ✅ Cumplido (2026-11-18) | API local con la llave real (sus restricciones en Google Cloud no se verificaron desde aquí), Lookup v4 con `platformTypes: ANY_PLATFORM`: `testsafebrowsing.appspot.com/s/phishing.html` → SOCIAL_ENGINEERING; `/s/malware.html` → MALWARE; `/s/unwanted.html` → UNWANTED_SOFTWARE; `malware.testing.google.test/testing/malware/` → MALWARE; `https://www.google.com/` → sin amenazas conocidas. El registro del servidor no contenía la llave, los enlaces ni la IP. Escaneo de llaves repetido con la llave real: sin hallazgos |
| AC-4.10: disponibilidad ≥95 % con monitor | ⬜ Sin verificar | Necesita hospedaje (D-17) |
| AC-4.11: el aviso de privacidad dice que los enlaces van a Google y pasan por el servidor | ✅ Cumplido (aviso en borrador) | Sección "Al revisar un enlace" (prueba unitaria) y aviso en la pantalla ANTES de enviar (e2e). El aviso completo sigue pendiente de revisión jurídica |
| AC-4.1: los 5 temas, en español, sin cuenta, lecciones ≤600 palabras | ✅ Cumplido (contenido en borrador) | Prueba unitaria de temas, palabras y claves opacas; e2e en Edge: los 5 temas y sus 10 lecciones abren sin conexión y sin cuenta. **Falta** la revisión humana del contenido (D-18): bloquea la publicación |
| AC-4.2: cada tema termina en evaluación con puntaje y retroalimentación; 70 % | ✅ Cumplido | e2e: sin responder avisa; 3 de 5 (60 %) no aprueba y muestra la respuesta correcta y la explicación; al reintentar, 4 de 5 (80 %) aprueba; tras recargar, "Mejor resultado: 80 %. Aprobada." Unitarias: umbral exacto sin redondeos |
| AC-4.3: una lección solo queda leída si se vieron todas sus partes; persiste tras recargar | ✅ Cumplido | e2e: leer 2 de 3 partes y salir deja "Vas en 2 de 3 partes" también tras recargar; leerla completa la marca "Leída" tras recargar. **Verificado que la prueba detecta el fallo**: marcando siempre como leída, falla |
| AC-4.4: el verificador da un resultado orientativo y no guarda datos del perfil | ✅ Cumplido | e2e: se compara TODO el almacenamiento del sitio (IndexedDB, localStorage, sessionStorage, Cache Storage y cookies) antes y después de responder: idéntico. **Verificado que la prueba detecta el fallo**: guardando las respuestas en sessionStorage, falla |

## 3. Pruebas ejecutadas (2026-11-18)

| Prueba | Resultado |
|---|---|
| `typecheck` de todo el proyecto (app y servidor) | Sin errores |
| Unitarias y de contrato del servidor (Vitest) | 71 de 71, en 4 archivos (incluye 10 contra PostgreSQL real) |
| Preparación de PostgreSQL (`setup-cli.ts`, contraseña escrita por el responsable) | Usuario y bases creados |
| Migraciones con `migrate-cli.ts` | `0001_initial` aplicada en `contigo` y `contigo_test`; una segunda corrida en `contigo` no aplicó nada |
| Pruebas de base real (`db.test.ts`, en `contigo_test`) | Migración desde cero, repetición sin cambios, suma cambiada detenida, migración rota revertida sin restos; ninguna tabla de incidentes, evidencias, expedientes ni contactos; correo único sin distinguir mayúsculas (23505); libro de monedas rechaza UPDATE y DELETE (23001) y un segundo premio de la misma lección; borrar cuenta borra en cascada y deja solo la lápida (`user_id`, `deleted_at`); `/health` 200 con la base y 503 con puerto equivocado, sin la contraseña en la respuesta |
| Prueba de humo: servidor real con base real (`node --env-file=.env src/server.ts --simulator` + `curl`) | `/health` 200; los registros no contienen la cadena de conexión |
| Unitarias de la app | 620 de 620, en 40 archivos (27 nuevas: contenido, puntaje, estados, verificador, repositorio y migración 2 → 3) |
| e2e de la Fase 4 en Edge (claro y oscuro) | 10 de 10: AC-4.1 a AC-4.4 y axe-core en `/e1`, `/e1/1`, `/e1/1/1`, `/e1/1/q`, `/a7` y sus resultados, sin infracciones críticas ni graves |
| Batería completa de navegador (regresión de las Fases 1 a 3 más la 4) | 76 de 76 tras corregir 2 fallos de la prueba (ver abajo). La salida rápida y el enlace de privacidad se revisan en todas las rutas, también las nuevas |
| Build | JS inicial 118,5 KB comprimido (antes 107; límite 150, AC-1.8). Precaché: 20 archivos, 498,6 KiB |
| **Paso 3:** pruebas del servidor | 75 de 75 (4 nuevas: `TRUST_PROXY=loopback` y textos iguales a los de la app) |
| **Paso 3:** unitarias de la app | 632 de 632, en 41 archivos (11 del cliente del verificador y 1 del aviso de privacidad) |
| **Paso 3:** batería completa de navegador en Edge, con la API real (simulador) detrás del proxy | 86 de 86. Nuevas: los 3 estados contra la API, ninguna petición a otro origen, el enlace solo en el cuerpo del POST, nada guardado en el navegador, API apagada, respuesta HTML, límite de tasa, sin internet y accesibilidad de la pantalla y sus 3 estados |
| **Paso 3:** prueba manual en el navegador del editor | `vite preview` + API con simulador en el 8787: un enlace con "phishing" dio "Amenaza detectada" a través del proxy |
| **Paso 3:** build | JS inicial 121,2 KB comprimido; precaché 506,7 KiB |
| **Paso 4:** escaneo de llaves (AC-4.6) | Sin hallazgos; detecta una llave plantada |
| **Paso 4:** pruebas del servidor | 76 de 76 (nueva: S4-1, que falló antes de corregir) |
| **Paso 4:** unitarias de la app y comprobación de tipos | 632 de 632; tipos sin errores en app y servidor |
| **Paso 4:** batería completa de navegador | 86 de 86 |
| **Paso 4:** registros reales del servidor | Petición con `X-Forwarded-For`: el registro no tiene el enlace ni la IP |
| **Paso 4:** `pnpm audit` | 3 alertas, todas en herramientas de desarrollo; producción sin alertas (S4-4) |
| **Paso 4:** guarda de `setup-local.sql` (S4-2) | Con `psql` 18 y el usuario de la app: sin la variable se detiene con error; con ella sigue y escapa bien las comillas. El script completo no se volvió a correr (necesita la contraseña de `postgres`) |
| Prueba de humo: servidor real con `node src/server.ts --simulator` y peticiones HTTP con `curl` | `/health` 200; sin amenazas 200; amenaza 200; error 503 con `Retry-After`; inválido 422. Registros reales sin enlace ni IP |

**Fallos encontrados por las pruebas y corregidos (paso 3):**
- Tras un enlace inválido, el foco no volvía al campo: en ese instante el campo seguía desactivado. Ahora se enfoca después de pintar.
- La comparación de textos entre app y API rompía la comprobación de tipos al cruzar paquetes: se movió a las pruebas de la API.

**Fallos encontrados por las pruebas y corregidos (paso 2):**
- La prueba de "lenguaje sin género" encontró palabras como "sola", "segura" y "acompañada" en el borrador: se reescribieron.
- Dos pruebas de navegador buscaban el enlace "Privacidad" por coincidencia parcial y chocaban con el tema "Privacidad" de Aprender: ahora buscan el nombre exacto. No era un fallo de la app.

**Fallos encontrados por las pruebas y corregidos (paso 1):**
- `http://localhost/` daba "dominio no válido" en lugar de "red privada o local".
- `text/plain` daba 400 en lugar de 415: Fastify trae un lector de texto plano, y se quitó.
- Los registros incluían el `hostname` del servidor: se quitó con `base: null`.
- Opción obsoleta de Fastify (`disableRequestLogging`): se migró a `logController`.

## 4. Riesgos y pendientes

- **Para cerrar la Fase 4 faltan cosas del responsable:** quién revisa el contenido de Aprender y del verificador (D-18), y el hospedaje con su monitor (AC-4.10, D-17).
- **Dependencias de desarrollo con alertas (S4-4):** el responsable decidió dejarlas por ahora (2026-11-18). Revisar al actualizar Vitest y `vite-plugin-pwa`.
- **Usuario de base con permisos mínimos (S4-6):** antes de hospedar.

- **Contenido de Aprender y del verificador (D-18):** borrador del coordinador. Falta asignar quién lo revisa, y eso **bloquea la publicación**. Puntos a revisar: datos legales (Ley Olimpia, Ministerio Público), el 088 y las señales del verificador.
- **Avance de Aprender sin cifrar:** quien abra los datos del navegador puede ver qué temas se leyeron (claves opacas, sin fechas). Lo dice el aviso de privacidad. Cifrarlo exigiría el PIN para estudiar.
- **Respuestas de la evaluación visibles:** el contenido trae la respuesta correcta para corregir sin conexión (aceptado en el contrato). Importará cuando las monedas (Fase 5) dependan del puntaje.
- **No probado en teléfonos reales:** solo en Edge con emulación móvil.

- **PostgreSQL:**
  - No se probó el 503 apagando el servicio de PostgreSQL (se probó con un puerto equivocado), para no tocar el servicio del sistema.
  - El esquema pide PostgreSQL 16 y se usa 18.7: funcionó, pero el hospedaje deberá usar 16 o más.
  - Al hospedar: TLS en la conexión, respaldos cifrados y un usuario sin ser dueño del esquema para la app.
  - Las pruebas de base borran y recrean `contigo_test`: nunca apuntar `TEST_DATABASE_URL` a otra base (el código se niega si el nombre no es `contigo_test`).

- **La llave de Google:** funciona (AC-4.9). Dos llaves anteriores (tipo Android y navegador) quedaron escritas en la conversación de trabajo: se recomendó borrarlas en Google Cloud. La llave en uso solo está en `apps/api/.env`; al hospedar, restringirla también por la IP del servidor.
- **Hospedaje (D-17):**
  - Antes de publicar hay que elegirlo, junto con un dominio neutro.
  - Hay que configurar el proxy para que no registre cuerpos ni IP.
  - Con varias instancias, el límite de tasa necesitará un almacén compartido.
- **CORS:** por defecto solo permite `localhost:4173` y `localhost:5173`. Al publicar hay que poner el origen real.
- **Proxy en el hospedaje (D-17):** en local lo hace `vite preview`. El hospedaje tendrá que reenviar `/v1/links/check` a la API, sin registrar cuerpos ni IP, y la API correr con `TRUST_PROXY` adecuado.
- **Modo simulador:** la pantalla dice "Revisado con Google Safe Browsing" aunque sea el simulador, porque el contrato fija ese valor. Solo afecta al desarrollo; el registro del servidor lo avisa.
- **La app completa con Google real** (app → proxy → API → Google) no se ha probado de punta a punta; la API sí, por separado. Tampoco en teléfonos reales.
