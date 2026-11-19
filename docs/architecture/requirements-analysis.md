# Análisis de requerimientos — Contigo (Fase 0)

> Fuente: `docs/requerimientos.md` (38 RF + 9 RNF, transcritos del PDF). Autor: tech-lead (coordinación).
> Contexto del proyecto: tus instrucciones de la sesión. No se encontró `CLAUDE.md` en la carpeta; lo que dependa de él no se asumió.

## Clasificación usada

| Etiqueta | Significado |
|---|---|
| **[CONFIRMADO]** | Está escrito en el PDF o lo comprobé en una fuente (se cita). |
| **[SUPOSICIÓN]** | Lectura mía del texto; si es falsa cambia el diseño. Necesita tu visto bueno. |
| **[PROPUESTA]** | Algo que el documento no define y que sugiero para poder avanzar. |
| **[PENDIENTE]** | Decisión tuya (o de un tercero) sin la cual no se debe cerrar ese punto. |
| **[NO VERIFICADO]** | Hecho externo que no pude comprobar. No debe tratarse como cierto. |

Los 47 requisitos están **[CONFIRMADO]** tal como están redactados. Lo de abajo son los puntos donde chocan entre sí, no se pueden cumplir literalmente en una PWA o les falta un dato.

## 1. Los cuatro conflictos que identificaste

### C-01 · RF-16 contra RF-01 y RNF-6 — **[CONFIRMADO]**
- RF-16 protege con PIN "el acceso al expediente y a las funciones de ayuda". RF-01 y RNF-6 exigen llegar a la ayuda en ≤3 toques, y RF-01 dice "disponible sin iniciar sesión".
- Matiz: "sin iniciar sesión" habla de la **cuenta** (RF-29/30), no del PIN. El choque viene de que "funciones de ayuda" no está definido. **[SUPOSICIÓN]**: son RF-01, 02, 03, 04 y 11.
- Lo agravan tres cosas más:
  - RF-13/RF-14: los contactos de confianza están cifrados (RF-13) y se usan en una emergencia (RF-14), así que dependen de que el PIN esté desbloqueado.
  - RF-01 pide "registro iniciado con fecha y hora" y RF-08 exige que se guarde cifrado. Con la app bloqueada no hay llave para cifrar (C-05).
  - RNF-7: una falla de red nunca debe impedir pedir ayuda. Un PIN olvidado es una falla del mismo tipo para la usuaria.
- **[PROPUESTA]** (recomendación de partida; la confirma security-engineer en `ADR-002`):
  - **A.** La ayuda (RF-01 a 04, 11, 34) es siempre accesible sin PIN. El PIN protege el expediente (RF-05 a 09), los contactos (RF-13) y el generador de denuncia con datos del caso (RF-10).
  - **B.** (alternativa) PIN antes de todo. Cumple RF-16 al pie de la letra, pero rompe RF-01/RNF-6 para quien olvidó el PIN.
- **[PENDIENTE D-01]**: bloquea el inicio de la Fase 1.

### C-02 · RF-08 y RF-16: PIN débil y datos irrecuperables — **[CONFIRMADO]**
- Un PIN de 4 a 6 dígitos tiene entre 10^4 y 10^6 combinaciones. Quien copie la base de IndexedDB o el perfil del navegador puede probarlas **sin conexión**, y el bloqueo temporal de RF-16 solo frena a quien usa la propia app.
- RF-08 prohíbe servidores y cuenta, así que **no hay recuperación posible** si se olvida el PIN: los datos se pierden. Eso también choca con la razón de ser del expediente (evidencia para denunciar).
- El rango 4–6 dígitos no se puede cambiar sin tu decisión. Lo que sí puede hacerse: usar un KDF lento (costoso por intento), una frase de paso opcional más fuerte, y avisar con claridad (RF-19). Ningún KDF vuelve fuerte un PIN de 4 dígitos frente a un atacante con la copia de los datos. **[PROPUESTA]** ser explícitos con esto en el aviso de privacidad.
- Diseño detallado: `docs/security/threat-model.md`, `docs/architecture/contracts/encrypted-record-format.md`, `ADR-002`.
- **[PENDIENTE D-03]**: recuperación (ninguna vs. clave de recuperación impresa) y frase de paso opcional.

### C-03 · RF-15: varios manifiestos e instalaciones — **[CONFIRMADO]**
- Un manifiesto web describe una sola identidad (nombre, ícono, `id`, `start_url`). Para ofrecer "calculadora" o "notas" hay que servir **manifiestos distintos con `id` distintos**, y cada versión se instala por separado.
- Comprobado en https://firt.dev/notes/pwa-ios/ ([CONFIRMADO]): en iOS `name` desde 11.3, `icons` del manifiesto desde 15.4 (un `apple-touch-icon` presente tiene prioridad) e `id` desde 16.4. **iOS no tiene `beforeinstallprompt`**, por lo que la instalación es manual.
- Las variantes comparten origen, y por tanto IndexedDB y service worker. Eso es bueno (un solo expediente) pero hay que decidir qué hacer si se instalan dos.
- El nombre y el ícono no bastan para el sigilo: la app abierta, el título de la pestaña, el splash, la pantalla del PIN, las notificaciones (RF-17), la caché del service worker y el dominio pueden delatar "Contigo". El documento solo pide nombre e ícono. **[PENDIENTE D-05]**: ¿debe cambiar también la interfaz inicial?
- Cambiar nombre o ícono después de instalar exige reinstalar. Por eso `id` y `start_url` de cada variante deben fijarse **antes de publicar** (ADR-004).
- No verificado en dispositivos reales: **[NO VERIFICADO]** hasta la Fase 2.

### C-04 · RF-14: una PWA no puede enviar mensajes — **[CONFIRMADO]**
- RF-14 ya lo reconoce: la app abre WhatsApp o SMS con el texto escrito y la usuaria pulsa enviar. Se hace con enlaces `https://wa.me/<número>?text=…` y `sms:<número>?body=…`.
- Pendientes técnicos **[NO VERIFICADO]** (probar en Android e iPhone): formato del parámetro `body` de `sms:` en iOS contra Android, y código de país (+52) en el número, que RF-13 no pide.
- El mensaje queda en el historial de la app de mensajería y puede delatar a la usuaria. El texto por defecto no está definido. **[PENDIENTE D-06]**.
- Depende de RF-13 (contactos cifrados), así que le afecta C-01.

## 2. Conflictos y ambigüedades adicionales

| ID | Requisitos | Hallazgo | Clase | Salida propuesta |
|---|---|---|---|---|
| C-05 | RF-01, RF-05, RF-08 | RF-01 "inicia el registro con fecha y hora" con un toque. Si ocurre con la app bloqueada o sin PIN configurado no hay llave. Además, un toque accidental crearía un registro. | **[PENDIENTE]** | Borrador con hora capturada, persistido como sobre `draft`; con la app bloqueada, "borrador sellado" (cifrado asimétrico, opción C de security). Ver D-01. |
| C-06 | RF-04, RF-16, RF-19 | "Pantalla neutra" sin definir: ¿sitio externo o pantalla interna? Debe reemplazar el historial para que "atrás" no regrese a la app. No cubre el selector de apps ni el historial del navegador. ¿Bloquea la app al salir? | **[PENDIENTE D-04]** | UX propone 3 opciones; recomendación: pantalla interna neutra + bloqueo + reemplazo del historial. **[PROPUESTA]** |
| C-07 | RNF-4, RF-22, RF-25, RF-27, RF-31 | RNF-4 exige "garantizar" que las monedas se otorguen y gasten solo según las reglas, pero RF-22/27 las guardan **en el dispositivo**: son manipulables por quien controla el dispositivo. | **[CONFIRMADO]** (conflicto de fuerza) | Libro de monedas de solo-anexar con ids y cadena de hashes (detecta, no impide); validación en servidor solo con cuenta (RF-31). Las monedas no tienen valor monetario (RF-25, RF-28 fuera), por lo que el riesgo es bajo. **[PROPUESTA]** |
| C-08 | RF-24, RF-19, RF-26, RF-28 | RF-24 dice "uso no comercial". Google lo confirma: "The Safe Browsing API is for non-commercial use only" y "not for sale or revenue generating purposes"; para uso comercial remite a Web Risk ([fuente](https://developers.google.com/safe-browsing/v4/usage-limits), **[CONFIRMADO]**). RF-28 (pagos), hoy fuera de alcance, lo violaría. El backend también ve la URL. | **[CONFIRMADO]** | Mantener RF-28 fuera; si vuelve, migrar a Web Risk. Backend no registra URLs. RF-19 debe decir que el enlace va a Google **y** pasa por nuestro servidor. |
| C-09 | RF-02, RF-11, RF-37 | RF-02 pide datos "actualizables" y RF-11 "información actualizada", pero el panel de administración (RF-37) está en la Fase 7. | **[CONFIRMADO]** | Contenido como paquetes JSON versionados en el repositorio (Fases 1–6), con el mismo esquema que luego sirve el panel. Hasta la Fase 7 actualizar contenido requiere un despliegue. **[PROPUESTA]** (ADR-003) |
| C-10 | RF-17 | Los eventos que generan avisos no están definidos. Las notificaciones push requieren servidor y una suscripción, lo que choca con el principio de "sin cuenta, sin servidor" para la ayuda. En iPhone solo funciona instalada (comprobado en firt.dev: Web Push desde iOS 16.4, solo instalada). | **[PENDIENTE D-08]** | No construir RF-17 hasta definir los eventos; no hay endpoints de push en el OpenAPI. |
| C-11 | RF-09, RF-08, RNF-1 | El PDF sale del cifrado, con incidentes y evidencias en claro. Se dice que "sirve como respaldo", pero no hay requisito de importarlo. | **[PENDIENTE D-10]** | No asumir importación. Ofrecer (a decisión tuya) PDF con contraseña y aviso al exportar. |
| C-12 | RF-13 | "entre dos y tres personas" frente a "máximo tres contactos". ¿Mínimo obligatorio de dos? | **[PENDIENTE]** (Fase 3) | **[PROPUESTA]** permitir 0 a 3 y recomendar 2–3; exigir 2 bloquearía una función de ayuda. |
| C-13 | RF-18, RF-22, RF-26, RF-27, RF-32 | "Eliminar todos los registros guardados en el dispositivo": ¿incluye progreso, monedas, formatos desbloqueados y preferencias? Borrar monedas pierde formatos comprados. RF-32 dice que borrar la cuenta no borra lo local, y RF-18 no toca el servidor. | **[PENDIENTE D-09]** | **[PROPUESTA]** (database-engineer y security-engineer): dos acciones, "Borrar mi expediente" (solo almacenes cifrados) y "Borrar todo" (incluye progreso, monedas, formatos), con aviso de lo que se pierde; no toca la cuenta. Sobre el service worker: modo A (se conserva el precaché del *shell*, para no romper RNF-7) o modo B (se desregistra; la app deja de funcionar sin conexión hasta la próxima visita en línea). Recomendado: A. |
| C-14 | RF-06 | "Formatos permitidos" y "límite de tamaño" sin valores. Las fotos de iPhone pueden ser HEIC. | **[PENDIENTE D-07]** | **[PROPUESTA]**: JPEG, PNG, WebP; tope por archivo y por incidente a definir con pruebas de cuota. |
| C-15 | RF-08, RF-35 | Safari borra el almacenamiento (IndexedDB, etc.) tras 7 días sin interacción, **salvo** apps agregadas a la pantalla de inicio ([fuente de 2020](https://www.theregister.com/2020/03/26/apple_relax_were_not_totally/); **[CONFIRMADO]** como política de entonces, **[NO VERIFICADO]** para el iOS actual). Instalar en iPhone es entonces una medida de **protección de datos**, no solo de comodidad, y RF-35 está en la Fase 7. | **[PROPUESTA]** | Adelantar una invitación mínima a instalar a la Fase 2; pedir almacenamiento persistente; avisar (RF-08). Re-verificar en Fase 1 con iOS actual. |
| C-16 | RF-16 | Sin definir: si el PIN es obligatorio u opcional al primer uso, cuántos intentos y cuánto dura el bloqueo, autobloqueo, cambio de PIN. | **[PENDIENTE D-02]** | Valores iniciales propuestos en `encrypted-record-format.md`. |
| C-17 | RF-29, RF-30, RNF-5 | No se define recuperar contraseña ni verificar correo, ni cómo se envían correos. "Mensaje de confirmación" es ambiguo. Tampoco hay edad mínima para crear cuenta. | **[PENDIENTE D-14]** | Marcados `x-status: proposed` en el OpenAPI. |
| C-18 | RF-37, RNF-5 | "Equipo autorizado" sin definir: roles, autenticación de administradores, flujo borrador/publicado, bitácora. | **[PENDIENTE D-15]** | Esquema mínimo propuesto (administradores, roles, auditoría). |
| C-19 | RF-36 | ¿Qué son "lecciones básicas"? ¿Toda la Academia offline? Afecta el tamaño de la caché. | **[PENDIENTE D-16]** | **[PROPUESTA]**: definirlo en la Fase 1 con un presupuesto de caché. |
| C-20 | RF-22, RF-31 | Sin política de fusión entre dispositivos. | **[PROPUESTA]** | Unión de lecciones leídas, mejor puntaje, libro de monedas por id. |
| C-21 | RNF-6/7/8/9, RF-21, RF-30 | Valores no definidos: "conexión móvil común", "retrasos perceptibles", "periodo de evaluación", "más usados", nº de personas de prueba (el 80 % está marcado "valor propuesto" en el propio PDF), puntaje mínimo, límite de intentos. | **[PENDIENTE D-19]** | Los valores del plan de fases son **[PROPUESTA]** y están marcados. |
| C-22 | RF-02 | "Datos verificados y actualizables": los números del PDF (Consejo Ciudadano 55 5533 5533, Policía Cibernética 088) **no los verifiqué**. "Escribir" no dice por qué canal. | **[NO VERIFICADO]** | Verificar con fuente oficial y fecha antes de publicar; guardar fuente y fecha en el contenido. D-18 |
| C-23 | RF-03, 10, 11, 20, 23 | Contenido sensible y con efectos legales ("listo para presentar ante la Policía Cibernética"): no hay autor ni revisor definidos. | **[PENDIENTE D-18]** | Revisión humana/legal antes de publicar; el código no sustituye esa revisión. |
| C-24 | RNF-1, RF-19 | RNF-1 cita la Ley Federal de Protección de Datos Personales en Posesión de los Particulares. Según Garrigues ([fuente](https://www.garrigues.com/es_ES/noticia/mexico-nueva-ley-federal-proteccion-datos-personales-posesion-particulares-introduce)), una **nueva ley** se publicó el 20-mar-2025 y entró en vigor el 21-mar-2025, y la Secretaría Anticorrupción y Buen Gobierno sustituye al INAI. Fuente secundaria. | **[CONFIRMADO]** (según esa fuente); cumplimiento **[NO VERIFICADO]** | Revisión jurídica del aviso de privacidad. Yo no certifico cumplimiento. |
| C-25 | RNF-2, RNF-3, RF-26 | RNF-2 y RNF-3 dependen de RF-28 (fuera de alcance). "Sin cajas sorpresa" también está en RF-26, así que sí aplica ahora. | **[CONFIRMADO]** | RNF-2/3 diferidos con RF-28; la regla de cajas sorpresa se prueba en la Fase 5. |
| C-26 | RF-28, RF-38 | "Planeado para Fase 2" es del producto, no de nuestro plan. | **[CONFIRMADO]** | Se aclaró en `requerimientos.md`. |
| C-27 | RF-03, 05, 11 | Las 4 clases de acoso (RF-03) y las "redes sociales" (RF-05, RF-11) no tienen lista cerrada. | **[PENDIENTE]** | **[PROPUESTA]**: catálogo en el paquete de contenido. |
| C-28 | RF-05, RF-09 | La hora la da el reloj del dispositivo y es modificable; los incidentes se pueden registrar después del hecho. Sin integridad de evidencias. | **[PROPUESTA]** | Guardar hora de captura y hora declarada; hash SHA-256 por evidencia. No se afirma validez legal. |
| C-29 | RF-10 | "Datos de la persona (opcionales)": campos sin definir. ¿Se guardan? | **[PENDIENTE]** | **[PROPUESTA]**: no guardarlos salvo que la usuaria lo pida. |
| C-30 | RF-12 | "Varios formatos" sin cantidad. | **[PENDIENTE D-11]** | **[PROPUESTA]**: mínimo 3, uno neutro sin marca. |
| C-31 | RF-33, RNF-9 | Solo tamaño de texto y modo oscuro; no hay nivel WCAG ni idioma distinto del español. | **[PROPUESTA]** | WCAG 2.2 AA como objetivo; solo español. |
| C-32 | RF-35, RNF-8 | `beforeinstallprompt` no existe en iOS (firt.dev, **[CONFIRMADO]**); en Android depende de Chromium. | **[CONFIRMADO]** | Invitación en Android, guía manual en iPhone; documentar límites (RNF-8). |
| C-33 | RF-04, RF-19 | "Visible en todas las pantallas" y "accesible desde cualquier pantalla", incluida la de bloqueo. La pantalla neutra no debe mostrar el aviso. | **[PROPUESTA]** | Barra global con salida rápida y enlace de privacidad, excepto en la pantalla neutra. |
| C-34 | RF-15, RF-36 | La caché del service worker contiene textos "Contigo" visibles a quien inspeccione el dispositivo. | **[PROPUESTA]** | Revisar en ADR-004 qué cadenas son visibles por variante. |

## 3. Registro de decisiones pendientes

La columna **Bloquea** indica la puerta de fase. Las que bloquean la Fase 1 son las que te pido primero.

| ID | Decisión | Bloquea | Recomendación |
|---|---|---|---|
| D-01 | Alcance del PIN frente a la ayuda (C-01) | **Fase 1** | Opción A (ayuda libre; PIN para expediente y contactos) |
| D-02 | PIN obligatorio u opcional; intentos, bloqueo, autobloqueo (C-16) | **Fase 1** | Valores en `encrypted-record-format.md` |
| D-03 | Recuperación del PIN y frase de paso opcional (C-02) | **Fase 1** | Según `ADR-002` |
| D-04 | Pantalla neutra de salida rápida (C-06) | **Fase 1** | Pantalla interna neutra + bloqueo |
| D-17 | Aprobar stack y hosting (ADR-001) | **Fase 1** | Ver ADR-001 |
| D-05 | Alcance de RF-15: ¿solo nombre/ícono o también la UI? y cuáles versiones | Fase 2 (ADR-004 antes de publicar) | — |
| D-07 | Formatos y tamaño de evidencias (C-14) | Fase 2 | Ver C-14 |
| D-08 | Eventos de RF-17 (C-10) | Fase 2 (solo RF-17) | Diferir RF-17 |
| D-09 | Alcance de RF-18 (C-13) | Fase 2 | Ver C-13 |
| D-10 | PDF protegido y si hay importación (C-11) | Fase 2 | Ver C-11 |
| D-06 | Texto por defecto de RF-14 (C-04) | Fase 3 | — |
| D-11 | Cantidad de formatos gratuitos y datos opcionales de RF-10 | Fase 3 | Ver C-29, C-30 |
| D-12 | Safe Browsing: API elegida y uso no comercial (C-08) | Fase 4 | Mantener no comercial |
| D-13 | Parámetros de monedas (puntaje mínimo, fórmula, tope, repeticiones) y alcance de RNF-4 (C-07, C-21) | Fase 5 | — |
| D-14 | Verificación de correo, recuperación de contraseña, correo transaccional, edad mínima (C-17) | Fase 6 | — |
| D-15 | Modelo de administración (C-18) | Fase 7 | — |
| D-16 | Qué son "lecciones básicas" (C-19) | Fase 1 (alcance de caché) | — |
| D-18 | Autoría y revisión de contenido; verificación de teléfonos (C-22, C-23). **Pendiente**, por asignar: responsable de teléfonos, responsable de guías y frecuencia de revisión (ver `fase-1-decisiones.md`) | La publicación (no el desarrollo de la Fase 1) | — |
| D-19 | Valores de RNF-6/7/8/9 y WCAG (C-21, C-31) | Fase 1 (RNF-6/8) | Valores del plan |

## 4. Hechos externos: qué se comprobó y qué no

| Hecho | Estado | Fuente |
|---|---|---|
| Safe Browsing API es solo para uso no comercial; Web Risk para uso comercial | **[CONFIRMADO]** | developers.google.com/safe-browsing/v4/usage-limits |
| iOS: `name` desde 11.3, `icons` desde 15.4, `id` desde 16.4; sin `beforeinstallprompt`; Web Push solo instalada (16.4) | **[CONFIRMADO]** (fuente secundaria) | firt.dev/notes/pwa-ios |
| Safari borra almacenamiento tras 7 días sin uso, salvo apps en pantalla de inicio | **[CONFIRMADO]** para 2020; **[NO VERIFICADO]** hoy | The Register, 26-mar-2020 |
| Nueva LFPDPPP publicada 20-mar-2025, vigente 21-mar-2025 | **[CONFIRMADO]** (fuente secundaria) | Garrigues |
| Teléfonos de RF-02 | **[NO VERIFICADO]** | — |
| Comportamiento de `wa.me` / `sms:` en iOS y Android | **[NO VERIFICADO]** | — |
| Un manifiesto distinto por variante instalable en Chrome Android y Safari | **[NO VERIFICADO]** | — |

No pude consultar el artículo de WebKit sobre el límite de 7 días (el sitio no estaba permitido en esta sesión).

## 5. Hallazgos de los especialistas integrados por el coordinador

Fuente: documentos entregados en la Fase 0 por subagentes con el rol indicado (no son los agentes reales del proyecto).

| Tema | Hallazgo | Clase |
|---|---|---|
| UX (RF-16) | Variante A: la guía se alcanza en 1 toque; variante B: 6–8 toques, **no cumple** "máximo tres toques" ni contando el PIN como un paso. Adoptar A obliga a **reformular el texto de RF-16** ("expediente y contactos" en vez de "expediente y funciones de ayuda"). | **[PENDIENTE D-01]** |
| Seguridad | KDF: PBKDF2-SHA256 nativo (≥600 000 iteraciones, calibrado); Argon2id en WASM descartado para v1. Estimación propia: un PIN de 4–6 dígitos cae en segundos o minutos con GPU si se copian los datos, sea cual sea el KDF. Sin autoborrado por intentos (la pareja podría destruir evidencia). | **[PROPUESTA]**; estimaciones **[NO VERIFICADO]** en móviles |
| Seguridad | Un respaldo cifrado restaurable (para que el PDF sirva de verdadero respaldo, RF-09) sería un **requisito nuevo**: no se asume. PIN señuelo/autoborrado: no en v1. | **[PENDIENTE D-10]** |
| Base de datos / seguridad | Desajuste detectado y resuelto: evidencias = **un sobre por evidencia** (sin fragmentos, tope del formato 16 MiB); almacén único `secure_records`; `sealed_drafts` solo si se aprueba D-01 opción C. Se actualizó `indexeddb-schema.md`. | Resuelto (coordinador) |
| Base de datos | Nombre de BD neutro `pwa-data` por RF-15. Dos dispositivos sin conexión pueden reclamar la recompensa "primera vez" de la misma lección; se propone degradar el segundo asiento a "repetición" (puede dejar saldo negativo). | **[PROPUESTA]** / **[PENDIENTE D-13]** |
| Base de datos | Borrado de cuenta (RF-32): borrado real en cascada; queda una lápida (uuid y fecha) que se purga a los 35 días. Hay que cubrirlo en el aviso de privacidad. | **[PROPUESTA]** |
| Backend | Existen Safe Browsing v4 (Lookup) y v5 (prefijos de hash); sin aviso de baja en las páginas consultadas (2026-11-06). Recomienda v4 detrás de un adaptador. Precios de Web Risk: gratis hasta 100 000 llamadas/mes (leído solo en su página de precios). | **[CONFIRMADO]** (documentación de Google, según el especialista); vigencia futura **[NO VERIFICADO]** |
| Backend | Falta decidir si PWA y API comparten sitio (afecta `SameSite` y CSRF). Se suma a D-17. | **[PENDIENTE D-17]** |
| Backend | OpenAPI: 34 operaciones en 31 rutas; parsea con PyYAML y los `$ref` resuelven (verificación propia del especialista y comprobación del coordinador de que parsea). **No** se validó contra el metaesquema oficial de OpenAPI 3.1. Endpoints no exigidos por el PDF marcados `x-status: proposed` (recuperación de contraseña, verificación de correo, rollback, bitácora). | Verificación parcial |
| Base de datos | El SQL se cargó en una instancia temporal de PostgreSQL 16.15 sin errores y se ejecutaron ~12 pruebas de comportamiento (informe del especialista; no las repetí). No se probó rendimiento ni concurrencia. | Verificación parcial |
| Seguridad | Vectores de prueba cifrados generados con Python `cryptography` y comprobados con Web Crypto de Node 22 (11 comprobaciones, según el especialista; no las repetí). **No** se probó en Safari ni en Chrome móvil. | Verificación parcial |
| UX | Contrastes de la paleta calculados con un script (fórmula WCAG); renderizado real y lectores de pantalla **[NO VERIFICADO]**. | Verificación parcial |
