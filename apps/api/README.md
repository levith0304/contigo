# API de Contigo (Fases 4, 6 y 7)

Servidor del **verificador de enlaces** (RF-24), de la **cuenta opcional** (RF-29 a RF-32) y del **panel de contenido** (RF-37). Node.js 24 + TypeScript + Fastify (ADR-001), con **PostgreSQL 18**. El verificador **no** usa la base: no guarda enlaces.

- **Contratos:** `docs/architecture/contracts/openapi.yaml` y `links-check.md`.
- **Decisiones:** `docs/architecture/fase-4-decisiones.md`, `fase-6-decisiones.md`, `fase-7-decisiones.md`.

## Panel de contenido (Fase 7)

1. Llaves: `corepack pnpm run content:keys`. Guarda `ADMIN_KEY` y `CONTENT_SIGNING_KEY` en `.env` (o en los secretos del hospedaje) y usa `VITE_CONTENT_PUBLIC_KEYS` al construir la app.
2. Base: `corepack pnpm run db:migrate` (aplica `0002` y `0003`).
3. Contenido inicial: `corepack pnpm run content:seed` (copia el contenido base de la app; repetir no pisa nada).
4. Personas: `corepack pnpm run admin:create -- correo@ejemplo.org owner` (roles: `editor`, `publisher`, `owner`). Muestra una sola vez la contraseña y el secreto TOTP.
5. Abre `http://127.0.0.1:8787/admin`. Cada versión publicada llega a la app la próxima vez que se abra con internet, y se ve en el arranque siguiente.

Sin `ADMIN_KEY` el panel responde 503; sin `CONTENT_SIGNING_KEY` se puede editar pero no publicar; sin versiones publicadas la app usa su contenido del build.

## Qué hace

| Ruta | Para qué |
|---|---|
| `GET /health` | Estado del servicio (RNF-7). Responde `ok` aunque falten la llave o Google. Si hay `DATABASE_URL` y la base no responde, da **503** |
| `POST /v1/links/check` | Recibe `{ "url": "…" }`, lo valida y lo consulta en Google Safe Browsing v4. Responde "sin amenazas conocidas", "amenaza detectada" o **error** (502/503/504). Un error **nunca** es "seguro" |

**Privacidad:**
- No guarda el enlace en ningún lado.
- No registra el enlace, la IP ni la llave.
- El límite de tasa usa una huella `HMAC(sal diaria, IP)` que solo vive en memoria.

## Cómo arrancarlo

Desde `apps/api`:

```bash
corepack pnpm run dev:sim
```

Usa el **simulador**: no consulta a Google. Marca como amenaza los enlaces que contienen `phishing`, `malware`, `unwanted` o `harmful-app`. Con `simular-error` responde error 503, y con `simular-lento` responde 504.

```bash
corepack pnpm run dev
```

Usa **Google real**. Necesita `SAFE_BROWSING_API_KEY` (ver abajo). Sin llave, el verificador responde 503.

El servidor escucha en `http://127.0.0.1:8787`. Node 24 ejecuta TypeScript directamente: no hay paso de compilación.

### En Cloudflare Pages (sitio de pruebas)

El mismo verificador corre como función de Cloudflare Pages en el proyecto `contigo` (`apps/web/functions/v1/links/check.ts`, que usa `src/edge/link-check.ts` y el núcleo común `src/links/core.ts`). La llave es un secreto cifrado del proyecto:

```bash
cd apps/web
npx wrangler@4.155.0 pages secret put SAFE_BROWSING_API_KEY --project-name contigo
npx wrangler@4.155.0 pages deploy dist --project-name contigo --branch main --commit-dirty=true
```

Para probar la función en local con el simulador: `npx wrangler@4.155.0 pages dev dist --binding SAFE_BROWSING_SIMULATOR=true` (el simulador solo se activa en localhost).

### Cómo la usa la app (Fase 4, paso 3)

La app llama a `/v1/links/check` en **su mismo origen**, y `vite dev` / `vite preview` lo reenvían a esta API (`apps/web/vite.config.ts`). Así la CSP de la app sigue en `connect-src 'self'` y no hace falta CORS.

- Para probar todo en local: arranca esta API (`corepack pnpm run dev:sim`) y, en `apps/web`, `corepack pnpm run build` y `corepack pnpm run preview`. Abre `http://localhost:4173/#/a8`.
- Otra dirección de API: variable `CONTIGO_API_TARGET` al arrancar `vite preview` (por defecto `http://127.0.0.1:8787`).
- `TRUST_PROXY=true` confía solo en el último salto (el proxy propio), nunca en lo que escribe el cliente (revisión S4-1).
- El proxy agrega `X-Forwarded-For`. Con `TRUST_PROXY=loopback` la API cuenta el límite por persona y solo acepta esa cabecera si la petición llega de la propia computadora. Sin ella, todas las peticiones que pasan por el proxy comparten un límite (en local no importa: solo hay una persona).
- En modo simulador la respuesta sigue diciendo "Google Safe Browsing", porque el contrato fija ese valor. El registro del servidor avisa que es el simulador.

## Base de datos (PostgreSQL)

La base guarda **solo** lo que el contrato permite (`postgres-schema.md`): cuentas, progreso de la Academia, monedas y contenido del panel. **Nunca** incidentes, evidencias, expedientes ni contactos (RF-31): eso vive cifrado en el teléfono.

**Preparación, una sola vez** (PostgreSQL 13+; se probó con 18.7 en `127.0.0.1:5432`):

1. `.env` debe tener `DATABASE_URL` y `TEST_DATABASE_URL` con el usuario `contigo_app` (ver `.env.example`). La contraseña es aleatoria y no se comparte.
2. Crear el usuario y las bases `contigo` y `contigo_test`. Pide la contraseña del superusuario `postgres`, que se escribe solo en la terminal:

   ```bash
   node --env-file=.env src/db/setup-cli.ts
   ```

   Usa `db/setup-local.sql`. Se puede repetir: no duplica nada y sincroniza la contraseña. Si `psql` no está en `C:\Program Files\PostgreSQL\18\bin`, indica la ruta con la variable `PSQL`.
3. Aplicar las migraciones (`db/migrations/`):

   ```bash
   node --env-file=.env src/db/migrate-cli.ts          # base contigo
   node --env-file=.env src/db/migrate-cli.ts --test   # base contigo_test
   ```

**Migraciones:** se aplican en orden, una transacción cada una, con un candado para que no corran dos a la vez. Cada una queda en `schema_migrations` con su suma SHA-256: si una ya aplicada cambia, el proceso **se detiene**. Para cambiar el esquema se agrega un archivo nuevo (`0002_…sql`); nunca se edita uno aplicado. `0001_initial.sql` es el contrato `postgres-schema.sql`.

Sin `DATABASE_URL`, la API arranca igual y funciona sin base.

## La llave de Google

1. **El responsable crea un proyecto en Google Cloud,** habilita "Safe Browsing API" y crea una llave de API. Conviene restringirla solo a esa API.
2. **Copia `.env.example` como `.env`** en esta carpeta y pon la llave en `SAFE_BROWSING_API_KEY`. `.env` **no se comparte ni se sube**.
3. **Arranca con la llave:**

   ```bash
   node --env-file=.env src/server.ts
   ```

La llave **nunca** va en el código, en el repositorio ni en la app del teléfono (RNF-1, AC-4.6). Para comprobarlo, desde la raíz del proyecto:

```bash
node scripts/check-secrets.ts
```

Construye la app con una llave falsa y la busca en el build y en el repositorio, junto con las contraseñas de `.env` (sin mostrarlas).

**Uso no comercial (D-12):** si el proyecto llegara a tener ingresos, hay que migrar a Google Web Risk (C-08).

## Pruebas

```bash
corepack pnpm run test
```

98 pruebas:
- 21 de la función de Cloudflare (`src/edge/link-check.test.ts`), contra el mismo contrato.
- 67 con Google simulado (incluida la de redirecciones, S4-8), incluidos `TRUST_PROXY=loopback` y `true` (límite por persona detrás del proxy y sin poder falsear la IP desde fuera) y que la app muestra los mismos textos que la API: validación del enlace y proveedor (reintentos, disyuntor, "error ≠ seguro"); contrato (respuestas validadas contra los esquemas de `openapi.yaml`); límite de tasa; CORS; registros sin el enlace ni la IP.
- 10 contra **PostgreSQL real** (`src/db/db.test.ts`), en `contigo_test`: migraciones (aplicar, repetir, suma cambiada, fallo sin dejar nada a medias), ninguna tabla de datos del caso, correo único sin distinguir mayúsculas, libro de monedas sin UPDATE ni DELETE, borrado de cuenta en cascada con lápida, y `/health` 200/503.

**Cuidado:** las pruebas de base **borran y recrean** el esquema de `contigo_test`. Solo corren si `TEST_DATABASE_URL` apunta a una base llamada `contigo_test`; si no, se omiten.

```bash
corepack pnpm run typecheck
```

## Pendiente

- **AC-4.9:** hecho el 2026-11-18. Las páginas de prueba de Safe Browsing dan las amenazas esperadas con `platformTypes: ANY_PLATFORM`.
- **Hospedaje y dominio neutro** (D-17), antes de publicar.
- **`/v1/content/*`, cuentas y respaldo:** usan las tablas ya creadas, pero las rutas llegan con las Fases 6 y 7.
- **PostgreSQL en el hospedaje** (D-17): conexión cifrada (TLS), respaldos y usuario con permisos mínimos.
