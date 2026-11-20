# Contigo: estado de la Fase 7

**Corte:** 2026-11-19. **La Fase 7 NO está cerrada:** faltan las pruebas con personas y en teléfonos reales, y la publicación en un hospedaje (ver §4). Solo registra pruebas realmente ejecutadas.

**Decisiones:** [architecture/fase-7-decisiones.md](architecture/fase-7-decisiones.md). **Seguridad:** [security/revision-fase-7.md](security/revision-fase-7.md).

**Forma de trabajo:** sin agentes; Git local (sin commits hasta que el responsable lo pida).

## 1. Qué se implementó

| Pieza | Requisitos | Dónde |
|---|---|---|
| Tamaño del texto (normal, 125 %, 150 %) y tema (como el teléfono, claro, oscuro), guardados en el dispositivo y aplicados antes de pintar | RF-33 | `apps/web/src/preferences/`, `styles/tokens.css`, `features/settings/Settings.tsx` |
| Preguntas frecuentes sin conexión (`/#/h1`) | RF-34 | `content/faq.ts`, `features/help/Faq.tsx` |
| Panel de administración en `/admin` (fuera de la app de las usuarias): alta por script, correo + contraseña + TOTP, roles, bitácora, límite de intentos en la base | RF-37, D-15 | `apps/api/src/admin/`, `apps/api/admin-ui/`, migración `0003` |
| Edición del directorio, de los temas (lecciones, secciones, preguntas y opciones) y de nombre y descripción de los formatos | RF-37 | `admin/content.ts` |
| Publicación firmada (ECDSA P-256) de versiones inmutables con el mismo esquema que el contenido del build | RF-37, ADR-003 | `admin/publish.ts`, `admin/signing.ts`, `/v1/content/latest`, `/v1/content/package/{n}` |
| La app descarga, verifica firma y huella, guarda y **activa al siguiente arranque**; directorio, Academia y nombres de formatos leen el contenido vigente | RF-37, AC-7.2, RNF-7 | `apps/web/src/services/content.ts` |
| Scripts: generar llaves, sembrar el contenido base, alta de administradores | RF-37 | `content:keys`, `content:seed`, `admin:create` |

## 2. Criterios de aceptación

| Criterio | Estado | Evidencia |
|---|---|---|
| AC-7.1: solo administradores autorizados (403 a los demás); cada cambio con registro | ✅ en local | Pruebas con PostgreSQL real: sin sesión 401; editora no publica ni lee la bitácora (403); escritura sin CSRF 403; el mismo código TOTP no sirve dos veces; 5 fallos bloquean el correo **en la base**; la bitácora registra edición y publicación. En el navegador: inicio de sesión con TOTP, edición, publicación y bitácora |
| AC-7.2: un cambio publicado llega al cliente sin cambiar el cliente | ✅ en local | Prueba de la API: el paquete publicado lo verifica el **código real de la app** (`verifyContentPackage`, `collectManifestIssues`) y uno alterado se rechaza. Pruebas de la app: se guarda y se activa al siguiente arranque; alterado, otra llave, sin llaves o sin servidor → se conserva lo que había. **En el navegador:** se editó una línea en el panel, se publicó y la app la mostró al recargar; con la API apagada la siguió mostrando |
| AC-7.3: texto y modo oscuro persisten | ✅ | e2e `phase7.e2e.ts`. **No medido:** zoom al 200 % |
| AC-7.4: 0 infracciones críticas o graves de axe | ◐ | axe sin críticas ni graves en Ajustes, Preguntas frecuentes y Mi cuenta. **Falta** la revisión con lector de pantalla |
| AC-7.5: FAQ sin conexión | ✅ | e2e con la red cortada |
| AC-7.6: invitar a instalar y guía de iPhone | ◐ | En Ajustes (botón cuando el navegador lo permite y pasos para iPhone). **Falta** invitar fuera de Ajustes y el acta en iPhone real |
| AC-7.7: matriz de compatibilidad | ◐ | Configuración lista (`PW_BROWSERS`); solo se corrió Edge |
| AC-7.8: prueba de usabilidad (≥10 personas) | ⬜ | Requiere personas |
| AC-7.9: regresión de las Fases 1 a 6 | ✅ en Edge | Ver §3 |

## 3. Pruebas ejecutadas (2026-11-19)

| Prueba | Resultado |
|---|---|
| Tipos (app y API) | Sin errores |
| Unitarias de la app | 667 de 667 (5 nuevas del ciclo de contenido publicado) |
| API (con PostgreSQL real) | 163 de 163 (22 nuevas del panel: TOTP contra los vectores de RFC 6238, llaves, acceso, roles, CSRF, bloqueo, siembra, edición, publicación e interoperabilidad con el código de la app) |
| e2e completo en Edge (claro y oscuro) | 110 de 110 |
| Escaneo de llaves | Sin llaves ni secretos en el build ni en el repositorio |
| Navegador (panel y app, base de pruebas, llaves de un solo uso) | Inicio con TOTP, edición, publicación, bitácora; la app instaló la versión publicada y la mantuvo con la API apagada |
| Build | JS inicial 134,5 KB comprimido (límite 150) |

**Errores encontrados y corregidos:**
- Las pestañas del panel no ocultaban las secciones (el CSS le ganaba al atributo `hidden`). Corregido y comprobado en el navegador.
- La publicación numeraba posiciones desde 0 y las rutas de la Academia usan la posición desde 1: un tema habría abierto en otra ruta. Corregido y cubierto por una prueba.
- Varias pruebas estaban mal escritas (rutas de importación, un código TOTP reutilizado a propósito por el diseño). Corregido en las pruebas.

## 4. Pendiente

- **Hospedaje (D1):** en el sitio de pruebas de Cloudflare no hay API de contenido ni panel: la app se queda con el contenido del build (por diseño, sin llaves no pregunta). Hay que desplegar la API con Postgres administrado y poner las llaves en los secretos.
- **Llaves reales:** generarlas con `content:keys`, guardar `ADMIN_KEY` y `CONTENT_SIGNING_KEY` como secretos y `VITE_CONTENT_PUBLIC_KEYS` en el build. No se generaron llaves reales ni se escribieron en `.env`.
- **Límite de la edición:** cambiar textos y preguntas llega sin cambiar la app; agregar temas o lecciones nuevas no se muestra hasta que la app tenga esas rutas.
- **Guías (RF-03/RF-11):** no se editan en el panel (no están en RF-37); viajan como se sembraron.
- Invitación a instalar fuera de Ajustes, zoom al 200 %, lector de pantalla, matriz con Chrome/Firefox/WebKit, prueba de usabilidad y pruebas en teléfonos reales.
