# Contigo — Esquema de IndexedDB (cliente, Fase 0)

Rol: database-engineer. Estado: **[PROPUESTA] cerrada para revisión**; cambia solo por decisión del coordinador. Fuente: `docs/requerimientos.md`.
Marcas: [CONFIRMADO] viene del documento; [SUPOSICIÓN]; [PROPUESTA]; [PENDIENTE]. Nada de esto se ha ejecutado en un navegador: es contrato, no código verificado.

> **Fase 1:** la versión 1 implementada crea solo `crypto_meta` y `content`. Lo que define la sección 9 prevalece sobre las secciones 1 a 7 donde difieran. Las demás secciones se conservan como diseño de los almacenes que llegarán después.

## 1. Base de datos

| Campo | Valor |
|---|---|
| Nombre | `pwa-data` [PROPUESTA] — nombre **neutro** a propósito: la BD es visible en las herramientas del navegador y el modo discreto (RF-15) exige que nada mencione acoso (ni la marca) |
| Versión inicial | `1` (entero; cada cambio de almacenes/índices sube 1) |
| Envoltorio | `idb` (promesas) [CONFIRMADO por coordinador] |
| Ids | UUIDv4 con `crypto.randomUUID()` (requiere contexto seguro, HTTPS) |
| Fechas | ISO-8601 UTC como `string` (`2026-11-06T18:00:00.000Z`), ordenables |

Almacenes (9): `crypto_meta`, `secure_records`, `sealed_drafts` (cifrados/opacos) y `settings`, `academy_progress`, `quiz_results`, `coin_ledger`, `unlocked_formats`, `content` (en claro). Cuáles existen en cada versión: secciones 7 y 9.1.

## 2. Almacenes cifrados / opacos (RF-05, RF-06, RF-08, RF-13, RNF-1)

El formato exacto de cifrado, derivación de llave, PIN y AAD lo define **security-engineer**; este documento solo fija el contenedor. Si cambia el sobre, se actualiza aquí.

### 2.1 `crypto_meta`
- `keyPath: 'id'`, sin índices. Registro único `id: 'main'`.
- Tipo: `{ id: 'main'; schemaVersion: number; [opaque: string]: unknown }`. Todo lo demás lo define security (sal, parámetros KDF, llave envuelta, verificador del PIN, y —necesariamente en claro, porque se consulta antes de desbloquear— el contador de intentos fallidos y `lockedUntil` de RF-16) [PENDIENTE security].
- `schemaVersion` es la versión del formato criptográfico, **independiente** de la versión de IndexedDB.

### 2.2 `secure_records`
- `keyPath: 'id'`; índice `kind` (no único). **Único dato en claro además de `id`.**
- Sobre:
```ts
type SecureKind = 'incident' | 'evidence' | 'contact' | 'draft';
interface SecureEnvelope {
  id: string;        // UUIDv4
  kind: SecureKind;  // índice en claro (permite contar, p. ej. tope de 3 contactos de RF-13)
  v: number;         // versión del formato del sobre
  kid: number;       // versión de la llave (rotación)
  iv: Uint8Array;    // 12 bytes
  ct: ArrayBuffer;   // texto cifrado (incluye etiqueta de autenticación si AES-GCM)
}
```
- **Nada de fecha, plataforma, orden ni relaciones en claro.** Consecuencia: la línea de tiempo (RF-07) y las relaciones incidente↔evidencia se resuelven **descifrando en memoria** tras desbloquear; no hay índices por fecha. Con volúmenes personales esto es aceptable [SUPOSICIÓN]; si fuera lento (RNF-6), se evaluará un índice cifrado en memoria, no uno en claro.
- Fuga residual aceptada y a declarar en RF-19/RF-08: número de registros por `kind`, su tamaño aproximado y la existencia de la BD.
- Los `id` de sobres se generan aleatorios; no usar UUIDv7 (filtraría orden temporal).

**Cargas útiles (texto plano DENTRO de `ct`)** — contrato para frontend; security cifra/descifra:
```ts
interface IncidentPayload {            // RF-05
  occurredAt: string;                  // fecha y hora (obligatoria)
  description: string;                 // obligatoria
  platform?: string;
  aggressor?: { username?: string; link?: string };
  createdAt: string; updatedAt: string;
}
interface EvidencePayload {            // RF-06
  incidentId: string;                  // id del sobre 'incident'
  type: 'image' | 'link';
  url?: string;                        // si type='link'
  file?: {                             // si type='image'
    mime: 'image/jpeg' | 'image/png' | 'image/webp';
    sizeBytes: number;                 // tamaño en claro del archivo original
    sha256?: string;                   // hash del original (integridad, C-28) [PROPUESTA]
    name?: string; capturedAt?: string;
  };
  addedAt: string;
}
interface ContactPayload {             // RF-13
  name: string; phone: string; createdAt: string; updatedAt: string;
}
interface DraftPayload {               // RF-01: incidente iniciado y aún sin guardar
  startedAt: string;                   // fecha y hora del toque (RF-01)
  fields: Partial<IncidentPayload>;
}
```
`draft` [SUPOSICIÓN]: autoguardado del formulario; al guardar se crea un `incident` y se borra el `draft`. RF-13 dice "entre dos y tres" contactos: el **máximo 3** es claro; si el **mínimo 2** es obligatorio o una recomendación es [PENDIENTE]. Se impone el máximo en la capa de repositorio (el almacén no puede imponerlo).

### 2.3 Evidencias: un registro por evidencia, sin fragmentos (RESUELTO por el coordinador)
- **Decisión:** se **elimina** el almacén `evidence_chunks` propuesto originalmente. Una evidencia es **un sobre `kind='evidence'` en `secure_records`**, con el plaintext enmarcado que define `contracts/encrypted-record-format.md` §5 (`u32be(len(meta)) ‖ meta ‖ bytes`). Razones: no hay fragmentación en el formato v1 de security (menos campos en claro, AAD simple), y se evita filtrar `eid`/`n` (que revelaban el tamaño aproximado del archivo).
- Tope del formato: **16 MiB** de plaintext por evidencia. Tope de producto para RF-06: **[PENDIENTE D-07]**; propuesta ≤10 MiB.
- Si RF-06 exigiera archivos mayores: formato v2 con fragmentos (`chunk` e índice autenticados en AAD). No se hace en v1.
- Se guarda `ArrayBuffer` cifrado, no `Blob` [PROPUESTA] (evita problemas históricos de Blobs en IndexedDB de Safari/iOS [SUPOSICIÓN, verificar en iPhone]). El `Blob` solo se reconstruye en memoria al mostrar y se revoca tras usar.
- Pico de memoria al cifrar ~3× el tamaño (security §5); medir en el dispositivo de referencia (AC-2.6).

### 2.4 `sealed_drafts` (RF-01, RF-16; solo si se aprueba D-01 opción C)
- `keyPath: 'id'`, sin índices. Estructura exacta en `encrypted-record-format.md` §11 (`SealedDraftV1`: `id`, `v`, `kid`, `epk` 65 B, `iv` 12 B, `ct`). Se escribe con la app bloqueada usando solo la llave pública de sello; se importa a `secure_records` (`kind='draft'`/`incident`) al desbloquear y se borra de aquí.
- Si D-01 no se aprueba, el almacén no se crea (la versión de IDB sigue siendo 1 hasta la primera publicación).

- **Límites propuestos** (RF-06 exige "formatos permitidos" y "límite de tamaño" pero NO los define):

| Concepto | Propuesta | Estado |
|---|---|---|
| Formatos | `image/jpeg`, `image/png`, `image/webp` | [PROPUESTA] |
| HEIC/HEIF (galería iPhone) | no permitido; se convierte a JPEG al seleccionar si el navegador lo hace; de lo contrario se rechaza con mensaje claro | [PENDIENTE] |
| Tamaño máximo por archivo | 10 MiB tras reducir/reencodificar en cliente | [PENDIENTE] valor |
| Evidencias por incidente | 20 | [PROPUESTA] |
| Reencodificación (quita EXIF/GPS) | sí, al adjuntar | [PROPUESTA] frontend/security |
| Enlaces | solo http/https, máx. 2048 caracteres | [PROPUESTA] |
| Tope total de almacenamiento propio | aviso a 80 % de `estimate().quota`; sin tope duro propio | [PROPUESTA] |

- **Transacciones y WebCrypto**: una transacción de IndexedDB se cierra sola si no hay solicitudes pendientes; el cifrado (WebCrypto) es asíncrono. **Cifrar TODO antes de abrir la transacción** `readwrite` y luego escribir el sobre en una transacción sobre `['secure_records']` (y, al importar un borrador sellado, `['secure_records','sealed_drafts']` en una sola transacción).
- Borrar una evidencia: se elimina su sobre. La referencia desde el incidente vive **dentro** del payload cifrado, así que quitarla del incidente exige descifrarlo (con la app desbloqueada).

## 3. Almacenes en claro (no requieren PIN) [SUPOSICIÓN del coordinador, evaluada]

Motivo de estar en claro: son accesibles sin PIN y no incluyen datos del incidente. **Observaciones/riesgos**:
1. Quien tenga el dispositivo desbloqueado y abra las herramientas de desarrollo podría ver qué lecciones leyó (revela interés en el tema). **Mitigación [PROPUESTA]**: claves de contenido **opacas** (`m1`, `m1-l2`) y no slugs como `ciberacoso-que-es`; `settings.install.variant` solo guarda la versión discreta (nombre neutro).
2. Nada del PIN-protegido depende de estos almacenes; si la hipótesis cambia (cifrarlos), bastaría moverlos a sobres.
3. Con `kind` en claro, `secure_records` ya revela "existe al menos un incidente"; se acepta.

### 3.1 `settings` (RF-33, RF-15, RF-08)
`keyPath: 'key'`. Registros únicos:
```ts
type SettingsRecord =
 | { key: 'prefs';   textScale: 0.875|1|1.125|1.25|1.5; theme: 'system'|'light'|'dark'; updatedAt: string }   // RF-33 (escalas: [PROPUESTA])
 | { key: 'install'; variant: 'default'|'calculator'|'notes'; chosenAt: string }                             // RF-15 (lista de variantes: [PENDIENTE])
 | { key: 'storage'; firstRunAt: string; persistRequestedAt?: string; persistGranted?: boolean;
     lastEstimate?: { usage: number; quota: number; at: string }; evictionNoticeAckAt?: string }            // RF-08
 | { key: 'sync';    lastSyncAt?: string; contentVersionHintAt?: string };                                   // RF-31
```
No se guardan tokens de sesión aquí (el esquema de tokens lo define backend/security; propuesta: access token en memoria y refresh en cookie `HttpOnly`).

### 3.2 `academy_progress` (RF-22)
`keyPath: 'lessonKey'`; índice `moduleKey`.
```ts
interface AcademyProgress {
  lessonKey: string; moduleKey: string;
  sectionsRead: string[];       // claves de sección vistas
  completedAt?: string;         // solo si se vieron TODAS las secciones (RF-22)
  updatedAt: string;
}
```
Avance por módulo = derivado en memoria (lecciones completas / lecciones del manifiesto).

### 3.3 `quiz_results` (RF-21)
`keyPath: 'moduleKey'`.
```ts
interface QuizResult {
  moduleKey: string; bestCorrect: number; bestTotal: number;
  bestScorePct: number;          // 0-100 entero, = round(100*bestCorrect/bestTotal)
  passed: boolean;               // frente a pass_threshold_pct del manifiesto ([PENDIENTE] valor)
  attempts: number; bestAt: string; lastAttemptAt: string; contentVersion: number;
}
```

### 3.4 `coin_ledger` (RF-25, RF-27, RNF-4) — solo-anexar
`keyPath: 'entryId'`; índices: `occurredAt` (no único), `uniq` (**único**, ver abajo).
```ts
interface CoinEntry {
  entryId: string;               // UUIDv4 generado en el cliente → idempotencia/fusión (RF-31)
  kind: 'earn_lesson_first'|'earn_lesson_repeat'|'earn_quiz_first'|'earn_quiz_repeat'|'spend_format';
  amount: number;                // >0 ingreso, <0 gasto (entero)
  refKey: string;                // lessonKey | moduleKey | formatKey
  occurredAt: string;
  uniq?: string;                 // `${kind}:${refKey}` SOLO para earn_*_first y spend_format; ausente en los demás
}
```
- **Solo-anexar en cliente** (IndexedDB no puede impedirlo): el repositorio usa únicamente `add()` (nunca `put()`/`delete()`), de modo que repetir un `entryId` lanza `ConstraintError` (idempotente).
- Truco de índice único **parcial**: los registros sin la propiedad `uniq` no entran al índice, así que `uniq` único garantiza "un solo `first` por lección/módulo" y "un solo gasto por formato" (RF-25, RF-26), igual que los índices parciales de PostgreSQL.
- **Saldo = suma de `amount`**, calculada con cursor; no se almacena. Topes (diario, por repetición): se validan en el repositorio con reglas del contenido; **cifras [PENDIENTE]**, RF-25 no las da. Día del tope: zona `America/Mexico_City` [SUPOSICIÓN]. Alterar el reloj del dispositivo puede burlar el tope diario local; el servidor lo valida por `received_at` (límite documentado en postgres-schema.md).
- El servidor refleja el mismo esquema (`coin_ledger`). Sincronizar = enviar todos los asientos (el servidor ignora duplicados) y recibir la unión; no hace falta marcar "sincronizado" (eso sería mutar el libro).

### 3.5 `unlocked_formats` (RF-26, RF-27)
`keyPath: 'formatKey'`.
```ts
interface UnlockedFormat { formatKey: string; ledgerEntryId: string; unlockedAt: string }
```
Escritura de desbloqueo = **una transacción** sobre `['coin_ledger','unlocked_formats']`: `add` del gasto + `add` del desbloqueo. Los formatos gratuitos (RF-12) no se registran: siempre disponibles. Verificar saldo ≥ 0 dentro de la misma transacción.

### 3.6 `content` (RF-36, RF-37, RNF-7)
`keyPath: 'key'`. Registros: `'active'` y `'pending'` (descarga completa antes de activar).
```ts
interface InstalledContent {
  key: 'active' | 'pending';
  version: number;               // = content_releases.version del servidor; 0 = paquete del repo/empaquetado
  schemaVersion: number;         // versión del esquema del manifiesto
  installedAt: string;
  sha256?: string;               // hex del manifiesto, si viene de release
  manifest: ContentManifest;
}
```
`ContentManifest` — **mismo esquema** en el paquete JSON del repo (Fases 1-6) y en `content_releases.manifest` (Fase 7) [PROPUESTA]; claves = columnas `key` de PostgreSQL. **Este bloque es el de la Fase 0: la sección 9.4 lo extiende con `guides`, `source` y `lastVerifiedAt`, y prevalece.**
```ts
interface ContentManifest {
  schemaVersion: number; version: number; generatedAt: string;
  modules: Array<{ key: string; title: string; summary?: string; position: number;
    passThresholdPct: number;                       // [PENDIENTE] valor
    lessons: Array<{ key: string; title: string; position: number; isBasic: boolean;
      sections: Array<{ key: string; title?: string; bodyMd: string; position: number }> }>;
    questions: Array<{ key: string; prompt: string; explanation?: string; position: number;
      options: Array<{ key: string; text: string; isCorrect: boolean; position: number }> }> }>;
  helpDirectory: Array<{ key: string; name: string; description?: string; phone?: string;
    smsNumber?: string; whatsappNumber?: string; webUrl?: string; availability?: string;
    lastVerifiedAt?: string; position: number }>;
  reportFormats: Array<{ key: string; name: string; description?: string; isFree: boolean;
    priceCoins?: number; isNeutral: boolean; presentation: Record<string, unknown>; position: number }>;
}
```
- El manifiesto contiene `isCorrect`: el quiz se corrige en cliente (RF-21 sin conexión). Aceptado; implica que las respuestas son visibles en el navegador.
- Instalación atómica: guardar `pending` → validar versión/esquema/hash → en una transacción copiar a `active` y borrar `pending`.
- El **baseline** (versión 0, empaquetado) va precacheado por el service worker en **Cache Storage** (RF-36); IndexedDB guarda solo versiones descargadas. El cliente usa `active` si existe y su `version` es mayor; si no, el baseline.
- Guías RF-03/RF-11 y FAQ RF-34 no están en RF-37; se asumen estáticas en el empaquetado [PENDIENTE confirmar]. **Fase 1:** las guías de RF-03 entran al manifiesto (sección 9.4). Las de RF-11 y la FAQ siguen sin definir.

## 4. Migraciones (`onupgradeneeded`)

1. Un solo `openDB('pwa-data', N, { upgrade(db, oldVersion, newVersion, tx) { … } })`; dentro, **`if (oldVersion < k) { …paso k… }`** en orden creciente; cada paso es idempotente y solo toca estructura (crear almacenes/índices, o transformar registros **en claro** con cursores).
2. **Nunca** migrar registros cifrados dentro de `upgrade` (no hay llave ni WebCrypto utilizable sin PIN). Se migran de forma perezosa por `v` del sobre al desbloquear (security define la función); `upgrade` solo puede añadir almacenes/índices.
3. Un error dentro de `upgrade` aborta la transacción de cambio de versión: la BD queda en la versión anterior (sin cambios parciales). La app muestra un error comprensible (RNF-9) y sigue operando en modo de solo ayuda estática.
4. Pestañas múltiples: manejar `blocked` y `db.onversionchange = () => { db.close(); aviso de recarga }` para no bloquear la actualización del service worker.
5. **Sin downgrade**: si `db.version` > versión que conoce el código, mostrar "actualiza la app"; no tocar datos.
6. Cada migración se documenta en un registro de cambios en este archivo (tabla `Versión → cambio`). v1 = esquema inicial descrito aquí.
7. Subir la versión de IndexedDB y `crypto_meta.schemaVersion` son decisiones separadas.

## 5. Cuotas, persistencia y desalojo (RF-08, RNF-6)

- Al primer guardado de datos sensibles (no al abrir la app, para no mostrar permisos asustadores): `navigator.storage.persist()`; guardar resultado en `settings.storage`. Pedir también `navigator.storage.estimate()` al abrir la pantalla de expediente y al adjuntar evidencia; aviso a 80 % de cuota.
- Riesgos [SUPOSICIÓN — verificar en dispositivos reales, no probado]: Chrome Android concede `persist()` según heurísticas (uso/instalación); Safari/iOS puede limpiar datos de sitios en pestañas sin uso por ~7 días, mientras que las PWA agregadas a la pantalla de inicio estarían exentas, y `persist()` tiene soporte desigual. Por eso la instalación (RF-35) también protege los datos.
- **Aviso obligatorio (RF-08)**: "limpiar los datos del navegador borra el registro". Contrato: se muestra (a) al guardar el primer incidente, (b) en Ajustes y en el aviso de privacidad (RF-19), (c) reforzado si `persistGranted !== true`. Recomienda exportar el PDF (RF-09) como respaldo.
- Detección de pérdida [PROPUESTA]: si `settings.storage.firstRunAt` existe en `localStorage`/cookie neutra pero la BD llega vacía, informar "los datos fueron borrados por el navegador"; no es fiable (el desalojo suele borrar ambos).
- Escritura que lanza `QuotaExceededError`: abortar la transacción completa, mostrar error comprensible.

## 6. "Borrar mis datos" (RF-18) — procedimiento exacto

**Alcance ambiguo [PENDIENTE]**: RF-18 dice "eliminar *todos* los registros guardados en el dispositivo". No aclara si incluye progreso de Academia, monedas y formatos desbloqueados. Lectura literal = sí (se asume por defecto); implicación: sin cuenta, esas monedas y formatos se pierden para siempre; con cuenta, se restauran desde el servidor al volver a iniciar sesión (RF-31). Opción [PROPUESTA] a decidir: dos acciones, "Borrar mi expediente" (solo almacenes cifrados) y "Borrar todo".

Requisito: doble confirmación, irreversible ([CONFIRMADO] RF-18). Pasos, en este orden (lo más sensible primero):

1. Doble confirmación y mensaje de que es irreversible; si hay cuenta, aclarar que el respaldo del servidor **no** se borra (eso es RF-32).
2. Notificar a otras pestañas (`BroadcastChannel` con nombre neutro) para que cierren sus conexiones; cerrar la propia (`db.close()`).
3. `indexedDB.deleteDatabase('pwa-data')`; esperar `success`; si `blocked`, reintentar tras cerrar conexiones y avisar si persiste. Esto elimina los 9 almacenes (cifrados y en claro) y `crypto_meta`.
4. `localStorage.clear()` y `sessionStorage.clear()` (cualquier clave auxiliar neutra, p. ej. sentinela de `firstRunAt`).
5. Cache Storage: `caches.keys()` → `caches.delete()` de todo caché con **datos derivados de la usuaria**, y de toda la caché de ejecución (runtime). *Modo por defecto [PROPUESTA] (A)*: conservar el precaché versionado del shell y del contenido base (sin datos personales) para que **la ayuda siga funcionando sin conexión** (RF-36/RNF-7). *Modo total (B)*: borrar todos los cachés.
6. Service worker: modo A: **se mantiene registrado**; modo B: `registration.unregister()` y, si hay suscripción push (RF-17), `pushManager.getSubscription()?.unsubscribe()` antes. (En A también conviene `unsubscribe()` de push si la usuaria lo pide.) En modo B la app deja de funcionar sin conexión hasta una nueva visita en línea: **riesgo directo para RNF-7**; por eso A es la recomendación y B queda como opción de "borrado total" [PENDIENTE decisión].
7. Si hay sesión de cuenta: llamar al cierre de sesión si hay conexión (cookie `HttpOnly`, no borrable desde JS) y descartar el access token en memoria.
8. Volver a abrir la BD vacía (se recrea en versión actual), verificar que `crypto_meta` y `secure_records` están vacíos y mostrar confirmación (RF-18: "mensaje de confirmación"); navegar a pantalla neutra/inicio.

**Sobrevive siempre** (la PWA no puede borrarlo): archivos PDF ya exportados/descargados o compartidos; mensajes enviados por WhatsApp/SMS (RF-14); historial del navegador; el ícono de instalación y el permiso de notificaciones (se revocan solo desde el sistema); datos del servidor (cuenta, respaldo); en modo A, el código y contenido base en caché; copias del sistema operativo (portapapeles, capturas, respaldos del teléfono). La pantalla de RF-18 debe decirlo en lenguaje sencillo.

**No sobrevive**: incidentes, evidencias, contactos, borradores, metadatos cifrados y PIN, preferencias (RF-33), versión discreta registrada, progreso, resultados de quiz, monedas e historial, formatos desbloqueados, contenido descargado (`content`), sentinelas locales.

> Limitación honesta: "eliminar" en IndexedDB es borrado lógico del navegador; no hay garantía de sobrescritura física del almacenamiento. El cifrado (RNF-1) es la defensa de fondo; borrar la `crypto_meta` (llave envuelta) hace inservibles los restos. Que security confirme que el orden de pasos 3-4 es adecuado.

## 7. Tabla de versiones

| Versión IDB | Estado | Cambio |
|---|---|---|
| 1 | Implementada (Fase 1) | Crea `crypto_meta` (`keyPath: 'id'`) y `content` (`keyPath: 'key'`), sin índices |
| 2 | Implementada (Fase 2, 2026-11-17) | Crea `secure_records` (`keyPath: 'id'`, único índice `kind`, no único) y `settings` (`keyPath: 'key'`, sin índices). Ver sección 10 |
| 3 | Implementada (Fase 4, 2026-11-18) | Crea `academy_progress` (`keyPath: 'lessonKey'`, índice `moduleKey` no único) y `quiz_results` (`keyPath: 'moduleKey'`, sin índices). Ver sección 11 |
| 4 | Implementada (Fase 5, 2026-11-18) | Crea `coin_ledger` (`keyPath: 'entryId'`, índices únicos `seq` y `uniq`) y `unlocked_formats` (`keyPath: 'formatKey'`). Ver sección 12 |
| k > 4 | Sin asignar | Un paso por cada grupo de almacenes que se agregue (sección 9.1). El número se asigna al implementarlo |

Historial: en la Fase 0 esta tabla decía "1 = esquema inicial con los 9 almacenes". Esa versión nunca se ejecutó y la sustituye la fila de arriba.

## 8. Puntos para security / backend

- **security**: **[RESUELTO]** security fijó el sobre (`id`, `kind`, `v`, `kid`, `iv`, `ct`), la AAD, el relleno interno y `crypto_meta`; sin fragmentos en v1.
- **backend**: `entry_id` de cliente en `/sync` con idempotencia; claves de contenido iguales a `key` de PostgreSQL; manifiesto = `content_releases.manifest`.
- **coordinador/producto**: alcance RF-18, nombre de BD neutro vs marca, mínimo de contactos (RF-13), valores de límites de evidencia, política de borrado modo A/B.

## 9. Fase 1: versión 1 de la base de datos

Requisitos: RF-16, RF-36, RF-02, RF-03, RNF-7. Fuente de decisiones: `docs/architecture/fase-1-decisiones.md`, que prevalece. Código: `apps/web/src/core/storage/`.

Estado de verificación: probado con `fake-indexeddb` sobre Node. **No se ha ejecutado en un navegador real.**

### 9.1 Qué almacenes crea la versión 1

| Almacén | ¿En v1? | Motivo | Cuándo se agrega |
|---|---|---|---|
| `crypto_meta` | **Sí** | RF-16: alta del PIN, desbloqueo y conteo de intentos | Ya existe |
| `content` | **Sí** | RF-02 ("actualizables"), RF-36, RNF-7 y AC-1.10: instalar un paquete de forma atómica y conservar el anterior si algo falla | Ya existe |
| `secure_records` | No | En la Fase 1 no se lee ni se escribe: no hay registros | Fase 2 (RF-05, RF-06), Fase 3 (RF-13) |
| `sealed_drafts` | No | Decisión cerrada: la opción C se decide en la Fase 2. La hora vive solo en memoria | Fase 2, solo si se aprueba la opción C |
| `settings` | No | Sin consumidor: el tema sigue a `prefers-color-scheme`, y RF-08, RF-15 y RF-33 llegan después | Fase 2 (RF-08, RF-15) |
| `academy_progress`, `quiz_results` | No | La Academia llega en la Fase 4 | Fase 4 |
| `coin_ledger`, `unlocked_formats` | No | Las monedas llegan en la Fase 5 | Fase 5 |

Por qué no se crean los 9 desde ahora, aunque vacíos no ocupen casi nada:

- Sus nombres se verían en las herramientas del navegador sin aportar nada.
- Sus índices se fijarían antes de que exista el código que los usa, y cambiarlos después ya sería una migración.
- Agregar un almacén es barato y seguro (sección 9.2), así que no hay nada que ganar adelantándose.

`content` existe aunque el contenido base viva en el build y en Cache Storage (sección 3.6). Si en la Fase 1 no se activa un canal de descarga, este almacén se queda vacío, y la app funciona igual con la línea base.

### 9.2 Cómo se agregan los demás sin romper instalaciones

Cada grupo de almacenes es un paso nuevo en `migrations.ts`, después del último:

```ts
// k = versión nueva. Por ejemplo, si se aprueba la opción C:
if (oldVersion < k) {
  ensureStore(db, 'sealed_drafts', { keyPath: 'id' });
}
```

Además hay que subir `DB_VERSION` en `db.ts`, agregar el almacén a `DataDbSchema` en `types.ts` y registrar `k` en la sección 7.

`sealed_drafts` no migra datos ni toca otros almacenes: es un almacén nuevo sin dependencias. `crypto_meta.seal` ya existe y vale `null`. La prueba `migrations.test.ts` simula este paso y comprueba que `crypto_meta` y `content` quedan idénticos, y que una instalación nueva y una actualizada llegan a la misma estructura.

Reglas:

1. **Un paso que ya corrió en algún navegador no se edita.** Eso incluye localhost y entornos de prueba. Quien ya esté en la versión 1 no volvería a ejecutar el paso, y el almacén nuevo no existiría (`NotFoundError` al abrir la transacción). `fase-1-decisiones.md` permite seguir en la versión 1 hasta la primera publicación; quien use esa opción debe borrar la BD en cada navegador donde ya corrió. [PROPUESTA]: subir la versión siempre.
2. **Código que toque un almacén opcional comprueba que exista.** Los pasos de borrado de la sección 6 y de `encrypted-record-format.md` §8.6 nombran almacenes que hoy no existen. `deleteDatabase` no tiene ese problema; vaciar `secure_records` o `sealed_drafts` por nombre sí lo tendría.
3. Sin downgrade: abrir una BD más nueva que el código produce `VersionError`, que se informa como `version-too-new`. No se toca ningún dato.
4. Si un paso falla, la transacción se aborta (`migration-failed`) y la BD queda en la versión anterior.
5. `onversionchange` cierra la conexión y avisa, sin recargar: recargar podría interrumpir un flujo de ayuda (ADR-003 §2). `blocked` avisa, y la apertura queda pendiente hasta que la otra pestaña cierre.
6. **La ayuda no espera a IndexedDB.** La apertura puede fallar o quedar pendiente. La interfaz pinta primero la línea base del build (RNF-7).

### 9.3 `crypto_meta`

La estructura es la de `encrypted-record-format.md` §7. Prevalece sobre la sección 2.1 de este documento: el campo es `schema`, no `schemaVersion`, y `lockout.locked_until`, no `lockedUntil`. Se guarda por clonación estructurada porque `dk` es un `CryptoKey`.

Valores fijos en la Fase 1, que el repositorio exige al escribir: `seal = null`, `recovery = null`, `policy.lock_scope = 'data'`. Rechaza también cualquier campo que no esté en §7 (por ejemplo, una longitud del PIN), un `dk` extraíble y una envoltura con un tamaño distinto de 48 o 76 bytes.

| Operación | Comportamiento |
|---|---|
| `read()` | `undefined` = sin inicializar. Un error de lectura o un registro dañado **rechaza**: nunca se confunde con "no hay PIN" |
| `create(record)` | Una transacción. Si ya existe, rechaza con `crypto-meta-exists` y no sobrescribe: perder una envoltura deja inservibles los datos |
| `replace(record)` | Una transacción. Conserva siempre el `lockout` vigente, aunque `record` se haya calculado antes de otro intento |
| `updateLockout(next)` | Solo `lockout`, en su propia transacción. `next` recibe el valor vigente dentro de ella |

Contrato de `updateLockout` para `core/lock` (§8.2.2):

- Resuelve **solo cuando la transacción quedó confirmada**, con `durability: 'strict'`. Primero se espera esta promesa y después se deriva la llave.
- **Si rechaza, el intento no quedó contado y no se debe derivar.** Falla cerrado.
- `next` debe ser síncrona y pura. Leer dentro de la transacción impide que dos pestañas pierdan intentos. Una función asíncrona se rechaza.
- La política (`f(fails)`, tabla de D-02, reloj retrocedido) la aporta `core/lock`. Este módulo no la conoce.

Si el navegador no puede clonar el `CryptoKey`, `create` rechaza con `not-cloneable`, y `core/crypto` puede reintentar con `layers = 1` y `dk = null` (§3, regla 4).

No hay operación de borrado: RF-18 llega en la Fase 2.

### 9.4 `content`: extensión de `ContentManifest`

Cierra el hueco de la sección 3.6: las guías no tenían lugar y el directorio no tenía fuente. El resto del manifiesto no cambia. `modules` y `reportFormats` siguen en el esquema, vacíos en esta fase.

```ts
interface ContentManifest {
  schemaVersion: number;              // 1
  version: number;                    // entero creciente, 1 o mayor
  generatedAt: string;                // ISO-8601 UTC: cuándo se generó el paquete
  modules: ContentModule[];           // igual que en 3.6; vacío en la Fase 1
  guides: Guide[];                    // NUEVO. Al menos 1
  helpDirectory: HelpDirectoryEntry[]; // al menos 1
  reportFormats: ReportFormat[];      // igual que en 3.6; vacío en la Fase 1
}

interface Guide {                     // RF-03; fase-1-pantallas.md §8.2
  key: string;                        // opaca: 'g1', nunca 'amenazas'
  title: string;
  description: string;
  intro?: string;
  steps: Array<{ verb: string; detail: string }>; // el orden es el del arreglo; al menos 1
  note?: string;
  reviewStatus: 'pending' | 'reviewed';
  reviewedAt: string | null;          // AAAA-MM-DD; null mientras esté 'pending'
  position: number;
}

interface HelpDirectoryEntry {        // RF-02; fase-1-pantallas.md §9.4
  key: string;
  name: string;
  description?: string;
  phone?: string;                     // tal como se muestra: '55 5533 5533'
  smsNumber?: string;
  whatsappNumber?: string;
  webUrl?: string;                    // solo http o https
  availability?: string;
  source: string | null;              // NUEVO. null = sin verificar
  lastVerifiedAt: string | null;      // antes opcional. null = sin verificar
  position: number;
}
```

Reglas, que aplica `collectManifestIssues` al guardar y al leer:

| Regla | Motivo |
|---|---|
| `source` y `lastVerifiedAt` son obligatorios y **ambos nulos o ambos con valor** | D-18: "sin verificar" se declara. Un campo ausente no equivale a nulo |
| `reviewStatus: 'pending'` exige `reviewedAt: null`; `'reviewed'` exige fecha | D-18: nada se marca como revisado sin revisión |
| `smsNumber` o `whatsappNumber` exigen `source` | D-18: "Escribir" solo aparece con un canal de fuente documentada |
| Cada línea tiene al menos un canal | Misma regla que `content_help_contact` en PostgreSQL |
| `guides` y `helpDirectory` no pueden estar vacíos | Un paquete así dejaría sin ayuda a quien lo instale |
| Claves con la forma `^[a-z0-9][a-z0-9_-]{0,63}$`, sin repetir; posiciones sin repetir | Misma forma que PostgreSQL |

Lo que el código **no puede** comprobar: que una fuente o una fecha sean ciertas. El PDF de requisitos no cuenta como fuente de verificación: esos teléfonos llevan `source: null` y `lastVerifiedAt: null` hasta la revisión humana de D-18.

Otras decisiones:

- **Fechas de calendario.** `lastVerifiedAt` y `reviewedAt` usan `AAAA-MM-DD`, no la marca UTC de la sección 1. Una verificación es un día, igual que `last_verified_at date` en PostgreSQL. Pasar por UTC podría mostrar el día anterior en México.
- **`phone` se guarda como se muestra.** `tel:` se arma quitando todo lo que no sea dígito o `+`.
- **Rutas.** `/#/a2/N` corresponde a la guía con `position = N`. La clave no aparece en la ruta.
- **Compatibilidad.** Agregar `guides` y volver obligatorios `source` y `lastVerifiedAt` no rompe nada: aún no existe ningún paquete publicado, y `schemaVersion` sigue en 1. Después de publicar, un cambio incompatible sube `schemaVersion`. `modules` y `reportFormats` se exigen solo como arreglos, para que este código ignore lo que aún no entiende.

**Instalación:**

| Paso | Quién | Qué pasa si falla |
|---|---|---|
| 1. Descargar y verificar hash y firma sobre los bytes recibidos | `core/content` | No se guarda nada |
| 2. `savePending({ manifest, sha256 })` | Repositorio. Valida forma y versión. No toca `active` | `content-invalid` o `content-schema-unsupported`. `active` sigue igual |
| 3. `activatePending({ version, sha256 })` | Repositorio. En **una sola transacción** comprueba que `pending` es el paquete verificado y más nuevo que `active`, lo copia a `active` y borra `pending` | La transacción se aborta. `active` y `pending` siguen igual |

`readActive()` devuelve `undefined` si no hay paquete o si está dañado, y entonces se usa la línea base. Un registro dañado no se borra.

**Línea base y número de versión [PROPUESTA, decide `core/content`]:** la sección 3.6 dice "0 = paquete del repo" y "se usa `active` si su `version` es mayor". Si la línea base vale siempre 0, un teléfono corregido en un despliegue quedaría oculto para siempre por un `active` anterior ya descargado. La línea base debe usar el mismo contador creciente que los paquetes, y se elige siempre el número mayor. En IndexedDB solo se aceptan versiones de 1 o mayores.

### 9.5 Divergencias detectadas (sin corregir)

`postgres-schema.sql` y `openapi.yaml` no se modificaron. No bloquean la Fase 1, que no tiene backend, pero deben resolverse antes de conectar un canal de descarga o de la Fase 7.

| # | Dónde | Divergencia |
|---|---|---|
| 1 | `openapi.yaml` `ContentManifest`, `postgres-schema.sql` `content_releases`, ADR-003 §3 y §4 | Hay dos modelos. OpenAPI y ADR-003 §3 describen un **índice** de archivos con hash (`schema_version`, `content_version`, `resources`). Este documento y el comentario del SQL describen un **documento único**. ADR-003 §4 dice que ambos son el mismo manifiesto |
| 2 | `openapi.yaml` `resources.key` | El enum (`modules`, `lessons`, `quiz-questions`, `directory`, `formats`) no incluye guías |
| 3 | `openapi.yaml` `DirectoryEntry` | Exige `verified_at` y `source_url` no nulos, lo que contradice D-18. Además usa `id`, `order` y `channels[]`, frente a `key`, `position` y campos por canal |
| 4 | `postgres-schema.sql` `content_help_entries` | No tiene columna para la fuente. El panel de la Fase 7 no podría publicarla |
| 5 | `postgres-schema.sql`, comentario de la sección de contenido | Dice que las guías son estáticas y no hay tabla para ellas ni para su revisión, pero `content_releases.manifest` ahora debe llevarlas |
| 6 | `postgres-schema.sql` frente a `openapi.yaml` | Forma de las claves distinta: `^[a-z0-9][a-z0-9_-]{0,63}$` y `^[a-z0-9][a-z0-9-]{1,62}$`. Las claves `g1` y `h1` cumplen ambas |
| 7 | ADR-003 §3 frente a `fase-1-pantallas.md` | ADR-003 pide mostrar "Actualizado el \<fecha\>" en cada guía y línea. La interfaz muestra solo revisión y verificación, y por eso el manifiesto no tiene ese campo |
| 8 | `fase-1-pantallas.md` §6.2, §6.3 y §7.2 | Los pasos de `/#/a1` y la lista de `/#/a5` están marcados como [BORRADOR] con marca de contenido, pero no tienen lugar en el manifiesto: `/#/a1` no tiene `detail`. Hoy irían en el código, y su marca también |

## 10. Fase 2: versión 2 de la base de datos

Requisitos: RF-05, RF-06, RF-07, RF-08, RNF-1 y AC-2.11. Decisiones: `fase-2-decisiones.md` (D-07, D-09, D-10), que prevalece.

**Estado de verificación:**
- Probado con `fake-indexeddb` sobre Node y WebCrypto real.
- La apertura y la migración a v2 corrieron en Microsoft Edge real durante la auditoría de axe, que recorre el flujo del PIN.
- Guardado, lectura y borrado de incidentes y evidencias: probados en Microsoft Edge real (emulación móvil) con `e2e/record.e2e.ts`. Esa prueba incluye el escaneo del IndexedDB real para AC-2.2. **No probado** en Safari iOS ni en Chrome Android.

### 10.1 Qué cambia

| Almacén | Contenido | Código |
|---|---|---|
| `secure_records` | Sobres v1 de `encrypted-record-format.md` §4: solo `id`, `kind`, `v`, `kid`, `iv` y `ct`. El repositorio rechaza cualquier otro campo, al escribir y al leer | `core/storage/secure-records-repository.ts` |
| `settings` | Solo el registro `storage` (`persistRequested`, `persistGranted`). **Sin fechas:** la revisión de seguridad de la Fase 2 (hallazgo 3) sustituyó `firstRunAt` y `persistRequestedAt` de la sección 3.1, que revelaban cuándo se empezó a usar el expediente. La detección de pérdida de la sección 5, que usaba `firstRunAt`, queda sin implementar | `core/storage/settings-repository.ts` |

- **Migración:** la v1 no se editó. `runMigrations(db, oldVersion, targetVersion)` agrega el paso 2.
- **Prueba de la migración:** `migrations.test.ts` crea la v1 exactamente como la dejó la Fase 1, la actualiza y comprueba que `crypto_meta` y `content` siguen intactos.

### 10.2 Cargas útiles (dentro del `ct`)

Prevalecen sobre la sección 2.2. Las define `core/records/vault.ts`.

**`incident`:**
```
{ s: 1, occurredAt, description, platform?, aggressor?: { username?, link? },
  createdAt, updatedAt, evidenceIds: string[] }
```

**`evidence`:** `u32be(len(meta)) ‖ meta ‖ bytes`, donde `meta` es:
```
{ s: 1, incidentId, type: 'image'|'link', addedAt, mime?, sizeBytes?, sha256?, name?, url? }
```

**Por qué el incidente guarda `evidenceIds`:**
- La línea de tiempo y el borrado en cascada no necesitan descifrar evidencias (descifrado bajo demanda, aprobado).
- Agregar o quitar una evidencia vuelve a cifrar el incidente, en la misma transacción que la evidencia.

**`contact` (Fase 3, RF-13, C-12):** lo define `core/records/contacts.ts`. Sin cambio de esquema: usa el mismo almacén `secure_records` con `kind: 'contact'`.
```
{ s: 1, name, phone /* E.164; 10 dígitos → +52 */, createdAt, updatedAt }
```
- Tope de 3, comprobado con el índice `kind`. El número de contactos ya era una fuga aceptada (§2.2).
- Los datos personales de la denuncia (RF-10, C-29) **no** se guardan en ningún almacén.

### 10.3 Reglas

| Regla | Valor |
|---|---|
| Formatos (D-07) | JPEG, PNG y WebP, por la firma de los bytes. HEIC, GIF, audio, video y lo desconocido se rechazan |
| Tamaño (D-07) | Hasta 5 242 880 bytes por imagen. Sin recomprimir |
| Enlaces | Solo `http` y `https`, hasta 2048 caracteres |
| Evidencias por incidente | 20 **[PROPUESTA]** |
| Descripción | Obligatoria, hasta 10 000 caracteres **[PROPUESTA]**. JSON del incidente ≤ 256 KiB |
| Escrituras | Todo se cifra antes de abrir la transacción. Incidente y evidencias se escriben en una sola transacción. En una pestaña, las escrituras van en serie |
| Bloqueo | Sin DEK no hay operación. Si la sesión se bloquea a mitad, no se escribe ni se devuelve nada |
| Persistencia (AC-2.11) | `navigator.storage.persist()` se llama al primer guardado y una sola vez. Después solo `persisted()`. Nunca hace fallar el guardado |

### 10.4 Pendiente

- **Rotación de la DEK y `enc_count` (contrato §6 y §8.5):** no implementados. El contador no se incrementa todavía. El umbral de 2^22 cifrados está lejos del uso real, pero el conteo debe agregarse antes de publicar.
- **Escrituras desde dos pestañas a la vez sobre el mismo incidente:** la cola es por pestaña, así que una actualización podría perderse.
- **RF-18 (borrar todo, D-09 modo A):** implementado en `core/storage/wipe.ts`. Sigue el orden de la sección 6 y del contrato §8.6:
  1. bloquear;
  2. eliminar `crypto_meta` en una transacción propia;
  3. vaciar los demás almacenes;
  4. `deleteDatabase`;
  5. vaciar `localStorage` y `sessionStorage`;
  6. borrar las cachés que no son el precaché;
  7. verificar con `indexedDB.databases()`.

  Si otra pestaña retiene la base (más de 5 s), el borrado criptográfico ya ocurrió y la pantalla lo informa como incompleto. No hay `BroadcastChannel`: las demás pestañas cierran su conexión con `versionchange`.

## 11. Fase 4: versión 3 de la base de datos (Academia)

Requisitos: RF-21, RF-22. Código: `apps/web/src/core/storage/academy-repository.ts`, paso 3 de `migrations.ts`.

**Cambio frente a §3.2 y §3.3 (decisión del coordinador, revisable):** los registros **no llevan fechas**. El contrato proponía `completedAt`, `updatedAt`, `bestAt` y `lastAttemptAt`; en claro dirían cuándo se estudió cada tema, el mismo riesgo que llevó a quitar las fechas de `settings` (hallazgo 3 de la revisión de la Fase 2). Si el respaldo de la Fase 6 necesita una fecha, se pone al sincronizar.

```ts
interface AcademyProgress { lessonKey: string; moduleKey: string; sectionsRead: string[]; completed: boolean }
interface QuizResult {
  moduleKey: string; bestCorrect: number; bestTotal: number; bestScorePct: number;
  passed: boolean; attempts: number; contentVersion: number;
}
```

- `completed` es `true` solo cuando `sectionsRead` contiene todas las secciones de la lección según el contenido; una vez leída, queda leída.
- `passed` se mantiene `true` una vez aprobado; `best*` guarda el mejor intento; `attempts` cuenta todos (D-13: reintentos ilimitados).
- Cada escritura es leer y escribir en una sola transacción `readwrite`.
- Claves opacas (`m1`, `m1-l2`, `s1`): lo guardado no revela el tema.
- Las respuestas del verificador de perfiles (RF-23) **no** se guardan en ningún almacén.
- "Borrar mis datos" (RF-18) los elimina con el resto de la base.

Estado de verificación: probado con `fake-indexeddb` (migración 2 → 3 con datos, instalación nueva igual a la actualizada) y en Edge real (e2e de la Fase 4).

## 12. Fase 5: versión 4 de la base de datos (monedas)

Requisitos: RF-25, RF-26, RF-27, RNF-4. Decisiones: `fase-5-decisiones.md` (D-13). Código: `apps/web/src/core/storage/coin-ledger.ts`, reglas en `apps/web/src/core/coins/`.

```ts
interface CoinEntry {
  entryId: string;   // UUIDv4 del cliente
  seq: number;       // 1, 2, 3… sin huecos (índice único)
  kind: 'earn_lesson_first' | 'earn_lesson_repeat' | 'earn_quiz_first' | 'earn_quiz_repeat' | 'spend_format';
  amount: number;    // > 0 ganar, < 0 gastar
  refKey: string;    // m1-l1 | m1 | f1
  occurredOn: string; // AAAA-MM-DD en America/Mexico_City (sin hora)
  prevHash: string;  // hash del asiento anterior; el primero usa 64 ceros
  hash: string;      // SHA-256 hex de [1, seq, entryId, kind, amount, refKey, occurredOn, prevHash]
  uniq?: string;     // `${kind}:${refKey}` solo en earn_*_first y spend_format (índice único parcial)
}
interface UnlockedFormat { formatKey: string; ledgerEntryId: string }
```

**Cambios frente a §3.4 y §3.5:** `occurredOn` (solo el día) en lugar de `occurredAt`; `seq`, `prevHash` y `hash` nuevos (cadena, AC-5.3); `unlockedAt` no existe (el día está en el asiento de gasto).

**Escritura:** el hash se calcula con WebCrypto antes de abrir la transacción; dentro de ella se comprueba que el último `seq` no cambió (si otra pestaña escribió, se reintenta). El repositorio solo usa `add()`. Gasto + desbloqueo van en una sola transacción sobre los dos almacenes.

**Límite honesto (C-07):** la cadena no tiene clave secreta. Detecta cambios hechos a mano sin recalcular las huellas, pero alguien que conozca el formato puede rehacer una cadena entera. La validación fuerte es la del servidor con cuenta (Fase 6).

Estado de verificación: `fake-indexeddb` (reglas, tope diario con días simulados, carreras entre pestañas, 7 tipos de alteración, migración 3 → 4) y Edge real (e2e de la Fase 5).
