# Contigo: estado de la Fase 1

Corte: 2026-11-12. Documenta la base del proyecto, los archivos importantes, las pruebas realizadas y sus resultados. Solo se registran pruebas **realmente ejecutadas**; lo que no se ejecutó está en la sección 6.

- **Estado:** **cerrada.** El responsable aprobó formalmente el cierre el 2026-11-17. Los resultados de sus pruebas manuales en teléfonos y de la revisión de contenido no están registrados en este documento. Los criterios de la sección 5 se conservan tal como se registraron. La Fase 2 empezó el mismo día: ver [architecture/fase-2-decisiones.md](architecture/fase-2-decisiones.md).
- **Sitio de pruebas:** https://contigo-3up.pages.dev (Cloudflare Pages, solo el build, sin datos reales).
- **Decisiones vigentes:** [architecture/fase-1-decisiones.md](architecture/fase-1-decisiones.md). Prevalecen sobre los ADR y el diseño cuando hay contradicción.

---

## 1. Base del proyecto

### 1.1 Qué es

PWA de ayuda ante el ciberacoso. Funciona **sin cuenta, sin servidor y sin conexión** después de la primera carga.
- **Ayuda pública:** guías, directorio, 911 y Salir. No pide PIN.
- **Protegido con PIN:** expediente y contactos de confianza. En la Fase 1 son marcadores sin datos.
- **Sin backend:** no hay servidor en esta fase (ADR-001).

### 1.2 Tecnologías (versiones exactas)

| Uso | Paquete | Versión |
|---|---|---|
| Interfaz | `react`, `react-dom` | 19.3.1 |
| Base de datos local | `idb` (IndexedDB) | 8.0.4 |
| Compilación | `vite` y `@vitejs/plugin-react` | 8.3.6 y 6.2.1 |
| PWA (service worker Workbox) | `vite-plugin-pwa` | 2.0.0 |
| Lenguaje | `typescript` (estricto) | 7.0.2 |
| Pruebas | `vitest` y `fake-indexeddb` | 5.1.0 y 6.2.7 |
| Gestor de paquetes | pnpm, ejecutado con `npx` | 12.18.0 |
| Entorno | Node.js | 24.19.0 |

El cifrado usa solo **WebCrypto** nativo, sin bibliotecas criptográficas (ADR-002).

### 1.3 Estructura

```
PWA/
├─ package.json, pnpm-workspace.yaml, pnpm-lock.yaml   monorepo pnpm (ADR-001)
├─ imagenes/contigo.svg                                 logotipo original
├─ docs/                                                requerimientos, ADR, contratos, diseño, QA
└─ apps/web/                                            la PWA
   ├─ index.html, s/index.html                          app y pantalla de salida
   ├─ vite.config.ts, security-headers.ts               build, CSP, _headers, PWA
   ├─ public/m/*.webmanifest, public/icons/             2 manifiestos e íconos
   └─ src/
      ├─ core/       storage · crypto · lock · content  (núcleo de seguridad, sin React)
      ├─ app/        rutas y navegador de historial
      ├─ services/   puente núcleo ↔ React
      ├─ features/   help (ayuda) · pin · privacy
      ├─ shell/      barra global, Salir, sin conexión
      ├─ content/    contenido empaquetado y teléfonos
      ├─ appearance/ modo camuflado o transparente
      ├─ exit/       pantalla de salida
      ├─ security/, pwa/, ui/, styles/
```

### 1.4 Comandos (desde la raíz del proyecto)

```bash
npx pnpm@12.18.0 install          # dependencias
npx pnpm@12.18.0 run typecheck    # TypeScript
npx pnpm@12.18.0 run test         # todas las pruebas
cd apps/web && npx vite build     # build de producción en apps/web/dist
cd apps/web && npx vite preview --port 4173   # build servido con cabeceras de seguridad
cd apps/web && npx wrangler@4.155.0 pages deploy dist --project-name contigo --branch main --commit-dirty=true
```

---

## 2. Archivos importantes

### 2.1 Documentación (`docs/`)

| Archivo | Contenido |
|---|---|
| `requerimientos.md` | Fuente de verdad: 38 RF y 9 RNF transcritos del PDF |
| `architecture/plan-por-fases.md` | Fases del 1 al 7 y criterios de aceptación |
| `architecture/fase-1-decisiones.md` | Decisiones cerradas de la Fase 1 y excepciones aprobadas |
| `architecture/decisions/ADR-001…004` | Stack, cifrado y PIN, modo sin conexión, modo discreto |
| `architecture/contracts/` | IndexedDB, formato cifrado, OpenAPI, esquema de PostgreSQL |
| `design/` | Dirección visual, tokens y pantallas de la Fase 1 |
| `security/threat-model.md` | Modelo de amenazas STRIDE y requisitos SEC |
| `qa/fase-1-qa-manual.md` | Lista de pruebas físicas en teléfonos y PC |

### 2.2 Núcleo de seguridad (`apps/web/src/core/`)

| Archivo | Responsabilidad | Requisitos |
|---|---|---|
| `storage/db.ts`, `migrations.ts` | IndexedDB `pwa-data` v1 con 2 almacenes: `crypto_meta` y `content` | RF-16, RF-36 |
| `storage/crypto-meta-repository.ts` | Registro del PIN con validación de campos exactos y escritura del intento antes de derivar | RF-16, AC-1.5 |
| `storage/content-repository.ts`, `content-manifest.ts` | Instalación atómica del contenido y su esquema | RF-02, RF-03, RNF-7 |
| `crypto/credential.ts`, `kdf.ts`, `wrap.ts` | PBKDF2 (600 000 iteraciones como mínimo) → HKDF → KEK, DEK envuelta en 1 o 2 capas | RF-16, RNF-1 |
| `crypto/secret.ts` | PIN de 4 a 6 dígitos, lista de PIN débiles, frase de paso (NFKC, 14 caracteres como mínimo) | RF-16, D-03 |
| `lock/access-controller.ts` | Alta, desbloqueo y bloqueo; falla cerrado | RF-16 |
| `lock/policy.ts` | Pausas de D-02: 30 s, 60 s, 5 min y 15 min como tope | AC-1.6 |
| `lock/auto-lock.ts` | Autobloqueo: 2 min de inactividad, 15 s en segundo plano | SEC-27 |
| `content/verify.ts` | Firma ECDSA P-256 y comprobación SHA-256 de paquetes | AC-1.10 |

### 2.3 Aplicación (`apps/web/`)

| Archivo | Responsabilidad |
|---|---|
| `security-headers.ts` | Fuente única de CSP y cabeceras para `<meta>`, `vite preview` y `_headers` de Cloudflare |
| `vite.config.ts` | Dos entradas, CSP en `<meta>`, revisión de neutralidad de `/s/`, `_headers` y service worker Workbox |
| `src/main.tsx` | Arranque: Trusted Types, apariencia, regla de historial y registro del service worker |
| `src/app/navigator.ts` | Historial con guarda: navegar no agrega entradas y Atrás nunca vuelve a la app |
| `src/shell/quick-exit.ts` | Salir y guardas de bfcache y de regreso por el historial (RF-04) |
| `src/security/trusted-types.ts` | Política `contigo`: solo `/sw.js` |
| `src/appearance/` | Modo camuflado (predeterminado) o transparente, en `localStorage` |
| `src/exit/` | Pantalla de salida `/s/` sin controles |
| `src/features/help/` | Inicio, guía inmediata, 4 guías, directorio y "Anotar lo que pasó" |
| `src/features/pin/` | Crear PIN e Ingresar PIN, conectadas a `core/lock` |
| `src/features/privacy/ProtectedGate.tsx` | Frontera del PIN, solo en Expediente y Contactos |
| `src/content/baseline.ts`, `phone.ts` | Contenido empaquetado (borrador, D-18) y enlaces `tel:` (911 como constante) |
| `src/styles/` | Tokens, fondo animado (solo GPU), pulso, vista de escritorio de 480 px |

---

## 3. Pruebas automáticas

**Última ejecución:** 2026-11-12, Node 24.19.0, Vitest 5.1.0. **463 de 463 aprobadas en 26 archivos.** `tsc --noEmit`: 0 errores.

Entorno: Node con WebCrypto nativo y `fake-indexeddb`. **No sustituye pruebas en navegadores reales.**

| Archivo | Aprobadas | Qué cubre |
|---|---|---|
| `core/storage/content-manifest.test.ts` | 37/37 | Esquema del contenido y reglas de D-18 |
| `core/storage/content-repository.test.ts` | 15/15 | Instalación atómica y retroceso de versión |
| `core/storage/crypto-meta-repository.test.ts` | 38/38 | Campos exactos (también anidados), CryptoKey, escritura previa del intento |
| `core/storage/db.test.ts` | 11/11 | Apertura, `blocked`, `versionchange`, versión demasiado nueva |
| `core/storage/migrations.test.ts` | 3/3 | Agregar un almacén después sin migrar datos |
| `core/crypto/vectors.test.ts` | 16/16 | Vectores del contrato §13 (PBKDF2, KEK, c1, c2) |
| `core/crypto/credential.test.ts` | 17/17 | Alta con piso del KDF y verificación antes de escribir |
| `core/crypto/credential-layers.test.ts` | 21/21 | Bajar a 1 capa solo con `not-cloneable` |
| `core/crypto/kdf.test.ts` | 21/21 | Calibración y límites de iteraciones |
| `core/crypto/secret.test.ts` | 50/50 | Formato del PIN y PIN débiles |
| `core/crypto/passphrase.test.ts` | 31/31 | Normalización NFKC, espacios, sustitutos sueltos |
| `core/crypto/no-trace.test.ts` | 2/2 | Sin PIN, hash ni longitud en el registro (AC-1.5) |
| `core/lock/policy.test.ts` | 47/47 | Tabla de D-02, reloj retrocedido y tope de pausa |
| `core/lock/lockout-table.test.ts` | 6/6 | Fallos del 1 al 10 (AC-1.6) |
| `core/lock/write-ahead.test.ts` | 8/8 | Escritura previa y falla cerrada |
| `core/lock/lock-release.test.ts` | 8/8 | Soltar llaves, cancelar con Salir, llave tardía |
| `core/lock/session.test.ts` | 11/11 | Sesión desbloqueada y DEK no extraíble |
| `core/lock/auto-lock.test.ts` | 14/14 | Inactividad y segundo plano |
| `core/lock/kdf-upgrade.test.ts` | 4/4 | Mejora del KDF tras desbloquear |
| `core/content/verify.test.ts` | 28/28 | Firma y hash inválidos se rechazan |
| `core/content/install.test.ts` | 1/1 | Verificar y luego instalar |
| `app/navigator.test.ts` | 13/13 | Historial con guarda, apertura directa, URL absoluta |
| `appearance/appearance.test.ts` | 11/11 | Camuflado por defecto, falla segura, salida sin controles, manifiestos |
| `security/headers.test.ts` | 4/4 | `_headers`: CSP estricta, HSTS, CSP propia de `/s/` |
| `features/pin/pin-model.test.ts` | 17/17 | Interfaz y núcleo: mensajes, pausas y persistencia con el controlador real |
| `features/help/help-content.test.tsx` | 29/29 | Contenido, `tel:`, render de pantallas, `/#/a5` sin formulario |

### 3.1 Pruebas de mutación (Etapa 1)

Se inyectaron defectos a propósito para comprobar que las pruebas los detectan. De los 7 casos que no se detectaban al inicio:

| Caso | Resultado | Acción |
|---|---|---|
| Sin tope de pausa | **Defecto real:** la pausa podía no terminar nunca si fallaba la escritura | Corregido en `policy.ts` y 3 pruebas |
| Campo extra | **Defecto real:** objetos anidados aceptaban campos de más | Validación de campos exactos y 6 casos |
| Llave tardía | Faltaba la prueba | 1 prueba |
| Degrada con cualquier error | La prueba estaba mal construida | Prueba corregida |
| NFC en vez de NFKC | Mutación equivalente (normalización doble) | Simplificación de `secret.ts` |
| DEK extraíble | Ya detectado (la mutación no aplicaba) | Ninguna |
| Sin colapsar espacios | Ya detectado (la mutación no aplicaba) | Ninguna |

Después de las correcciones, cada mutación se volvió a aplicar y **todas fallan**.

---

## 4. Verificaciones en navegador

Se hicieron en **Microsoft Edge (Chromium) en modo headless**, con perfil limpio, a 360 px salvo que se indique otro ancho, y con scripts de Playwright. **No equivalen a Chrome Android ni a Safari iOS.**

| Verificación | Resultado |
|---|---|
| Service worker y modo sin conexión (**servidor apagado**) | Cargan Inicio, la guía inmediata, el selector, las 4 guías, el directorio y "Anotar lo que pasó" |
| CSP y Trusted Types | **Bloqueados:** registrar el SW con texto, crear otras políticas, `innerHTML`, `script.textContent`, estilos en línea, `eval`, `new Function` y `fetch` externo. 0 violaciones en el uso normal |
| Peticiones a otros orígenes | 0 |
| Salir (AC-1.4) | Llega a `/s/` en 36 ms. Atrás repetido: nunca vuelve a la app |
| Regreso desde otro sitio, con bfcache activado | Muestra `/s/` en los dos modos |
| Modos de salida | Camuflado: solo el ícono, sin texto. Transparente: logo y "Sesión cerrada por seguridad". 0 elementos con foco |
| PIN de extremo a extremo (AC-1.6) | Alta, rechazo del PIN débil, mensajes exactos de los fallos 1 al 5, teclado inactivo con cuenta regresiva, pausa conservada tras recargar, fin real de 30 s y desbloqueo |
| AC-1.1 | Inicio → guía inmediata (1 toque) → "Anotar lo que pasó" (2 toques), con la hora anotada |
| Animaciones | Fondo: solo `transform`. Pulso: `transform` y `opacity`, 3 ciclos y se detiene. `prefers-reduced-motion`: 0 animaciones. p95 de 6 ms por cuadro (headless, sin sincronía con la pantalla) |
| Vista de escritorio | 1366 y 768 px: columna de 480 px centrada con sombra. 360 px: sin marco. Sin desplazamiento horizontal |
| **Sitio publicado** (`contigo-3up.pages.dev`) | HTTPS, HSTS y redirección 301 de HTTP. Una sola CSP por ruta, también en `/s/`. Caché inmutable en `/assets/*`. SW activo, `/` responde 200 sin red. 0 errores |

### 4.1 Build de producción

| Medida | Valor | Presupuesto |
|---|---|---|
| JS inicial (gzip) | 85.5 KB | ≤ 150 KB (AC-1.8) |
| CSS (gzip) | 3.1 KB | — |
| Entradas del precaché | 19 | — |
| `dist` completo | ~0.4 MB | — |

### 4.2 Defectos encontrados al verificar (todos corregidos)

1. Trusted Types bloqueaba el `importScripts` del service worker, que quedaba activo pero sin caché. Ahora Workbox va dentro de `sw.js`.
2. Una URL relativa dejaba la app bajo `/calculadora/#/`. Ahora la URL es absoluta.
3. La pantalla de salida enlazaba el manifiesto de la marca. El build ahora falla si eso ocurre.
4. Atrás desde cargas anteriores mostraba la app. Ahora se aplica la regla de regreso por el historial.
5. La restauración desde bfcache mostraba la app. Ahora se aplica la misma regla.
6. La política de Trusted Types se creaba tarde. Ahora se crea al arrancar.
7. La CSP de la salida era más amplia de lo necesario. Ahora es mínima.
8. La guía inmediata no cumplía el esquema del contenido. Se completaron los detalles de sus pasos.

---

## 5. Criterios de aceptación de la Fase 1

| Criterio | Estado | Evidencia o falta |
|---|---|---|
| AC-1.1: guía en 1 toque, registro en ≤3 | ✅ Cumplido | 2 toques en Edge. "Registro" significa la hora en memoria; se guardará en la Fase 2 |
| AC-1.2: directorio en ≤2 toques, `tel:` | ✅ Cumplido en Edge | Falta probar el marcador en teléfonos |
| AC-1.3: 4 guías sin conexión | ✅ Cumplido | Con el servidor apagado |
| AC-1.4: Salir en todas las rutas, Atrás, ≤100 ms | 🟡 Parcial | Rutas probadas y 36 ms. Falta el recorrido completo de rutas y los teléfonos |
| AC-1.5: el PIN no se guarda | 🟡 Parcial | Pruebas unitarias. Falta inspeccionar IndexedDB en un navegador real |
| AC-1.6: pausas de D-02 | ✅ Cumplido | Pruebas unitarias y Edge |
| AC-1.7: sin red, todo carga | ✅ Cumplido | El caso de API con error 5xx no aplica: no hay API |
| AC-1.8: <3 s en 4G lento, JS ≤150 KB | 🟡 Parcial | Peso cumplido (85.5 KB). Falta Lighthouse |
| AC-1.9: sin otros orígenes, CSP, HTTPS | ✅ Cumplido | Verificado en el sitio publicado |
| AC-1.10: fuente y fecha por línea; paquete inválido rechazado | 🟡 Parcial | El rechazo se probó en `core`. **No cumplido:** fuente y fecha (D-18) |
| AC-1.11: Android, iPhone y spike de manifiestos | ⬜ Sin verificar | Guía `qa/fase-1-qa-manual.md` |
| AC-1.12: 0 infracciones críticas de axe | ✅ Cumplido (automatizado) | 0 críticas y 0 graves en 52 pantallas y estados, móvil claro y oscuro (2026-11-17). Ver `qa/ac-1.12-axe.md`. No sustituye la revisión con lector de pantalla |

---

## 6. Lo que no se ha probado y lo pendiente

**Pruebas no ejecutadas:**
- Teléfonos reales: instalación de los 2 manifiestos, botón Atrás de Android, gesto de volver en iPhone, `tel:`, tiempo de desbloqueo con PIN, apps recientes.
- Lighthouse (AC-1.8), TalkBack y VoiceOver, pruebas con personas (RNF-9). axe-core (AC-1.12) ya se ejecutó: ver `qa/ac-1.12-axe.md`.
- Consumo de batería de las animaciones.

**Decisiones abiertas:**
- **D-18:** responsables de teléfonos y guías. Sin esa revisión no se publica a usuarias.
- **D-17:** dominio de producción. La dirección actual con "contigo" delata la app.
- Cambio y recuperación del PIN.
- Interfaz para elegir el modo de apariencia.
- Custodia de la llave de firma del contenido.

**Pendientes técnicos:**
- No hay un canal de descarga de contenido conectado a la interfaz: hoy solo existe el contenido empaquetado.
- Divergencias entre OpenAPI, el esquema SQL y el contrato de IndexedDB (`contracts/indexeddb-schema.md` §9.5). Hay que resolverlas antes de la Fase 4.
- README y guía de instalación local.
- La carpeta no es un repositorio Git.
