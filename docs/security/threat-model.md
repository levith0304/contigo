# Modelo de amenazas (STRIDE) — Contigo

- **Estado:** PROPUESTO. Fase 0 (solo documentos). **Rol:** security-engineer. Fuente de requisitos: `docs/requerimientos.md` (38 RF + 9 RNF).
- Documentos hermanos: `docs/architecture/contracts/encrypted-record-format.md` (formato v1) y `docs/architecture/decisions/ADR-002-cifrado-local-pin.md` (decisiones).
- **Etiquetas:** [CONFIRMADO] viene de `requerimientos.md` · [SUPOSICIÓN] · [PROPUESTA] · [PENDIENTE] decide el usuario · [NO VERIFICADO] hecho externo que no comprobé en esta sesión · ESTIMACIÓN = cifra calculada con supuestos declarados, no medida.
- **Principio rector:** el adversario más probable no es un criminal técnico sino **una pareja/agresor con acceso físico al teléfono** y tiempo, que puede coaccionar. El diseño debe fallar hacia la **discreción y la ayuda inmediata**, nunca hacia la pérdida de evidencia por acción del agresor.

---

## 1. Activos

| ID | Activo | Por qué importa |
|---|---|---|
| A-01 | Expediente: incidentes, evidencias, borradores (RF-05, 06, 07, 09) | Prueba del caso; su exposición pone en riesgo a la víctima |
| A-02 | Contactos de confianza: nombres y teléfonos (RF-13) | La red de apoyo puede ser acosada; revela con quién habla la víctima |
| A-03 | **El hecho de usar Contigo** (icono, nombre, notificaciones, historial, huellas en el SO) | Su descubrimiento puede escalar la violencia (RF-15, RF-17) |
| A-04 | PIN, KEK, DEK, DK, privada del sello | Controlan A-01/A-02 |
| A-05 | Cuenta opcional: correo, hash de contraseña, sesión (RF-29/30) | Vincula identidad real con la app; fuga = daño |
| A-06 | Progreso, monedas, formatos desbloqueados, preferencias (RF-20..27, 33) | Poca sensibilidad; algo revela temas estudiados (A-03) |
| A-07 | Integridad del contenido público: teléfonos de líneas de ayuda, guías, formatos (RF-02, 03, 11, 12, 37) | Si se manipula, desvía a la víctima hacia el atacante |
| A-08 | Disponibilidad de la ayuda sin conexión (RF-36, RNF-7) | La ayuda debe funcionar aun sin red/backend |
| A-09 | Secretos del servidor: llave de Safe Browsing, credenciales de BD, de admin, de despliegue (RNF-1) | Abuso/fuga |
| A-10 | Suscripciones push (RF-17) | Vincula dispositivo con servidor |
| A-11 | Enlaces pegados al verificador (RF-24) | Pueden revelar cuentas/perfiles de la víctima o del agresor |

## 2. Actores

| ID | Actor | Capacidades supuestas | Alcance |
|---|---|---|---|
| AC-01 | **Persona del hogar con acceso casual** (teléfono compartido) | Abre apps, ve notificaciones, historial, galería; sin herramientas | En alcance |
| AC-02 | **Pareja/agresor con el teléfono desbloqueado**, quizá sabe o adivina el PIN, quizá coacciona | Tiempo, abre la PWA, prueba PIN, ve el SO, puede instalar apps ordinarias, puede mirar por encima del hombro | En alcance, con límites (coerción no se puede impedir) |
| AC-03 | **Quien copia/extrae datos del navegador**: copia del perfil, respaldos del SO, sincronización del navegador, herramienta forense comercial | Obtiene bytes de IndexedDB/Cache; fuerza bruta offline con GPU/nube | En alcance parcial: ver §5 |
| AC-04 | **Pérdida del PIN** (no es adversario, es evento) | — | En alcance (RF-08) |
| AC-05 | Atacante de red (Wi‑Fi, proxy, ISP, **router controlado por la pareja**) | MitM, DNS, observar SNI | En alcance TLS; metadatos de red no protegibles |
| AC-06 | Abusador del backend (bots, scraping, DoS, credential stuffing) | Volumen de peticiones | En alcance |
| AC-07 | **XSS / cadena de suministro / service worker malicioso** | Ejecuta JS en el origen o sirve código malo persistente | En alcance (prioridad alta: comparte origen con las llaves) |
| AC-08 | **Administrador malicioso o cuenta de admin comprometida** (RF-37) | Cambia lecciones, directorio, formatos | En alcance |
| AC-09 | Malware/stalkerware con privilegios (root, accesibilidad, keylogger, captura de pantalla) | Ve todo | **Fuera de alcance** (§8) |
| AC-10 | Autoridad/orden judicial sobre el servidor | Pide datos de cuentas | Mitigado por minimización (RF-31 excluye incidentes); sin consejo legal [PENDIENTE legal] |

## 3. Superficies y fronteras de confianza

```
[Usuaria] ─toques─ [PWA en el navegador del teléfono]  ←— frontera 1: el SO/navegador (AC-01/02/03/09)
                      │  JS del origen (XSS, deps)      ←— frontera 2: código que comparte origen con las llaves (AC-07)
                      │  IndexedDB (crypto_meta, records, sealed_drafts), Cache Storage, SW
                      │  apps externas: wa.me/sms/tel, selector de archivos/cámara, descargas (PDF)
                      ▼ HTTPS                            ←— frontera 3: red (AC-05)
              [Backend Node/PostgreSQL]  ←— frontera 4: abuso (AC-06)
                 ├─ /api/auth (RF-29/30)   ├─ /api/sync (RF-31)   ├─ /api/links/check → Google Safe Browsing (RF-24)
                 ├─ /api/push (RF-17)      └─ /api/content (lectura pública)
              [Panel admin (RF-37)]  ←— frontera 5: privilegios (AC-08)
              [CI/CD, npm, dominio/DNS/TLS]  ←— cadena de suministro (AC-07)
```

## 4. Análisis cuantitativo del ataque offline al PIN (conflicto RF-08/RF-16)

**Hecho estructural:** un PIN de 4–6 dígitos tiene 10^4–10^6 combinaciones. Si el atacante obtiene los bytes (`crypto_meta` + `records`), el bloqueo temporal del cliente no interviene: prueba PIN candidatos contra la envoltura de la DEK sin pasar por la UI.

**Supuestos (ESTIMACIÓN, no medidos en esta sesión):** una GPU de gama alta ≈ 10^10 iteraciones PBKDF2‑HMAC‑SHA256/s (orden de magnitud; las cifras publicadas de hashcat varían con la GPU) [NO VERIFICADO]; alquiler ≈ US$0.5–1.5/h por GPU [NO VERIFICADO]; Argon2id de 64 MiB, t=3 limitado por ancho de banda de memoria: 500–5 000 intentos/s por GPU (muy incierto). Cálculo reproducible en `cost.py` (apéndice C del contrato de formato).

| Secreto | Espacio | PBKDF2 600 000 it. (peor caso, 1 GPU) | PBKDF2 1 500 000 it. | Argon2id 64 MiB t=3 |
|---|---|---|---|---|
| PIN 4 dígitos | 10^4 | ≈ 0.6 s | ≈ 1.5 s | ≈ 2–20 s |
| PIN 5 dígitos | 10^5 | ≈ 6 s | ≈ 15 s | — |
| PIN 6 dígitos | 10^6 | **≈ 1 min** (costo ≈ US$0.01–0.03) | ≈ 2.5 min | ≈ 3–33 min |
| Frase 5 palabras al azar (7776^5 ≈ 2^64.6) | 2.8·10^19 | ≈ 5·10^7 años‑GPU | ≈ 1.4·10^8 | ≈ 2·10^8–2·10^9 años‑GPU |

Conclusiones honestas:
1. **Ningún KDF salva un PIN de 4–6 dígitos frente a quien copió los datos.** Pasar de PBKDF2 a Argon2id mueve "un minuto" a "decenas de minutos"; sigue siendo centavos a unos pocos dólares (ESTIMACIÓN). Por eso **no justifico en v1 la dependencia WASM de Argon2id** (tamaño, auditoría, superficie de cadena de suministro, [NO VERIFICADO] disponibilidad nativa en WebCrypto hoy). PBKDF2‑SHA256 nativo con iteraciones calibradas es suficiente para el beneficio real que da (encarecer a atacantes casuales y a herramientas ingenuas). El campo `kdf.alg` deja la puerta abierta a Argon2id.
2. **Llave ligada al dispositivo (DK, CryptoKey no extraíble):** impide que un script (XSS) **exporte** la llave y ayuda cuando el atacante solo logra leer los registros por JS; **no** protege contra copia del perfil completo, porque el material de la llave vive en el almacenamiento del navegador [NO VERIFICADO para cada navegador; asumir lo peor]. Se incluye como capa barata, sin prometer más.
3. **Frase de paso opcional larga** (≥ 5 palabras al azar o ≥ 14 caracteres aleatorios) es **la única** forma de protección fuerte contra AC‑03. Cuesta usabilidad en emergencia; es una opción, no el valor por defecto (ADR‑002 D‑05; agrega una capacidad que RF-16 no pide → [PENDIENTE] aprobación).
4. **Ataque en línea (UI, AC-02):** con la política del contrato (5 intentos libres, luego 30 s/60 s/5 min/15 min/1 h…) recorrer 10^4 PIN toma ≈ 1.1 años y 10^6 ≈ 114 años (ESTIMACIÓN sobre la política); es **buena** protección contra la pareja que solo tiene el teléfono, siempre que no pueda leer los datos fuera de la UI ni cambiar el reloj.
5. **Dónde está el riesgo real de AC-03:** extraer IndexedDB de un teléfono no rooteado normalmente exige respaldo completo del SO, herramientas forenses o malware. [NO VERIFICADO] qué respaldos de iOS/Android incluyen datos de sitios web/PWA; asumir que **un respaldo completo del teléfono podría incluirlos**. Chrome sincroniza historial/pestañas/contraseñas/autorrelleno pero [NO VERIFICADO] no el contenido de IndexedDB de sitios.
6. **Qué NO se puede garantizar:** secreto del expediente frente a un atacante con los bytes y recursos moderados cuando se usa PIN de 4–6 dígitos; borrado físico; protección ante coerción; protección ante malware con privilegios.

**Recomendación PIN:** UI por defecto a 6 dígitos (se permiten 4 por RF-16), lista de PIN débiles, no autoenviar al 6.º dígito, no guardar la longitud (contrato §7).

## 5. Tabla STRIDE

Categorías: **S** suplantación · **T** manipulación · **R** repudio · **I** divulgación · **D** denegación · **E** elevación. "SEC" apunta a §9.

### 5.1 Dispositivo compartido / pareja con acceso (AC-01, AC-02)

| ID | Cat | Amenaza | Mitigación | Riesgo residual | RF/RNF | SEC |
|---|---|---|---|---|---|---|
| T-01 | S/I | La pareja adivina el PIN en la UI o lo ve por encima del hombro | Bloqueo escalonado persistente con escritura previa; PIN débil rechazado; teclado numérico `type=password`, sin eco; 6 dígitos por defecto | Mirada por encima del hombro y coerción no se impiden. Medio | RF-16 | SEC-05, SEC-26 |
| T-02 | I | La pareja ve el icono/nombre/título/notificaciones y descubre que usa una app de ayuda | Modo discreto (RF-15): nombre/icono neutros, sin `shortcuts` reveladores, `<title>` y rutas neutras; notificaciones neutras; dominio sin palabras de acoso | El dominio/URL y la existencia de datos del sitio pueden delatar; el SO muestra el nombre de instalación. Medio | RF-15, RF-17 | SEC-16, SEC-17 |
| T-03 | I | Fugas visuales/locales: selector de apps (app switcher), capturas, teclado predictivo que aprende texto, portapapeles, historial del navegador si se usa sin instalar | Cobertura neutra en `hidden`; `autocomplete=off`, `autocorrect=off`, `spellcheck=false` en campos sensibles; no copiar al portapapeles datos del expediente; recomendación de instalar la PWA | **No controlable por una PWA** (no hay FLAG_SECURE ni teclado incógnito): ver §8. Alto, aceptado | RF-05, RF-06, RF-16 | SEC-26, SEC-27 |
| T-04 | I | **Coerción**: la pareja obliga a desbloquear | Ninguna técnica en v1. Opciones futuras (PIN señuelo/expediente falso, borrado de pánico) [PENDIENTE D-08] | Alto; fuera de alcance de v1 | RF-16 | — |
| T-05 | I | El PDF exportado queda en Descargas/nube/galería, en claro, con evidencias | Advertencia previa y posterior, metadatos mínimos, EXIF de ubicación removido por defecto, contraseña opcional del PDF; guía para borrarlo | Alto: el PDF sale del cifrado por diseño [PENDIENTE D-03] | RF-09, RF-10 | SEC-21 |
| T-06 | I | El mensaje de aviso queda en el historial de WhatsApp/SMS y en el historial del navegador (URL `wa.me?text=`); `wa.me` pasa por servidores de Meta | Texto por defecto neutro y editable; número validado E.164; sin `window.open` con URL en el historial si se puede evitar; `Referrer-Policy: no-referrer`; instruir a borrar el chat | Medio: la PWA no controla la app de mensajería | RF-14 | SEC-20 |
| T-07 | I | Evidencias originales quedan en la galería/cámara con EXIF/GPS | Aviso post‑importación; EXIF fuera del PDF por defecto; la PWA no puede borrar de la galería | Alto, aceptado y comunicado | RF-06 | SEC-21 |
| T-08 | I | Datos de usuario descubiertos en Academia/monedas (texto de módulos estudiados) sin PIN | Claves genéricas, sin marcas de tiempo finas; decisión consciente: no cifrar (D-06) | Bajo–medio: revela interés en temas, no casos | RF-20..27, RF-33 | SEC-28 |
| T-09 | I | Sellado: el número de borradores sellados revela que se pulsó ayuda | Tope de 20; se puede desactivar (opción A pura) | Bajo | RF-01 | SEC-08 |
| T-10 | T | Borradores falsos creados por quien abre la app bloqueada | Se marcan "creados con la app bloqueada"; solo `t` y `src` | Bajo | RF-01, RF-16 | SEC-08 |
| T-11 | T | Edición de `crypto_meta`/`lockout`/`seal.pub` por quien escribe el perfil | Al desbloquear se verifica la pública del sello; el tamaño y tipos se validan; no se puede evitar desde el disco | Fuera del modelo (quien escribe el perfil ya controla el dispositivo) | RF-16 | SEC-03 |
| T-12 | D | **Borrado inducido de evidencia**: autoborrado por intentos fallidos, o borrado (RF-18) por quien tiene la app abierta | **Sin autoborrado por defecto**; RF-18 con doble confirmación y requiere PIN reciente/desbloqueo [PROPUESTA] | Quien tenga la app desbloqueada puede borrar (RF-18); el PDF/exportación es el contrapeso | RF-18, RF-16 | SEC-07, SEC-10 |

### 5.2 Copia de datos, respaldos, sincronización, pérdida (AC-03, AC-04)

| ID | Cat | Amenaza | Mitigación | Riesgo residual | RF/RNF | SEC |
|---|---|---|---|---|---|---|
| T-13 | I | Copia del perfil/IndexedDB y **fuerza bruta offline** del PIN | AES‑256‑GCM con DEK aleatoria; KEK de PBKDF2 calibrado ≥ 600 000; capa DK; frase de paso opcional | **PIN 4–6 dígitos cae en segundos‑minutos (ver §4)**. Alto con PIN; bajo con frase larga | RF-08, RF-16, RNF-1 | SEC-01, SEC-04 |
| T-14 | I | Respaldos del SO / sincronización del navegador incluyen datos del sitio [NO VERIFICADO] | Mismo cifrado; aviso en aviso de privacidad (RF-19) | Igual que T-13 | RF-08, RF-19 | SEC-04 |
| T-15 | I | XSS lee IndexedDB y exfiltra para crackear luego | DK no extraíble inutiliza lo exfiltrado sin la llave; CSP estricta; Trusted Types | Si el XSS actúa con la app desbloqueada, usa la DEK en caliente (ver T-30) | RNF-1 | SEC-13 |
| T-16 | D | **Pérdida del PIN = pérdida de datos** (RF-08); también limpiar datos del navegador o desalojo de almacenamiento | Aviso de RF-08 antes del primer registro; `navigator.storage.persist()`; exportación PDF (con sus riesgos); clave de recuperación opcional [PENDIENTE D-02] | Sin recuperación por defecto: pérdida total posible. Aceptado y comunicado | RF-08, RF-18, RF-19 | SEC-30 |
| T-17 | I | Borrado (RF-18) no físico: restos en LevelDB/flash/respaldos | Borrado criptográfico primero (eliminar `crypto_meta`), luego registros y la base; sin prometer borrado forense | Restos + PIN débil ⇒ recuperables. Medio | RF-18 | SEC-10 |
| T-18 | T | Reutilización de IV o RNG deficiente; degradación de parámetros KDF | IV aleatorio por cifrado; rotar a 2^22 cifrados; `iter` mínimo verificado al leer | Prácticamente nulo | RF-08 | SEC-02, SEC-04 |
| T-19 | I | Metadatos visibles: id, kind, tamaño aproximado, número de registros | Relleno a 256/4096; sin índices en claro salvo `kind` | Medio‑bajo, declarado | RF-08 | SEC-01 |
| T-20 | I | PIN/plaintext en memoria, logs, errores, volcados | Sin `console.log` de secretos; DEK no extraíble; bloqueo suelta referencias | JS no garantiza borrado de memoria; bajo | RF-16 | SEC-06 |

### 5.3 Red (AC-05)

| ID | Cat | Amenaza | Mitigación | Riesgo residual | RF/RNF | SEC |
|---|---|---|---|---|---|---|
| T-21 | I/T | MitM, downgrade a HTTP | HTTPS obligatorio, HSTS con preload, TLS ≥ 1.2, `upgrade-insecure-requests`, cookies `Secure` | Bajo | RNF-1, RF-30 | SEC-25 |
| T-22 | S | Sitio clon/typosquatting que captura PIN o cuenta | Dominio propio fijo, HSTS preload, no pedir PIN fuera del origen; el PIN **nunca** se envía al servidor | Medio (la víctima puede no notar el clon) | RF-16, RF-29 | SEC-25 |
| T-23 | I | Quien controla el router ve DNS/SNI de `contigo…` | Dominio de aspecto neutro [PROPUESTA]; TLS ECH [NO VERIFICADO] | **No protegible**; medio | RF-15 | SEC-16 |

### 5.4 Backend (AC-06)

| ID | Cat | Amenaza | Mitigación | Riesgo residual | RF/RNF | SEC |
|---|---|---|---|---|---|---|
| T-24 | D/E | Abuso de `/api/links/check` como proxy gratuito hacia Google (cuota/costo/ban) y SSRF | Solo `http(s)`; longitud ≤ 2048; parseo WHATWG; el servidor **nunca** conecta a la URL, solo la envía a Google; límites por IP (p. ej. 20/min, 200/día [PROPUESTA]) y tope global con *circuit breaker*; respuesta mínima | Bajo‑medio | RF-24, RNF-1 | SEC-18 |
| T-25 | I | URLs de la víctima en logs/BD/caché del servidor y envío a Google | POST con cuerpo JSON (no en URL/consulta); registros sin cuerpo; caché solo en memoria con TTL ≤ 5 min y clave SHA‑256; RF-19 informa del envío a Google | Google recibe la URL (inevitable con la API de consulta) | RF-19, RF-24 | SEC-19 |
| T-26 | S/D | Credential stuffing / enumeración de correos en registro e inicio de sesión | Límite por cuenta+IP, respuestas y tiempos uniformes, mensajes que no revelan si el correo existe, hash Argon2id o scrypt | Medio | RF-29, RF-30, RNF-5 | SEC-22 |
| T-27 | I | Fuga de la BD de cuentas (correo ⇒ identidad) | Minimización (solo correo+hash+progreso), cifrado en reposo del disco, copias con retención corta, borrado real al eliminar cuenta | Medio | RF-31, RF-32, RNF-5, RNF-1 | SEC-22, SEC-29 |
| T-28 | T | Monedas falsificables en cliente; replay en sincronización | Reglas verificadas en servidor para cuentas (tope diario, primera vez, historial); local‑only = mejor esfuerzo, declarado | RNF-4 **no es garantizable** sin cuenta; impacto bajo (solo cambia presentación, RF-26) | RNF-4, RF-25..27, RF-31 | SEC-28 |
| T-29 | D | DoS del backend deja sin ayuda | Ayuda 100 % offline/estática (SW); el backend nunca está en la ruta de RF-01/02/03/04 | Bajo | RNF-7, RF-36 | SEC-08, SEC-15 |
| T-38 | I | Suscripción push vincula dispositivo con servidor; eventos que la generan [PENDIENTE] | Sin push hasta definir eventos; payload solo códigos opacos (cifrado de push estándar); texto generado en el cliente desde un diccionario neutro; RF-19 lo declara | Medio; depende de la decisión | RF-17, RF-19 | SEC-17 |

### 5.5 XSS, cadena de suministro, service worker (AC-07)

| ID | Cat | Amenaza | Mitigación | Riesgo residual | RF/RNF | SEC |
|---|---|---|---|---|---|---|
| T-30 | T/E/I | XSS en el origen (contenido de admin, enlaces de agresor, nombres de archivo, generación de PDF) captura el PIN o usa la DEK en memoria | CSP `script-src 'self'` sin `unsafe-inline`, Trusted Types, render por DOM seguro (nunca `innerHTML` de contenido), sanitización de todo lo externo; contenido de admin como datos estructurados | Si hay XSS con la app desbloqueada, **se pierde la confidencialidad de la sesión**. Medio | RNF-1, RF-37 | SEC-13, SEC-23 |
| T-31 | T | Dependencia npm maliciosa o build comprometido | Sin scripts de terceros; dependencias fijadas con *lockfile* y hash; `npm ci --ignore-scripts`; auditoría e inventario (SBOM) en CI; WebCrypto sin librerías cripto | Medio‑bajo | RNF-1 | SEC-14 |
| T-32 | T | Service worker malicioso/desactualizado persiste y sirve código viejo; envenenamiento de caché | `sw.js` con `no-cache`; precaché versionado por hash; las rutas `/api/*` jamás se cachean; actualización controlada | Una intrusión al servidor aún puede publicar un SW malo (T-31) | RF-36 | SEC-15 |
| T-33 | I/T | Extensiones del navegador o inyección en el navegador | No controlable | Fuera de alcance | — | — |

### 5.6 Administración (AC-08)

| ID | Cat | Amenaza | Mitigación | Riesgo residual | RF/RNF | SEC |
|---|---|---|---|---|---|---|
| T-34 | T/S | Admin malicioso o cuenta robada cambia teléfonos de líneas de ayuda y enlaces (desvío de víctimas) | Aprobación por **dos personas** para directorio/formatos; contenido **firmado** (ECDSA P‑256, pública fijada en la app) y verificado antes de cachear; validación de formato (teléfonos, dominios permitidos); registro de auditoría inmutable | Con dos administradores confabulados persiste | RF-02, RF-11, RF-37 | SEC-23 |
| T-35 | T/E | Admin inserta HTML/JS en lecciones ⇒ XSS en todos los usuarios | Lecciones como estructura (Markdown restringido) y render seguro; CSP/TT; panel en origen separado | Bajo‑medio | RF-37, RF-20 | SEC-23 |
| T-36 | R | Cambios de admin sin trazabilidad | Registro de auditoría append‑only con usuario, hora, diff | Bajo | RF-37 | SEC-23 |
| T-37 | S/E | Panel admin con autenticación débil, IDOR | MFA (WebAuthn/TOTP), sesión corta, roles mínimos, origen separado, límites de intentos | Bajo‑medio | RF-37 | SEC-23 |

## 6. Conflictos de requisitos analizados

### 6.1 RF-16 vs RF-01/RNF-6 (PIN protege "las funciones de ayuda" ↔ ayuda en ≤ 3 toques sin sesión) — [PENDIENTE: decisión del usuario D-01]
RF-16 dice "proteger el acceso al expediente **y a las funciones de ayuda** mediante un PIN"; RF-01/RNF-6 exigen ayuda en ≤ 3 toques sin iniciar sesión (sin sesión ≠ sin PIN, pero un PIN de 4–6 dígitos ya consume 4–6 toques si se cuentan).

| Criterio | A: ayuda pública, PIN solo para expediente/contactos | B: todo tras PIN | C: A + borrador sellado |
|---|---|---|---|
| Ayuda en ≤ 3 toques (RF-01, RNF-6) | Sí | **No** (si el PIN cuenta como toques) [SUPOSICIÓN] | Sí |
| Cumple RF-16 literal ("funciones de ayuda") | Parcial | Sí | Parcial |
| Descubrimiento por la pareja al abrir la app | Ve el botón de ayuda y la guía | Solo pantalla de PIN | Igual que A |
| Fecha/hora de RF-01 si la usuaria no desbloquea | Se pierde (solo en memoria) | N/A | Se conserva cifrada |
| Complejidad | Mínima | Mínima | Media (ECDH+HKDF, un almacén extra) |
| Riesgo | Discreción | Víctima sin acceso en crisis (olvida PIN, está interrumpida) | Revela cantidad de pulsaciones; borradores falsos |

**Recomendación [PROPUESTA]:** **A como base + interruptor `lock_scope`** (`'data'` por defecto: ayuda pública; `'all'`: pantalla de PIN antes de todo, para quien su amenaza principal es que la pareja abra la app) **+ C acotado** (solo timestamp, tope 20) como componente de prioridad "Should", cuyo esquema queda cerrado en el contrato pero cuya implementación puede diferirse sin tocar el resto. Justificación: en crisis lo que cuesta vidas es el bloqueo de la ayuda, y el contenido de ayuda es público (no contiene datos de la usuaria); lo sensible (expediente, contactos) sí queda tras PIN. El costo de A es discreción, mitigada por RF-15 y por `lock_scope: 'all'`. Reconozco que **esto contradice parcialmente el texto de RF-16** y debe aprobarlo el usuario (la salida rápida, RF-04, es visible en todas las pantallas y bloquea).

**Contactos (RF-13/14):** siguen cifrados tras el PIN. En emergencia con la app bloqueada, la usuaria desbloquea (PIN corto) o llama a las líneas públicas (RF-02). Alternativa descartada: contacto de emergencia en claro (expondría la red de apoyo a la pareja). Se puede ofrecer que, al configurar un contacto, la usuaria lo vea como "disponible tras PIN".

### 6.2 RF-08/RF-16 y pérdida del PIN
Ver §4. Opciones de pérdida de PIN: **sin recuperación** (recomendado por defecto: coherente con RF-08 "limpiar datos borra el registro" y con que un papel con clave de recuperación delata y da acceso total a quien lo encuentre) vs **clave de recuperación impresa** (mejor para olvido, peor para AC-01/02). Efecto en RF-18: ninguno negativo (borrar `crypto_meta` destruye todas las envolturas). Efecto en RF-19: el aviso debe decir explícitamente cuál es la política. **[PENDIENTE D-02].**

### 6.3 RF-09: el PDF sale del cifrado
Opciones:
1. **PDF sin contraseña** (para entregarlo a autoridades), con advertencias fuertes y guía de borrado. Máxima usabilidad, máximo riesgo (Descargas/nube).
2. **PDF con contraseña** (cifrado nativo del PDF, AES‑256 si la librería lo soporta [NO VERIFICADO]; la contraseña la elige la usuaria, distinta del PIN). Mitiga T-05, pero la autoridad necesita la contraseña, y contraseñas cortas se rompen.
3. **Doble salida**: PDF presentable (sin contraseña, opcional con ella) + **respaldo cifrado** (`.contigo`, AES‑GCM con frase de paso) **con importación**. RF-09 dice "que además sirva como respaldo" pero **no define importación**; un PDF no se puede restaurar. Esto sería un requisito nuevo → [PENDIENTE D-03].
4. Compartir con la hoja de compartir del SO sin guardar archivo: sigue dejando copia en la app destino.

Recomendación: (1) por defecto con opción (2), decidir si se quiere (3). Siempre: metadatos mínimos (sin autor/producto/dispositivo), sin EXIF de ubicación por defecto [PROPUESTA; valor probatorio del EXIF: D-07].

### 6.4 RF-24: verificador de enlaces
Controles (T-24/T-25): endpoint `POST /api/links/check` con cuerpo `{"url": "..."}`; validación estricta; eliminar `user:pass@` y fragmento antes de enviar; el servidor no hace ninguna conexión a la URL; llave de Google solo en variable de entorno del servidor (RNF-1; búsqueda automática de patrones `AIza…` en el bundle en CI); límites de tasa por IP y globales; tope diario; *circuit breaker* ante 429/5xx de Google → devolver `error` (RF-24 ya prevé "error"); respuesta `{"result":"safe_known|threat|error"}` sin eco de la URL; `Cache-Control: no-store`; CORS solo al origen de la PWA; logs sin cuerpo ni URL; IP truncada/hasheada con retención ≤ 7 días [PROPUESTA]; mensaje obligatorio "no encontrar amenazas no garantiza seguridad" [CONFIRMADO RF-24]; confirmación previa "Esta dirección se enviará a Google" (RF-19 [CONFIRMADO]). Términos: la API de consulta de Safe Browsing es de uso no comercial [CONFIRMADO en RF-24]; existe una variante que envía solo prefijos de hash (más privada, más compleja) [NO VERIFICADO el estado actual de versiones/cuotas]; decisión de diseño al backend (fase posterior).

### 6.5 RF-14: `wa.me`/`sms:`
Abren apps externas fuera del control de la PWA: el texto queda en el historial del chat, y `wa.me` es un enlace HTTPS a servidores de Meta (el número y el texto viajan en la URL antes de que se abra la app) [NO VERIFICADO el detalle por plataforma]. Controles: texto por defecto **neutro** (p. ej. sin la palabra acoso; editable, RF-14 [CONFIRMADO]); teléfono normalizado a solo dígitos E.164 (mitiga inyección en el esquema/URL); `encodeURIComponent` del texto; `rel="noopener noreferrer"` y `Referrer-Policy: no-referrer`; la PWA no registra el envío; la guía debe sugerir borrar el chat/usar mensajes temporales. Para `sms:` los parámetros de cuerpo difieren por plataforma [NO VERIFICADO] → prueba en dispositivos.

### 6.6 RF-15/RF-17: nombre, título, caché y notificaciones
Superficies que deben ser neutras: `manifest.name/short_name/description/shortcuts/categories`, iconos, `<title>`, rutas del historial (`/#/a1` en lugar de `/acoso`), etiquetas `apple-mobile-web-app-title`, texto y `tag` de notificaciones, insignias, nombres de caché y de archivos visibles. **"Contigo" como marca en variantes discretas:** [SUPOSICIÓN] se evita en el nombre instalado; confirmar con diseño. Datos compartidos entre variantes: mismo origen ⇒ misma IndexedDB. **Push (RF-17):** requiere suscripción y servidor; el documento **no define qué eventos** generan notificaciones → [PENDIENTE]. Hasta definirlo no se implementa push; si se implementa, el servidor solo envía códigos opacos y el cliente genera el texto desde un diccionario neutro.

### 6.7 Academia, monedas y preferencias sin PIN (RF-20..27, RF-33)
[SUPOSICIÓN confirmada con matices] **Aceptable no cifrarlas**: no contienen casos ni identidades; las monedas solo desbloquean presentación (RF-26) y no hay dinero real (RF-28 fuera de alcance). Riesgos: (a) revelan temas estudiados (T-08), mitigado con claves genéricas; (b) **RNF-4 no se puede garantizar en el cliente**: cualquiera con DevTools edita monedas. Con cuenta, el servidor valida reglas (tope, primera vez) al sincronizar (RF-31); sin cuenta es mejor esfuerzo y debe declararse. Si algún día entra RF-28 (dinero real) los derechos deben verificarse **solo en servidor** (RNF-2/RNF-3). El tamaño de impacto de falsificar monedas locales es bajo.

## 7. Cumplimiento legal (RNF-1)
La Ley Federal de Protección de Datos Personales en Posesión de los Particulares es [CONFIRMADO] criterio de aceptación de RNF-1. Este documento **no es asesoría legal**; aviso de privacidad, derechos ARCO, inventario de datos del servidor (correo, hash, progreso, suscripciones push, IP en logs) y transferencias (Google Safe Browsing, Meta vía `wa.me`) requieren revisión legal [PENDIENTE].

## 8. Qué NO se protege (declarado)
1. **Malware/stalkerware con privilegios** (root, servicios de accesibilidad, keyloggers, captura de pantalla, MDM): ve todo.
2. **Coerción** física o psicológica para desbloquear.
3. **Historial del navegador** si se usa sin instalar, y huellas del SO (lista de apps instaladas, uso de batería/datos, "Tiempo en pantalla", registro de notificaciones).
4. **Selector de apps (app switcher), capturas de pantalla** y grabación de pantalla: la PWA solo puede atenuar con una cobertura neutra al ocultarse (mejor esfuerzo; el momento de captura del SO puede preceder al evento) [NO VERIFICADO por plataforma].
5. **Teclado predictivo** (Gboard/Samsung/iOS) que puede aprender texto escrito.
6. **Archivos fuera de la PWA**: PDF exportados, fotos originales en galería, mensajes ya enviados.
7. **Metadatos de red**: DNS/SNI visibles para quien controle el router.
8. **Secreto del expediente frente a quien copie los datos y use un PIN débil** (§4).
9. **Borrado forense** (restos físicos).
10. Existencia de contactos en el teléfono de la propia usuaria (agenda del SO).
11. Disponibilidad si el navegador desaloja el almacenamiento o el usuario limpia datos (RF-08).

## 9. Requisitos de seguridad derivados (SEC)

Cada uno es verificable. "Cobertura" = RF/RNF que lo originan. Los marcados **[PEND]** dependen de una decisión del usuario.

| ID | Requisito | Criterio de aceptación verificable | Cobertura |
|---|---|---|---|
| SEC-01 | Todo registro de usuario (`incident, evidence, contact, draft`) se guarda solo como sobre v1 AES‑256‑GCM | Tras guardar una cadena canario `CANARY-7f3a`, un volcado binario de IndexedDB (todos los almacenes) contiene 0 coincidencias de la cadena (UTF‑8 y UTF‑16); `records` solo tiene el índice `kind` | RF-05, 06, 08, 13; RNF-1 |
| SEC-02 | IV de 96 bits aleatorio por cifrado; rotación de DEK a 2^22 cifrados | Prueba con 10^5 cifrados sin IV repetidos; revisión de código/lint prohíbe `Math.random` y contadores para IV; la rotación se dispara en una prueba con umbral reducido | RF-08 |
| SEC-03 | Sin PIN ni hash de PIN almacenado; el verificador es el tag de la envoltura | Inspección de `crypto_meta`: no contiene el PIN ni su longitud ni un hash; PIN incorrecto ⇒ `OperationError`; vectores del contrato pasan | RF-16 |
| SEC-04 | KDF PBKDF2‑HMAC‑SHA256 con sal de 32 B, `iter ≥ 600 000`, calibrado y guardado | Prueba unitaria rechaza `iter < 600000` en el alta; el desbloqueo usa el `iter` guardado; medición en ≥ 3 móviles objetivo documentada (tiempo de desbloqueo) | RF-08, RF-16 |
| SEC-05 | Bloqueo escalonado persistente con escritura previa | Cerrar la pestaña durante la derivación no restituye el intento; tras 5 fallos, espera 30 s; reiniciar la app conserva el contador; reloj retrocedido no libera | RF-16 |
| SEC-06 | Bloqueo suelta llaves y datos descifrados | Tras bloquear, una prueba no encuentra DEK/CryptoKey en el estado de la app y las `Blob URL` están revocadas; las vistas muestran cobertura | RF-16; RNF-1 |
| SEC-07 | Sin autoborrado por intentos fallidos por defecto | 100 intentos fallidos no eliminan ningún registro | RF-16, RF-18 |
| SEC-08 | Ayuda pública independiente del backend y de `crypto_meta` | Con red desactivada y sin `crypto_meta`, RF-01/02/03/04 funcionan; el botón de ayuda se alcanza en ≤ 3 toques desde la pantalla principal (con `lock_scope='data'`); **[PEND D-01]** | RF-01..04, RNF-6, RNF-7 |
| SEC-09 | Contactos solo bajo PIN | Con la app bloqueada no existe ruta de UI ni API local que devuelva nombre/teléfono de contactos | RF-13, RF-14 |
| SEC-10 | Borrado criptográfico y completo (RF-18) | Tras RF-18: `indexedDB.databases()` sin la base; sin registros; `crypto_meta` ausente; el aviso de privacidad no promete borrado forense; la prueba confirma el orden (primero `crypto_meta`) | RF-18 |
| SEC-11 | Cambio de PIN re‑envuelve sin recifrar | Tras cambiar PIN, el PIN viejo falla, el nuevo funciona y los bytes de `records` son idénticos; interrupción a mitad conserva un estado válido (transacción única) | RF-16 |
| SEC-12 | Rotación de DEK tolerante a fallos | Matar la app a mitad de rotación y reabrir: todos los registros siguen descifrables y la rotación se reanuda | RF-08 |
| SEC-13 | CSP y Trusted Types de §10 | Escáner de cabeceras confirma la política; la app funciona sin `unsafe-inline`/`unsafe-eval`; 0 violaciones CSP en el recorrido E2E | RNF-1 |
| SEC-14 | Cadena de suministro | Sin `<script src>` externos; `package-lock` con integridad; `npm ci --ignore-scripts`; SBOM y `npm audit` en CI sin críticos; sin librerías cripto de terceros en v1 | RNF-1 |
| SEC-15 | Service worker seguro | `sw.js` y `index.html` con `no-cache`; las rutas `/api/*` no se cachean; precaché versionado por hash; el SW no intercepta con datos de usuario | RF-36, RNF-7 |
| SEC-16 | Nombres y rutas neutros | Prueba automática: `manifest.json` (nombre, short_name, descripción, shortcuts), `<title>`, rutas y strings de notificación no contienen la lista negra (`acoso`, `ciberacoso`, `violencia`, `denuncia`, `agresor`, …; lista final con UX) | RF-15, RF-17 |
| SEC-17 | Notificaciones neutras y push mínimo | Todos los textos salen de un diccionario neutro cliente; la carga útil push solo contiene un código opaco; **[PEND]** eventos y necesidad de push | RF-17, RF-19 |
| SEC-18 | Endpoint de verificación de enlaces endurecido | Pruebas: esquema no http(s) ⇒ 400; > 2048 caracteres ⇒ 413/400; 21.ª petición/min/IP ⇒ 429; nunca hay conexión saliente a la URL (verificado por prueba con servidor trampa); respuesta solo contiene `result` | RF-24 |
| SEC-19 | Sin URLs en registros | Con una URL canario, ningún log de acceso/aplicación/error la contiene; la IP se trunca/hashea; retención ≤ 7 días | RF-24, RF-19 |
| SEC-20 | Enlaces de mensajería seguros | Número validado `^\+?[0-9]{8,15}$` y normalizado; texto con `encodeURIComponent`; texto por defecto pasa la lista negra de SEC-16; `rel="noopener noreferrer"` | RF-14 |
| SEC-21 | Exportación PDF con mitigaciones | Advertencia previa y posterior visibles; metadatos del PDF sin autor/producto/dispositivo; EXIF de ubicación eliminado por defecto **[PEND D-07]**; contraseña opcional **[PEND D-03]** | RF-09, RF-10 |
| SEC-22 | Cuentas seguras | Contraseñas con Argon2id (o scrypt si no hay dependencia) con parámetros documentados; mensajes y tiempos uniformes en registro/login/recuperación; límite de intentos; sesiones con cookie `__Host-` `HttpOnly; Secure; SameSite=Strict` o token en memoria | RF-29, 30; RNF-5 |
| SEC-23 | Administración endurecida | MFA obligatorio; aprobación de dos personas para directorio/formatos; contenido firmado y verificado en cliente; render por estructura sin HTML crudo; auditoría append‑only; panel en origen separado | RF-37, RF-02, RF-11 |
| SEC-24 | Secretos solo en servidor | Búsqueda en CI de patrones de llaves en el bundle/mapas de fuente = 0; secretos en gestor/entorno, no en repositorio | RNF-1 |
| SEC-25 | TLS/HSTS | TLS ≥ 1.2, HSTS preload, sin contenido mixto; nota SSL Labs ≥ A (ESTIMACIÓN de objetivo) | RNF-1, RF-30 |
| SEC-26 | Higiene de entradas | Campos de PIN/descripción con `autocomplete=off`, `autocorrect=off`, `spellcheck=false`; `inputmode=numeric`, `type=password` para PIN; sin prompt de gestor de contraseñas | RF-16, RF-05 |
| SEC-27 | Cobertura al ocultarse | Al pasar a `hidden` se oculta el contenido sensible; al volver se bloquea antes de pintar si venció el tiempo (mejor esfuerzo) | RF-16 |
| SEC-28 | Monedas: declaración honesta y validación de servidor con cuenta | Con cuenta, el servidor rechaza acreditaciones que violen RF-25 (tope diario, repetición); sin cuenta, la UI/aviso no promete integridad; claves de Academia genéricas | RNF-4, RF-25..27, RF-31 |
| SEC-29 | Política de registros del backend | Sin cuerpos ni PII; retención ≤ 7 días para IP, copias de BD con cifrado y retención definida; borrado de cuenta elimina datos y respaldos en ≤ N días (N [PEND]) | RF-32, RNF-1 |
| SEC-30 | Persistencia y aviso de pérdida | Solicitud de `navigator.storage.persist()`; aviso de RF-08 mostrado antes del primer registro; **[PEND D-02]** política de recuperación en RF-19 | RF-08, RF-19 |
| SEC-31 | Evidencias seguras de procesar | Límite de tamaño (valor **[PEND]**, tope duro 16 MiB); validación de tipo por firma (magic bytes), no por extensión; decodificación fuera del hilo cuando sea posible | RF-06 |
| SEC-32 | Aviso de privacidad veraz | RF-19 enumera: envío a Google (RF-24), datos de cuenta (RF-29), suscripciones push si existen, `wa.me`/Meta, PDF fuera de cifrado, política de recuperación y límites de borrado | RF-19 |

## 10. CSP y cabeceras recomendadas [PROPUESTA]

### 10.1 PWA (HTML, JS, SW, manifest)
```
Content-Security-Policy:
  default-src 'none';
  script-src 'self';
  style-src 'self';
  img-src 'self' blob: data:;
  font-src 'self';
  connect-src 'self' https://api.<dominio>;
  manifest-src 'self';
  worker-src 'self';
  media-src 'self' blob:;
  frame-src 'none';
  object-src 'none';
  base-uri 'none';
  form-action 'none';
  frame-ancestors 'none';
  upgrade-insecure-requests;
  require-trusted-types-for 'script';
  trusted-types contigo
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=(), bluetooth=(), serial=(), interest-cohort=()
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
X-Frame-Options: DENY
```
Notas: sin `unsafe-inline`/`unsafe-eval`; **sin `'wasm-unsafe-eval'`** mientras no haya WASM (v1 usa WebCrypto nativo; si se adopta Argon2id habría que añadirlo y justificarlo). `style-src 'self'` exige que el build no emita estilos en línea ni atributos `style` (si el framework lo necesita, se evalúa un `nonce`/hash). `img-src data:` solo para iconos pequeños; `blob:` para vistas previas de evidencias. `connect-src` incluye solo el origen de la API. Trusted Types: la directiva se ignora donde no hay soporte (Safari [NO VERIFICADO]); es defensa en profundidad. Cachés: `index.html`, `sw.js`, `manifest.webmanifest` → `Cache-Control: no-cache`; activos con hash → `public, max-age=31536000, immutable`.

### 10.2 Backend (API JSON)
```
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
Content-Security-Policy: default-src 'none'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Cache-Control: no-store
Access-Control-Allow-Origin: https://<origen-PWA>      (exacto, nunca *)
Vary: Origin
Access-Control-Allow-Methods: GET, POST
Access-Control-Allow-Headers: Content-Type
```
Además: exigir `Content-Type: application/json` y límites de cuerpo (4 KB en `/api/links/check`); quitar `X-Powered-By`; cookies de sesión (si se usan) `__Host-` + `HttpOnly; Secure; SameSite=Strict; Path=/`; límites de tasa por ruta; mismo "sitio" (registrable domain) entre PWA y API para que `SameSite=Strict` funcione; panel de administración en `admin.<dominio>` con CSP propia, sin CDN, MFA y, si es posible, restricción de red.

## 11. Pendientes (para el usuario) — ver ADR-002 §Decisiones
D-01 alcance de la ayuda pública y del sello · D-02 recuperación del PIN · D-03 PDF: contraseña / respaldo cifrado con importación · D-04 interpretación de "toques" con PIN · D-05 frase de paso opcional · D-06 qué incluye RF-18 y si cifrar Academia · D-07 recompresión/EXIF de evidencias · D-08 autoborrado / PIN señuelo · eventos de push (RF-17) · límite de tamaño por archivo (RF-06) · revisión legal (RNF-1).

## 12. Qué se verificó y qué no
**Verificado con script en esta sesión:** vectores y flujo criptográfico del contrato (PBKDF2, HKDF, envoltura de DEK en dos capas, registro AES‑GCM con AAD, ECDH+HKDF+AES‑GCM del borrador sellado) generados con Python `cryptography` 50.0.1 y comprobados con Web Crypto de Node 22 (11 comprobaciones OK), más los cálculos de §4 (`cost.py`).
**No verificado:** rendimiento de PBKDF2 en móviles reales; comportamiento de WebCrypto/IndexedDB/CryptoKey estructurado en Safari y Chrome móviles; contenido de respaldos del SO; sincronización del navegador; velocidades de GPU y precios de nube (supuestos); soporte de Trusted Types/HKDF/ECDH por versión; términos vigentes de Safe Browsing; comportamiento de `wa.me`/`sms:` por plataforma; cifrado de PDF en la librería elegida; valor OWASP vigente de 600 000 iteraciones.
