# Despliegue a producción: cuentas, respaldo, panel y contenido

> **Decisiones del responsable (2026-11-19):** la API de Node se hospeda en un servicio de Node y Cloudflare Pages le reenvía las rutas; la base es **Supabase** (PostgreSQL administrado).
> **Quién hace qué:** los pasos marcados **(responsable)** requieren crear cuentas, aceptar condiciones o manejar contraseñas; el resto lo puede correr el coordinador con esos accesos ya puestos en su lugar.

## Cómo queda

```
Teléfono ──► https://contigo-3up.pages.dev (Cloudflare Pages)
               ├─ la app (archivos estáticos, sin cambios)
               ├─ /v1/links/check  → función de Cloudflare (como hoy)
               └─ /v1/auth/*, /v1/me/*, /v1/content/*, /admin*  → reenvío ─► API de Node (host) ─► Supabase
```

- Mismo origen para la app y la API: las cookies `SameSite=Strict` funcionan sin dominio propio (D2).
- La API **rechaza** lo que no llegue por el reenvío (`PROXY_SECRET`), salvo `/health`.
- Los límites de tasa cuentan por la IP real (la manda el reenvío), no por la de Cloudflare.
- Si la API o la base fallan, la ayuda sigue funcionando: la app dice "no disponible" (RNF-7).

Probado en local (2026-11-19) con `wrangler pages dev` y la API con base de pruebas: llamada directa 403, `/health` 200, cookie CSRF, panel, crear cuenta, recuperar la sesión al recargar y guardar el progreso, todo a través del reenvío.

## Estado (2026-11-19)

- Proyecto de Supabase **"contigo"** (East US, Ohio, `us-east-2`), plan gratuito, creado por el responsable. El proyecto viejo "levith" no se pudo reactivar (más de un año pausado).
- **Enforce SSL** activado. La CA de Supabase está en `apps/api/certs/supabase-prod-ca-2021.crt` (pública; verificada contra el certificado del pooler).
- Conexión probada desde la API con TLS verificado (PostgreSQL 17.12).
- Migraciones `0001` a `0003` aplicadas; contenido base sembrado (2 líneas, 5 temas, 6 formatos, 6 guías).
- **Endurecimiento aplicado** (`db/supabase-endurecer.sql`): Supabase había dado a `anon` y `authenticated` todos los permisos sobre las tablas; se quitaron y se activó RLS en las 23 tablas. Correrlo de nuevo después de cada migración.
- **2026-11-20, en producción:** rol `contigo_api` creado y probado (lee y escribe filas, no cambia tablas, borra cuentas en cascada); API en Render (`https://contigo-api-ehfv.onrender.com`, plan gratuito, Ohio) desde `render.yaml`; secretos pegados por el responsable; Cloudflare con `API_ORIGIN` y `PROXY_SECRET`; app desplegada con `VITE_CONTENT_PUBLIC_KEYS`; cuenta owner del panel creada.
- **Prueba de humo en producción (por Cloudflare):** crear cuenta, datos de la cuenta, guardar y leer respaldo, renovar sesión, pedir y confirmar eliminación, cuenta inexistente después: todo correcto. No quedaron datos (solo la lápida anónima de la cuenta de prueba).
- **2026-11-25, API movida a Fly.io** (§4.1): app `contigo-api` en `https://contigo-api.fly.dev` (región `ord`, Chicago), desde `fly.toml` + `Dockerfile.api`; secretos cargados con `fly secrets import` desde los archivos locales del equipo (usuario de base `contigo_api`); Cloudflare con `API_ORIGIN=https://contigo-api.fly.dev`. Comprobado por Cloudflare: `/v1/push/key` 200, `/v1/me/backup` 401 JSON, `/v1/content/latest` 404 JSON. Migración `0004_avisos_push` aplicada (RLS, política de `contigo_api`, sin permisos para `anon`/`authenticated`). Avisos push activados y desactivados en producción con Edge (WNS).
- Pendiente: primera publicación desde el panel (hoy la app usa el contenido del build) y restringir `/admin` con Cloudflare Access (S7-4).

## 1. Supabase **(responsable)**

1. Crea el proyecto. Región sugerida: la de EE. UU. más cercana a México. Guarda la contraseña de la base en tu gestor de contraseñas.
2. En *Project Settings → Database*:
   - Copia la cadena de conexión del **Session pooler** (puerto 5432; funciona por IPv4, que es lo que tienen la mayoría de los hosts).
   - Descarga el **certificado SSL** (CA). Va en `DATABASE_CA_CERT`.
3. Crea en `apps/api/.env.production` (no se sube al repositorio: `.gitignore` ya lo excluye) con:
   ```
   DATABASE_URL=<cadena del pooler con el usuario postgres>
   DATABASE_CA_CERT=<contenido del certificado; los saltos de línea pueden ir como \n>
   ```
   El coordinador la usará para migrar y sembrar sin mostrar su contenido.

## 2. Base de datos (coordinador, con el archivo anterior)

```powershell
cd apps/api
node --env-file=.env.production src/db/migrate-cli.ts
node --env-file=.env.production --import ./scripts/register-web-import.mjs src/admin/seed-cli.ts
```

Después, **(responsable)** en el editor SQL de Supabase: abre `apps/api/db/roles-produccion.sql`, cambia la contraseña de ejemplo por una larga y aleatoria y córrelo. Crea `contigo_api`, el rol con el que se conecta la API (sin permisos para cambiar tablas, S6-5). **No probado todavía:** en local el usuario de pruebas no puede crear roles.

## 3. Llaves (coordinador)

```powershell
cd apps/api
corepack pnpm run content:keys
corepack pnpm run push:keys
```

Además se necesitan `AUTH_TOKEN_KEY` y `PROXY_SECRET` (32 caracteres aleatorios o más cada una). Ninguna se escribe en el repositorio.
`push:keys` da `PUSH_VAPID_PRIVATE_KEY` (secreta); la pública la sirve la API en `GET /v1/push/key`.

## 4. Host de la API **(responsable crea la cuenta)**

Imagen: `Dockerfile.api` en la raíz (Node 24, sin código de la app ni secretos). **No construida en local:** esta computadora no tiene Docker.

Variables del servicio (todas como secretos del host):

| Variable | Valor |
|---|---|
| `DATABASE_URL` | Cadena del Session pooler con el usuario **`contigo_api`** |
| `DATABASE_CA_CERT_FILE` | `apps/api/certs/supabase-prod-ca-2021.crt` (va en la imagen) |
| `AUTH_TOKEN_KEY` | Llave de la cuenta |
| `ADMIN_KEY` | Llave del panel |
| `CONTENT_SIGNING_KEY` | Llave privada de firma |
| `PROXY_SECRET` | La misma que en Cloudflare |
| `PUSH_VAPID_PRIVATE_KEY` | Llave privada VAPID de `push:keys` (avisos push, RF-17) |
| `PUSH_VAPID_SUBJECT` | `https://contigo-3up.pages.dev` (no es secreto) |
| `CORS_ALLOWED_ORIGINS` | `https://contigo-3up.pages.dev` |
| `ADMIN_ORIGINS` | `https://contigo-3up.pages.dev` |
| `HOST` / `PORT` | `0.0.0.0` / el que pida el host |

Comprobación de salud del host: `GET /health`.

### 4.1 Render bloquea el reenvío de Cloudflare (2026-11-25): mover la API

**Síntoma:** desde la app, todo `/v1/...` devolvía `429` con `cf-mitigated: challenge` y la página
"Just a moment..." de `contigo-api-ehfv.onrender.com`. Desde fuera de Cloudflare, `GET /health` en
Render responde 200 (con o sin `User-Agent`). El filtro anti-bots que hay delante de `onrender.com`
desafía las peticiones que salen de Cloudflare Workers/Pages Functions, que no pueden resolver un desafío.
Reintentar no ayuda. **No se debe "disfrazar" el reenvío de navegador:** sería evadir un control ajeno.

**Decisión (responsable, 2026-11-25):** mover la API a otro host con la misma imagen (`Dockerfile.api`).
Sin cambios de código. Desde ese día el reenvío convierte cualquier respuesta HTML o con `cf-mitigated`
en un `502` JSON genérico (`api-unreachable`), así la app nunca muestra la página ni el dominio del host.

Pasos (responsable crea la cuenta y pega los secretos; nada de esto va al repositorio):

1. Crear el servicio desde este repositorio con `Dockerfile.api`, contexto `.`, puerto `8787`
   (o el que pida el host, en `PORT`), comprobación de salud `GET /health`. Región cercana a Supabase
   (us-east-2, Ohio) si existe.
2. Copiar las variables de la tabla de arriba, con los **mismos** valores que hoy tiene Render
   (`ADMIN_TOTP_REQUIRED=false` mientras siga la decisión temporal del panel).
3. Comprobar desde fuera: `https://<nuevo-host>/health` → 200 y `/v1/content/latest` → 403 (sin el secreto).
4. Cambiar el destino del reenvío y volver a publicar la app (sección 5):
   `npx wrangler@4.155.0 pages secret put API_ORIGIN --project-name contigo` → `https://<nuevo-host>`.
5. Comprobar **a través de Cloudflare** (lo que fallaba): `https://contigo-3up.pages.dev/v1/content/latest`
   debe devolver JSON, no una página de desafío. Después, las comprobaciones de la sección 7.
6. Solo cuando todo pase: suspender el servicio de Render y retirar o marcar como histórico `render.yaml`.

**Hecho (2026-11-25): Fly.io.** Desplegar una versión nueva de la API desde la raíz del repositorio:

```powershell
& "$env:USERPROFILE\.fly\bin\flyctl.exe" deploy --app contigo-api --remote-only --ha=false
```

Secretos: `flyctl secrets list --app contigo-api` (solo muestra resúmenes). Para cambiar uno:
`flyctl secrets set NOMBRE=valor --app contigo-api` (escrito por la persona responsable, nunca en el repositorio).
Fly apaga la máquina sin tráfico y la arranca con la primera petición (unos segundos).

Requisito del host nuevo: que **no** filtre con desafíos de navegador el tráfico que llega desde
Cloudflare Workers. Si también lo hace, el paso 5 lo mostrará (502 `api-unreachable`) y hay que elegir otro.

## 5. Cloudflare Pages (coordinador)

```powershell
cd apps/web
npx wrangler@4.155.0 pages secret put API_ORIGIN --project-name contigo      # https://<la-api-en-el-host>
npx wrangler@4.155.0 pages secret put PROXY_SECRET --project-name contigo
$env:VITE_CONTENT_PUBLIC_KEYS = "<llave pública de content:keys>"
corepack pnpm run build
npx wrangler@4.155.0 pages deploy dist --project-name contigo --branch main --commit-dirty=true
```

## 6. Primera persona administradora (responsable recibe las credenciales)

```powershell
cd apps/api
node --env-file=.env.production src/admin/create-admin-cli.ts -- correo@ejemplo.org owner
```

Necesita `ADMIN_KEY` en `.env.production`. Muestra una sola vez la contraseña y el secreto TOTP.

## 7. Comprobaciones después de desplegar

- `https://<host>/health` → 200; `https://<host>/v1/content/latest` sin pasar por Cloudflare → 403.
- En el sitio: crear cuenta, recargar (sigue la sesión), guardar progreso, restaurar, eliminar cuenta.
- `https://contigo-3up.pages.dev/admin`: entrar con TOTP, editar una línea, publicar; abrir la app dos veces y ver el cambio.
- Avisos push (RF-17): migración `0004_avisos_push` aplicada; en un teléfono, Ajustes → Avisos → "Activar avisos";
  publicar desde el panel → llega "Aviso · Hay una novedad." con el ícono de la calculadora. En iPhone, solo con la
  app instalada (iOS 16.4+). Sin la llave VAPID la API arranca igual y lo avisa en el registro.
- Escaneo de llaves antes de cada despliegue: `node scripts/check-secrets.ts`.

## Riesgos que quedan

- El panel queda en la misma dirección pública que la app (protegido por contraseña + TOTP). Mejora: restringir `/admin` con Cloudflare Access (S7-4).
- La llave de firma vive en la API (S7-3).
- Plan gratuito del host: puede "dormir" la API; la primera petición tras un rato tarda más. La ayuda no se ve afectada.
