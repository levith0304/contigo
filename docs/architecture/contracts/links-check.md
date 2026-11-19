# Contrato detallado: `POST /v1/links/check`

> Estado: **borrador de Fase 0, no aprobado**. Complementa `openapi.yaml`.
> Requisitos: **RF-24** (verificador), **RF-19** (aviso de privacidad), **RNF-1** (llave solo en backend, HTTPS), RNF-7 (una falla no impide pedir ayuda), RNF-9 (mensajes comprensibles), RF-36 (requiere conexión).
> Etiquetas: [CONFIRMADO] dicho por `requerimientos.md` o comprobado en documentación oficial de Google (con fuente); [SUPOSICIÓN]; [PROPUESTA]; [PENDIENTE]; [NO VERIFICADO] = hecho externo no comprobado en esta sesión.

## 1. Alcance y lo que NO hace

- Recibe **un** enlace, lo valida/normaliza y lo consulta en Google Safe Browsing **desde el servidor**. [CONFIRMADO RF-24: "mediante un backend", "la llave de la API solo existe en el backend"].
- Es **anónimo**: no requiere cuenta (RF-24 no la pide; RNF-5). Si la petición trae `Authorization`, el servidor **no la lee** (no se asocia nunca un enlace con una cuenta) [PROPUESTA].
- **Nunca descarga ni visita** el enlace, ni sigue redirecciones, ni resuelve acortadores. Por tanto no existe superficie de SSRF y no se filtra la IP de la usuaria al sitio sospechoso [PROPUESTA].
- No depende de él ninguna función de ayuda (RNF-7). Sin conexión, la PWA muestra "esta función necesita internet" (RF-36).
- Resultado con tres estados (RF-24): `sin amenazas conocidas` | `amenaza detectada` | `error`.

## 2. Contrato HTTP

| | |
|---|---|
| Método y ruta | `POST /v1/links/check` |
| Petición | `Content-Type: application/json`, cuerpo `{ "url": "<texto>" }`, **máx. 4 KiB** de cuerpo [PROPUESTA] |
| Por qué POST y no GET | El enlace no debe quedar en la línea de petición que registran proxies, balanceadores y CDN (privacidad, sección 8). |
| Respuesta `200` | `LinkCheckResult`: `result` ∈ {`no_known_threats`, `threat_detected`}, `threats[]`, `normalized_url`, `disclaimer`, `provider`, `checked_at`, `request_id` |
| Resultado `error` | Se expresa con **estado HTTP de error** + `application/problem+json` con `result: "error"` y `disclaimer` (`LinkCheckProblem`) |
| Regla para el cliente | Todo lo que no sea un `200` válido (incluidos fallo de red, `429`, `5xx`, JSON inválido) = resultado **error**. Jamás se interpreta como seguro. |
| `Cache-Control` | `no-store` |

Por qué el `error` va como estado HTTP y no como `200 {result:"error"}` [PROPUESTA]: el monitoreo (RNF-7, disponibilidad >= 95 %) ve las fallas reales, y es imposible que un cliente mal escrito trate un fallo como "ok" si solo revisa `2xx`. Alternativa descartada: `200` con `result:"error"` (más simple para el cliente, pero oculta fallas a los monitores).

### Códigos de estado

| Estado | `code` (problema) | Cuándo | Resultado para la usuaria |
|---|---|---|---|
| 200 | n/a | Consulta completada | sin amenazas conocidas / amenaza detectada |
| 400 | `validation-error` | JSON inválido o campos extra | error de entrada |
| 413 | `payload-too-large` | Cuerpo > 4 KiB | error de entrada |
| 415 | `unsupported-media-type` | No es JSON | error de entrada |
| 422 | `link-invalid` | Enlace no válido (sección 3) | mensaje específico, no es "error de verificación" |
| 429 | `rate-limited` | Límite de tasa (sección 7) | "Espera un momento" + `Retry-After` |
| 502 | `link-check-unavailable` | Google respondió algo inválido | **error** |
| 503 | `link-check-unavailable` | Google caído/cuota agotada/llave ausente o rechazada/circuito abierto | **error** |
| 504 | `link-check-unavailable` | Tiempo de espera agotado | **error** |

## 3. Validación de entrada y normalización (orden estricto)

El servidor aplica estas reglas **antes** de llamar a Google; cualquier fallo → `422 link-invalid` (con `errors[0].pointer = /url`), sin llamar a Google y **sin repetir el enlace en la respuesta ni en logs**.

1. **Tipo y tamaño:** `url` es string; tras recortar espacios al inicio/fin, longitud entre 1 y **2048 caracteres** [PROPUESTA; límite habitual de URL en navegadores y servidores].
2. **Caracteres:** rechazar si contiene espacios internos o caracteres de control (U+0000-U+001F, U+007F). Mensaje: "El enlace no puede tener espacios. Cópialo completo."
3. **Esquema presente:** debe empezar con `http://` o `https://` (sin distinguir mayúsculas). Un texto sin esquema (`ejemplo.mx/promo`) se rechaza con "Incluye http:// o https://"; **el cliente** puede ofrecer "¿Quisiste decir https://…?" y reenviar [PROPUESTA]. El servidor no adivina el esquema.
4. **Esquema permitido (RF-24):** tras el *parse* con el analizador de URL estándar WHATWG (en Node, `new URL()`), `protocol` ∈ {`http:`, `https:`}. Se rechazan `javascript:`, `data:`, `file:`, `ftp:`, `mailto:`, `intent:`, `blob:`, etc.
5. **Sin credenciales embebidas:** si `username` o `password` no están vacíos (`https://usuario:clave@host/`, o el truco `https://sitio-confiable.com@sitio-malo.com/`) → rechazo. El mensaje no es neutro: "Este enlace trae usuario o contraseña antes del dominio. Es un truco común en engaños: no lo abras." Esto **no** es una verificación ni una garantía [PROPUESTA].
6. **Host válido y público:**
   - no vacío, <= 253 caracteres; internacionalizado → forma ASCII (punycode) que entrega el parser;
   - debe contener al menos un punto (se rechazan `localhost`, nombres de intranet);
   - si es dirección IP: se rechazan loopback, privadas (RFC 1918), enlace local, CGNAT, multicast, reservadas y IPv6 equivalentes. Se aceptan IP públicas.
   - Justificación: no existen en la lista de Google y no tiene sentido gastar cuota. No es una defensa SSRF (no se visita el enlace).
7. **Puerto:** cualquier puerto 1-65535 (el parser lo valida).
8. **Normalización:** (a) usar `href` serializado por el parser (esquema y host en minúsculas, puerto por omisión eliminado, `.`/`..` resueltos); (b) **eliminar el fragmento** `#...`; (c) conservar ruta y *query* tal cual (sin decodificar ni reordenar). Longitud de `normalized_url` también <= 2048.
9. **Un solo enlace por petición** (no arreglos). Evita usar el servicio como proxy de lotes: Google admite hasta 500 URL por petición en Lookup v4 [CONFIRMADO, https://developers.google.com/safe-browsing/v4/lookup-api], nosotros no exponemos esa capacidad.
10. **Canonicalización de Google:** la Lookup API v4 indica que las URL "no necesitan estar canonicalizadas ni codificadas" pero sí ser válidas según RFC 2396 [CONFIRMADO, misma fuente]. No se reimplementa la canonicalización de Google (eso solo haría falta con hash-prefixes; ver sección 5).

La lista anterior debe convertirse en una **tabla de casos de prueba** (sección 11).

## 4. Llamada a Google Safe Browsing (servidor)

### 4.1 Lo comprobado en la documentación oficial (consultada el 2026-11-06)

| Hecho | Estado | Fuente |
|---|---|---|
| Existe **Safe Browsing API v5** además de v4; el portal las lista juntas y no marca cuál es la vigente ni da avisos de baja | [CONFIRMADO] | https://developers.google.com/safe-browsing |
| La página de la **Lookup API v4** no trae aviso de baja; última actualización 2024-09-18 | [CONFIRMADO] | https://developers.google.com/safe-browsing/v4/lookup-api |
| Endpoint Lookup v4: `POST https://safebrowsing.googleapis.com/v4/threatMatches:find?key=API_KEY`; cuerpo con `client{clientId,clientVersion}` y `threatInfo{threatTypes,platformTypes,threatEntryTypes,threatEntries[{url}]}` | [CONFIRMADO] | misma |
| Respuesta v4: sin coincidencias = objeto vacío `{}`; con coincidencias, `matches[]` con `threatType`, `platformType`, `threatEntryType`, `threat.url`, `cacheDuration` | [CONFIRMADO] | misma |
| Lookup v4: hasta 500 URL por petición; "threatMatches method should always use the URL field, never the hash field" | [CONFIRMADO] | misma |
| Valores de amenaza en v5 (`ThreatType`): `MALWARE`, `SOCIAL_ENGINEERING`, `UNWANTED_SOFTWARE`, `POTENTIALLY_HARMFUL_APPLICATION` (más `THREAT_TYPE_UNSPECIFIED`, que se ignora) | [CONFIRMADO] | https://developers.google.com/safe-browsing/reference/rest/v5/hashList |
| **v5**: `hashes.search` es `GET https://safebrowsing.googleapis.com/v5/hashes:search` con prefijos de hash de **4 bytes** (base64), <= 1000 por petición (se esperan <= 30 por URL); respuesta `fullHashes[]` con `threatType` y `attributes` (`CANARY`, `FRAME_ONLY`); el cliente debe ignorar valores desconocidos; `cacheDuration` obligatorio de respetar | [CONFIRMADO] | https://developers.google.com/safe-browsing/reference/rest/v5/hashes/search |
| **v5**: `urls.search` (URL en bruto, <= 50 por petición, método GET con `urls[]` en la query) está bajo la ruta **`v5alpha1`**; caché de resultados negativos hasta 24 h | [CONFIRMADO] (la ruta dice alpha; la página no incluye aviso explícito de estabilidad) | https://developers.google.com/safe-browsing/reference/rest/v5alpha1/urls/search |
| v5 autentica con llave de API en el parámetro `key`; las respuestas de ejemplo de la referencia v5 son protobuf | [CONFIRMADO] (según la página de referencia v5) | https://developers.google.com/safe-browsing/reference |
| Guía de migración v4 → v5: `fullHashes.find` → `hashes.search`; `threatListUpdates.fetch` → `hashLists.batchGet`; Google argumenta datos más frescos; **no da fechas de baja de v4** | [CONFIRMADO] | https://developers.google.com/safe-browsing/reference/Migration.From.V4 |
| La API "es solo para uso no comercial"; el uso comercial se dirige a **Web Risk** | [CONFIRMADO] | https://developers.google.com/safe-browsing , `.../v4/usage-limits` , `.../terms` |
| Términos: "no puede usar la API para fines comerciales" salvo acuerdo aparte; **no define** "fines comerciales" | [CONFIRMADO] | https://developers.google.com/safe-browsing/terms |
| Términos: hay que dar **atribución y aviso visible de que la fiabilidad y exactitud no se pueden garantizar**, antes de que la usuaria use el servicio y con cada advertencia sobre un sitio; no incluir atribución a Google en advertencias de sitios que no están en su lista; no tratar una URL de la lista como insegura salvo que se haya recibido información de Google en los últimos **30 minutos** | [CONFIRMADO] | https://developers.google.com/safe-browsing/terms |
| Cuota: se recibe una cuota por omisión al habilitar la API; **no se publica el número** en las páginas consultadas; se puede pedir ampliación en la consola, con contacto | [CONFIRMADO] (el valor: [NO VERIFICADO]) | https://developers.google.com/safe-browsing/v4/usage-limits |
| Web Risk, precios: Lookup (`uris.search`) gratis los primeros 100 000 llamados/mes, luego 0.50 USD por 1 000; Update: `hashes.search` 50 USD por 1 000 y `threatLists.computeDiff` gratis | [CONFIRMADO] | https://cloud.google.com/web-risk/pricing |

### 4.2 Lo que NO pude comprobar [NO VERIFICADO]

- **Si la Lookup v4 sigue vigente a largo plazo**: no hay aviso de baja en las páginas consultadas, pero la ausencia de aviso no es garantía; la guía de migración no habla de `threatMatches:find`. Hay que **confirmarlo con una llamada real de prueba** antes de construir (sección 11) y revisar de nuevo al iniciar la Fase de implementación.
- **Cuotas numéricas por omisión** y si aplican igual a v5.
- **Valores válidos de `platformTypes`** para la combinación que usamos (`ANY_PLATFORM` es lo que recuerdo; la página consultada solo muestra el ejemplo `WINDOWS` y remite a la página de listas). Se debe verificar con `threatLists.list` o con una prueba.
- Soporte de enviar la llave en la cabecera `X-Goog-Api-Key` en lugar de la query (práctica común en APIs de Google; no verificada para esta API).
- Redacción **exacta** de las advertencias de ejemplo ("User Warnings" en la página de límites de uso): el contenido consultado no la incluía.
- Cómo conserva/usa Google los enlaces enviados por Lookup v4 (política de retención). Los Términos que sí se leyeron solo hablan de `SearchUrls`.
- Endpoints, campos y tipos de amenaza de **Web Risk** (solo se leyó su página de precios).
- URL de prueba oficiales para Safe Browsing (recuerdo `testsafebrowsing.appspot.com`; sin verificar).

### 4.3 Decisión propuesta [PROPUESTA]

1. **MVP:** Lookup API v4 (`threatMatches:find`) detrás de una interfaz interna `ThreatProvider` (`check(normalizedUrl) -> {threats[]}` o lanza error tipado). Razón: es la única opción de **una sola llamada con la URL** documentada como estable en las páginas consultadas, menos código y menos riesgo de error de implementación.
2. **No usar `v5alpha1/urls:search` en producción** (ruta alpha, GET con la URL en la query).
3. **Plan de salida** si v4 se da de baja o si "no comercial" deja de aplicar: implementar otro adaptador (v5 `hashes.search` o Web Risk) sin cambiar el contrato HTTP ni el cliente.
4. **Mapeo de amenazas** (el cliente solo conoce nuestro contrato):

| `threatType` de Google | `label` en español sencillo |
|---|---|
| `SOCIAL_ENGINEERING` | Posible sitio engañoso (suplantación o phishing) |
| `MALWARE` | Posible sitio que instala programas dañinos |
| `UNWANTED_SOFTWARE` | Posible sitio que instala programas no deseados |
| `POTENTIALLY_HARMFUL_APPLICATION` | Posible aplicación dañina |
| desconocido/`UNSPECIFIED` | se **ignora** esa coincidencia (regla de Google para v5); si es la única, el resultado es `threat_detected` con `type` omitido solo si Google indicó coincidencia: [PENDIENTE decidir; propuesta: tratar coincidencia con tipo desconocido como `threat_detected` genérico, nunca como seguro] |

Llamada [PROPUESTA]: `threatTypes` = los cuatro anteriores; `threatEntryTypes=[URL]`; `threatEntries=[{url: normalized_url}]`; `client.clientId = "contigo-backend"` (identifica la implementación, **no** a usuarias; [CONFIRMADO] que `client` identifica el cliente y no a personas). `platformTypes`: [NO VERIFICADO] (ver 4.2).

## 5. Comparativa: Lookup API vs Update API (prefijos de hash)

| Criterio | Lookup (v4 `threatMatches:find`) | Update/hashes (v5 `hashes:search`; v4 `fullHashes.find`) |
|---|---|---|
| **Qué ve Google** | La **URL completa** de cada consulta | Solo **prefijo de 4 bytes** del hash de las expresiones de la URL; Google devuelve hashes completos coincidentes y el servidor compara. Mejor privacidad [CONFIRMADO v5: "no revela la URL completa"] |
| IP | Google ve la IP del servidor de Contigo, no la de la usuaria (arquitectura) [SUPOSICIÓN] | Igual |
| Complejidad de implementación | Baja: una petición JSON | Media-alta: hay que **canonicalizar la URL según el procedimiento de Google, generar hasta ~30 expresiones host/ruta, calcular SHA-256, base64 de prefijos, comparar hashes completos y procesar `attributes`**. [CONFIRMADO que v5 pide seguir "el procedimiento de procesamiento de URL"; el procedimiento mismo: NO VERIFICADO] Un error aquí produce **falsos "sin amenazas"**, el peor fallo posible |
| Modo "lista local" (Update completo) | n/a | Descargar y mantener la base local (`hashLists.batchGet`, codificación Rice-Golomb), tareas periódicas, almacenamiento: desproporcionado para este proyecto |
| Latencia | 1 viaje a Google | 1 viaje (sin lista local) o 0 con lista local |
| Frescura | La del servicio | Google afirma datos más frescos en v5 que en v4 [CONFIRMADO guía de migración] |
| Cuota/costo (Safe Browsing) | cuota por omisión [NO VERIFICADO el valor], uso no comercial | igual |
| Cuota/costo (Web Risk, comercial) | Lookup: 100 000 gratis/mes, luego 0.50 USD/1 000 | Update: 50 USD/1 000 confirmaciones; `computeDiff` gratis [CONFIRMADO] |
| Estabilidad documentada | Sin aviso de baja en las páginas vistas; `v4` | `v5` estable para `hashes`; `urls` en `v5alpha1` |
| Efecto en RF-19 | Texto: "los enlaces que verificas se envían a Google" (exacto) | El texto seguiría siendo veraz (conservador), aunque Google recibe solo prefijos |

**Recomendación:** MVP con Lookup v4 por simplicidad y por la prioridad de **no producir falsos negativos**; documentar en el aviso de privacidad el envío del enlace completo a Google (RF-19). Si el equipo prioriza privacidad frente a Google sobre simplicidad, el adaptador `hashes:search` v5 es la vía, **a costa de implementar y probar con rigor la canonicalización** [decisión: PENDIENTE para el product owner].

## 6. Timeouts, errores y degradación (error ≠ seguro)

Regla de oro: **el único camino a `no_known_threats` es una respuesta de Google correcta, interpretable y vacía de coincidencias.** Cualquier otra cosa es `error`.

| Situación en la llamada a Google | Respuesta de Contigo |
|---|---|
| Timeout de conexión 1.5 s / total 4 s [PROPUESTA] | `504`, `result:"error"` |
| Red caída, DNS, TLS | `503` |
| HTTP 200 con JSON que no se puede parsear o con forma inesperada | `502` |
| HTTP 400 de Google (error nuestro: petición mal formada) | `502`; alerta al equipo (es un defecto) |
| HTTP 401/403 (llave inválida/restringida/API no habilitada) | `503`; **alerta inmediata**; log sin la llave |
| HTTP 429 o cuota agotada | `503` con `Retry-After`; métrica de cuota |
| HTTP 5xx | `503` |
| Llave no configurada (variable ausente) | `503`; el servicio **sí arranca** (RNF-7); `/health` sigue `ok` |
| Circuito abierto (ver abajo) | `503` inmediato |

- **Reintentos:** a lo sumo **1** reintento, solo ante error de red/5xx, con espera aleatoria 100-300 ms y dentro del presupuesto total de 4 s [PROPUESTA]. Nunca reintentar 4xx.
- **Disyuntor (circuit breaker)** [PROPUESTA]: tras 5 fallos consecutivos o >= 50 % de fallos en 30 s, abrir 30 s (responder `503` sin llamar) y luego una petición de prueba. Evita acumular conexiones colgadas.
- **Concurrencia:** máximo 20 llamadas simultáneas a Google; el exceso → `503` con `Retry-After: 5`.
- **Interpretación de la respuesta:** lista blanca de campos; ignorar coincidencias con `threatType` desconocido salvo la regla de la sección 4.3; no reenviar el cuerpo de Google a la usuaria.
- **Texto para `error`** (`LinkCheckProblem.disclaimer` y `detail`): "No pudimos verificar este enlace ahora. Eso NO significa que sea seguro: si tienes dudas, no lo abras." [PROPUESTA] La PWA lo muestra sin culpar a la usuaria (RNF-9).
- **Efecto de `error` en el resto de la app:** ninguno (RNF-7).

## 7. Cuotas y límite de tasa

**Cuota de Google:** el número por omisión no está publicado en las páginas consultadas [NO VERIFICADO]; se ve en la consola y se puede ampliar (con contacto) [CONFIRMADO]. Acciones [PROPUESTA]:
- Contador local de llamadas/día y alerta al 80 %; al llegar al tope configurado (`LINKS_CHECK_DAILY_BUDGET`) responder `503` (y no seguir llamando).
- **Dimensionar:** el límite por IP × usuarios concurrentes plausibles debe quedar por debajo de la cuota. Se calibra cuando se conozca el valor real.

**Límite de tasa propio (anónimo, por IP):**

| Control | Valor [PROPUESTA] |
|---|---|
| Por huella de IP | 10 por minuto y 60 por hora |
| IPv6 | Agrupar por prefijo /64 |
| Peticiones inválidas (422) | **Cuentan** (evita sondeo gratuito de validación) |
| Global | Presupuesto diario de la sección anterior |
| Respuesta al exceder | `429`, `Retry-After`, cabeceras `RateLimit-*` |
| Detrás de proxy | Confiar en `X-Forwarded-For` solo si viene del proxy configurado (`TRUSTED_PROXY_CIDRS`); si no, usar la IP del socket |

**Almacén de contadores:** en memoria si hay una sola instancia; si hay varias, almacén compartido (Redis o PostgreSQL) [PENDIENTE: depende del hosting]. Clave del contador = `HMAC(sal_diaria, ip_normalizada)`, **solo en memoria/almacén con TTL = ventana**, nunca en logs ni en disco duradero.

## 8. Privacidad: no registrar la URL ni la IP en claro, y efecto en RF-19

### Política [PROPUESTA]
1. **No se registra** (ni en logs de aplicación, ni en trazas, ni en métricas, ni en el proxy inverso, ni en el recolector de errores): `url`, `normalized_url`, *query*, cuerpo de la petición, IP de la usuaria, ni la URL saliente hacia Google (si la llave va en la query, esa URL contiene la **llave**).
2. **Sí se registra** (para operar y para RNF-7): `request_id`, marca de tiempo, `result` (`no_known_threats`/`threat_detected`/`error`), cantidad de tipos de amenaza (no el contenido), latencia, estado HTTP de Google, `rate_limited` (booleano). Opcional: huella de IP `HMAC(sal rotativa diaria, IP)` con retención <= 24 h, solo para investigar abuso; si el equipo prefiere cero, se omite [decisión PENDIENTE].
3. **No se persiste nada del enlace.** Los datos de la petición viven solo en memoria durante la petición. Sin tabla de enlaces en la base de datos.
4. **Sin asociación a cuenta.** El endpoint ignora `Authorization`/cookies.
5. Las respuestas de error **no repiten** el enlace. En éxito se devuelve `normalized_url` solo a quien lo envió.
6. El proxy/balanceador debe configurarse para **no registrar cuerpos** y enmascarar IP (o no registrar acceso) en esta ruta [PENDIENTE: hosting].
7. Los enlaces pueden contener datos personales (nombres, identificadores, tokens en la *query*): otro motivo para no guardarlos (RNF-1, LFPDPPP: [PENDIENTE] revisión legal; el documento exige cumplirla, no la detalla).

### Efecto en RF-19 (aviso de privacidad)
RF-19 obliga a decir que **los enlaces verificados se envían a Google**. Con esta política, el texto debe ser veraz y sencillo. Borrador [PROPUESTA, pendiente de revisión legal]:

> **Verificador de enlaces.** Cuando verificas un enlace, nuestro servidor lo envía a Google Safe Browsing para revisarlo. Google recibe el enlace completo y la dirección de nuestro servidor, no la tuya. Contigo no guarda el enlace, no lo relaciona con tu cuenta y no guarda tu dirección IP. Google puede tratar la información según sus propias políticas. Que no se encuentren amenazas no garantiza que un enlace sea seguro.

La última frase sobre la política de Google es [NO VERIFICADO] respecto a su retención exacta; debe revisarse antes de publicar. Si en el futuro se cambia a prefijos de hash, el texto puede decir que Google solo recibe una parte cifrada del enlace.

**Consecuencia sobre la operación:** al no registrar enlaces, **no se pueden auditar** consultas individuales ni reproducir abusos por contenido. Se acepta: la depuración se hace con `request_id` + resultado + estado de Google.

## 9. Seguridad de la llave y configuración

- Variable de entorno / secreto del hosting: **`SAFE_BROWSING_API_KEY`**. Nunca en el cliente (RNF-1), nunca en el repositorio, imágenes, logs, mensajes de error ni en `openapi.yaml`.
- Una llave por entorno (desarrollo, pruebas, producción). Restringir la llave en la consola de Google a la API de Safe Browsing y, si el hosting tiene salida con IP fija, a esa IP [PROPUESTA; la existencia de estas restricciones en la consola es de uso general de Google Cloud, no verificada aquí].
- CI con escaneo de secretos (p. ej. gitleaks) y una prueba que falla si el *bundle* del cliente contiene el patrón de la llave [PROPUESTA].
- Rotación documentada; si se sospecha filtración, revocar y rotar (el servicio responde `503` hasta cargar la nueva, sin caída general).
- Otras variables: `SAFE_BROWSING_TIMEOUT_MS`, `SAFE_BROWSING_CLIENT_ID`, `LINKS_CHECK_DAILY_BUDGET`, `LINKS_CHECK_CACHE_TTL_SECONDS` (ver `backend-skeleton.md`).

## 10. CORS, abuso como proxy y caché

**CORS** [PROPUESTA]: lista blanca exacta de orígenes de la PWA (`CORS_ALLOWED_ORIGINS`), sin `*`; métodos `POST, OPTIONS`; cabeceras permitidas `Content-Type`; **sin credenciales** (`Access-Control-Allow-Credentials` ausente) en esta ruta; `Access-Control-Max-Age: 600`; `Vary: Origin`. CORS **no es control de acceso**: protege a las usuarias de otros sitios, no impide que un script llame al endpoint.

**Abuso como proxy hacia Google** (alguien usa nuestra llave/cuota gratis, o para ver si sus enlaces de phishing ya están marcados) [PROPUESTA]:
- una URL por petición; respuesta de forma fija y mínima (nunca el cuerpo de Google);
- límite de tasa por IP + presupuesto global + disyuntor;
- tamaño de cuerpo y de URL acotados; sin seguir redirecciones;
- no se usa CAPTCHA de terceros (contradice la privacidad); si el abuso real lo exige, reconsiderar [PENDIENTE];
- alertas por picos de 429/uso de cuota.
Riesgo residual aceptado: poder "probar" enlaces en bajo volumen. Es información que Google ya ofrece.

**Caché breve opcional** [PROPUESTA]: **desactivada por omisión en el MVP**; si se activa: solo en memoria, clave `SHA-256(normalized_url)`, TTL = mín(5 min, `cacheDuration` de Google si viene), ambos resultados incluidos, nunca persistente. Respeta la regla de Google de no tratar una URL como insegura con información de más de 30 minutos [CONFIRMADO, Términos]. Beneficio: menos cuota. Costo: datos de URL (aunque hasheados) en memoria; por eso queda en off hasta medir necesidad.

## 11. Pruebas (contrato)

Con Google simulado (servidor falso local; sin llamar a Google en CI):

| Caso | Esperado |
|---|---|
| `https://ejemplo.mx/a#frag` | 200; `normalized_url` sin `#frag` |
| `ejemplo.mx` | 422 (falta esquema) |
| `javascript:alert(1)`, `data:text/html,...`, `file:///etc/passwd`, `ftp://x.mx` | 422 |
| `https://user:pw@ejemplo.mx/` y `https://confiable.com@malo.com/` | 422 con mensaje de advertencia |
| `http://localhost/`, `http://127.0.0.1/`, `http://192.168.1.1/`, `http://[::1]/` | 422 |
| URL de 2049 caracteres; con espacio; con salto de línea | 422 |
| Cuerpo con campos extra / arreglo de URL | 400 |
| Google devuelve `{}` | 200 `no_known_threats` + `disclaimer` con la frase de no-garantía |
| Google devuelve coincidencia por cada tipo | 200 `threat_detected` con `label` correspondiente |
| Google: 400, 401, 403, 429, 500, JSON roto, objeto inesperado, timeout, conexión rechazada | **Nunca** 200 `no_known_threats`; 502/503/504 con `result:"error"` |
| Sin `SAFE_BROWSING_API_KEY` | arranca; la ruta responde 503; `/health` ok |
| Exceder 10/min | 429 con `Retry-After` y `RateLimit-*` |
| Captura de logs durante todas las pruebas | **no contiene** el enlace, la IP ni la llave (aserción automática) |
| Contrato | Respuestas válidas contra `openapi.yaml` |

**Prueba real manual (fuera de CI, una vez al iniciar implementación):** con la llave de desarrollo, consultar (a) un enlace conocido seguro y (b) las páginas de prueba oficiales de Safe Browsing [NO VERIFICADO el sitio exacto] para confirmar que v4 Lookup sigue respondiendo, los `platformTypes` válidos y la cuota visible. Registrar fecha y resultado.

## 12. Uso no comercial (RF-24) frente a RF-28 y Web Risk

- Safe Browsing API es de **uso no comercial**; el uso comercial se dirige a Web Risk [CONFIRMADO]. Los Términos **no definen** "comercial" [CONFIRMADO].
- **Hoy** Contigo es gratuito (RF-01, RF-02, RF-10, RF-12, RF-20: "siempre gratuito") y no vende monedas (RF-25), lo que encaja razonablemente con "no comercial" [SUPOSICIÓN; interpretación jurídica: PENDIENTE].
- **RF-28** (pago con dinero real por formatos, Fase 2 *de producto*, fuera de alcance ahora) introduciría ingresos. Es probable que el uso de Safe Browsing deje de ser "no comercial" [SUPOSICIÓN]; la condición de RF-24 "uso no comercial" **entra en conflicto** con RF-28 si ambos coexisten. Antes de activar RF-28 hay que: (a) pedir criterio a Google/legal, o (b) migrar a **Web Risk** (Lookup gratis hasta 100 000 llamados/mes, luego 0.50 USD/1 000 [CONFIRMADO], requiere cuenta y facturación de Google Cloud).
- Diseño para absorber el cambio: adaptador `ThreatProvider`, contrato HTTP invariante, variable `THREAT_PROVIDER` ∈ {`safebrowsing_v4`, `webrisk`} [PROPUESTA]. Los detalles de la API de Web Risk (endpoint, campos, tipos) **no se verificaron**: [NO VERIFICADO].
- Esto **no bloquea** la Fase 0 ni el MVP; sí debe constar como riesgo registrado ligado a RF-28.

## 13. Reglas de presentación para el cliente (derivadas de RF-24 y de los Términos)

1. Mostrar **siempre** `disclaimer` junto al resultado (RF-24; Términos de Google: aviso de que la fiabilidad no se puede garantizar) y **antes** del primer uso una nota visible de que el resultado puede no ser exacto [CONFIRMADO Términos; texto: PROPUESTA].
2. Colores/iconos nunca el único portador del resultado; lenguaje sin tecnicismos (RNF-9).
3. `no_known_threats` se muestra como "Sin amenazas conocidas", **nunca** como "Seguro".
4. `threat_detected`: atribuir a Google Safe Browsing en la advertencia [CONFIRMADO Términos]; la atribución **no** debe aparecer en resultados sin amenaza que parezcan advertencias [CONFIRMADO Términos, punto 3]; redacción exacta sugerida por Google: [NO VERIFICADO]. Revisión legal [PENDIENTE]. Por esa razón `provider` es informativo y el cliente decide dónde mostrarlo.
5. El cliente no guarda el enlace verificado (no hay historial) [PROPUESTA; RF-24 no pide historial].

## 14. Preguntas abiertas de este contrato

1. [PENDIENTE] Producto: ¿MVP con Lookup v4 (propuesto) o con hash-prefixes v5 por privacidad?
2. [PENDIENTE] Legal: interpretación de "uso no comercial" y su interacción con RF-28 / RF-26; texto final de RF-19.
3. [PENDIENTE] Huella de IP efímera para abuso: ¿sí (24 h) o cero?
4. [PENDIENTE] Hosting: almacén de contadores compartido y configuración de logs del proxy.
5. [NO VERIFICADO] Cuotas reales, `platformTypes`, vigencia de v4: resolver con la prueba real manual.
