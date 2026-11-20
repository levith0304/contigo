# Fase 7: decisiones

> **Fuente:** decisiones del responsable del 2026-11-19 (D-15: alta por script + TOTP; D1: Cloudflare + Postgres administrado) y decisiones técnicas del coordinador, marcadas como tales para que el responsable las revise.
> **Prioridad:** si un ADR o contrato en estado "Propuesto" contradice este documento, **prevalece este documento**.

## RF-33 y RF-34 (corte 1)

- Tamaño del texto y tema en `localStorage` (como el modo de apariencia): son preferencias, no datos del caso. Se aplican antes de pintar.
- Preguntas frecuentes dentro del build: funcionan sin conexión desde la primera carga.

## RF-37: panel de administración (decisiones del coordinador)

| Tema | Decisión | Por qué |
|---|---|---|
| Dónde vive el panel | Página propia servida por la API en `/admin`, **fuera** del paquete de la app | La app de las usuarias no debe contener ni enlazar el panel (modo discreto, superficie de ataque) |
| Alta de administradores | Script `create-admin` fuera de banda: genera contraseña y secreto TOTP, los muestra una sola vez | D-15. Sin autorregistro |
| **TOTP apagado temporalmente** | **2026-11-20, decisión del responsable:** "no quiero usar la app de autenticación de momento". En producción `ADMIN_TOTP_REQUIRED=false`: el panel pide solo correo y contraseña (con el límite de 5 fallos en la base). El código sigue implementado: se vuelve a exigir quitando la variable. Se le advirtió el riesgo (S7-2) | Decisión del responsable, reversible |
| Inicio de sesión | Correo + contraseña (Argon2id) + código TOTP (RFC 6238, 6 dígitos, 30 s, ±1 paso) en un solo paso; un código no se puede reutilizar | D-15, contrato |
| Secreto TOTP | Cifrado con AES-256-GCM; llave derivada de `ADMIN_KEY` (variable de entorno, ≥32 caracteres) | `backend-skeleton.md`: "secreto TOTP cifrado" |
| Sesión del panel | Cookie opaca `__Secure-contigo_adm` (`HttpOnly; Secure; SameSite=Strict; Path=/admin`), solo su hash en `admin_sessions`, 12 h absolutas, sin renovar | `backend-skeleton.md` §sesión de 12 h. Más simple que el JWT con renovación del contrato; se documenta como desviación |
| CSRF del panel | Mismo patrón que la cuenta: cookie + token firmado en `X-CSRF-Token`, y `Origin` igual al de la API | Contrato |
| Límite de intentos | **En la base** (`login_throttle`, alcances `admin_email` e `ip`): 5 fallos en 15 min bloquean 15 min | Cierra S6-1 para el panel |
| Roles | `editor` edita; `publisher` además publica; `owner` además lee la bitácora | Esquema 0001 |
| Bitácora | Cada cambio y cada publicación quedan en `audit_log` con quién y qué; nunca datos de usuarias | AC-7.1 |
| Qué se edita | Directorio de ayuda; módulos con sus lecciones, secciones y preguntas; nombre y descripción de los formatos | RF-37. Las guías (RF-03/RF-11) no están en RF-37: viajan en el paquete tal como se sembraron |
| Límite de la edición | El número de módulos y de lecciones por módulo lo fijan las rutas del cliente (`/e1/N/L`). Cambiar textos y preguntas llega sin cambiar el cliente; agregar módulos o lecciones nuevas, no | Sería rehacer el enrutador; se documenta |
| Publicar | Arma el `ContentManifest` (mismo esquema que el contenido base), lo firma con ECDSA P-256 (`CONTENT_SIGNING_KEY`) y lo guarda como versión inmutable con sus bytes exactos. Las posiciones se renumeran desde 1, como el contenido base (las rutas `/e1/N/L` las usan). La primera versión del panel es la 2 (la 1 es la del build) | ADR-003, `core/content/verify.ts` |
| Activar en la app | Lo descargado se guarda como pendiente y se activa en el **siguiente arranque**; sin llaves en el build la app no pregunta nada | ADR-003: no cambiar el contenido a mitad de un flujo de ayuda |
| Servir al cliente | `GET /v1/content/descriptor`, `/v1/content/signature`, `/v1/content/package/{version}`; el cliente verifica firma y huella antes de instalar | `core/content/verify.ts`; el contrato `/v1/content/manifest` queda como propuesta anterior |
| Sembrar | Script que copia el contenido base del cliente a la base, una vez | Para que el panel empiece con el contenido actual |
