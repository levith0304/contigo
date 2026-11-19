# Revisión de seguridad: Fase 2

> **Fecha:** 2026-11-17.
> **Quién la hizo:** el coordinador, sin agentes, por instrucción del responsable. No es una auditoría externa ni una prueba de penetración.
> **Base:** `threat-model.md`, `encrypted-record-format.md`, `indexeddb-schema.md` y ADR-002 a ADR-004.

## Alcance

Código nuevo o cambiado en la Fase 2:

| Área | Archivos |
|---|---|
| Sobre cifrado | `core/crypto/record.ts` |
| Expediente | `core/records/` |
| Almacenamiento | `core/storage/` (v2, sobres, `settings`, borrado) |
| Autobloqueo | `core/lock/auto-lock.ts` (ventana de 120 s) |
| PDF | `core/export/`, `services/pdf-images.ts` |
| Instalación | `services/install.ts` |
| Pantallas | `features/record/`, `features/settings/`, `features/privacy/`, `features/pin/ForgotPin.tsx` |
| Cabeceras | CSP `img-src 'self' blob:` |

## Método

1. **Búsqueda de patrones de riesgo:** `innerHTML`, `dangerouslySetInnerHTML`, `eval`, `new Function`, `window.open`, `target="_blank"`, `console.*`, quién importa la llave de sesión, llamadas de red y acciones en el PDF. **Resultado:** ninguno en el código de la app.
2. **Lectura del código** contra el modelo de amenazas: datos en claro, memoria tras bloquear, entradas no confiables, varias pestañas y CSP.
3. **Correcciones** con su prueba. En el hallazgo 1 se comprobó que la prueba falla sin la corrección.

## Hallazgos

| # | Severidad | Hallazgo | Estado |
|---|---|---|---|
| 1 | **Media** | Salir y "Borrar mis datos" solo cerraban la pestaña actual. Otra pestaña desbloqueada conservaba la llave y seguía mostrando registros descifrados. Tras un borrado, además, podía escribir registros con una llave ya destruida. `indexeddb-schema.md` §6, paso 2, lo preveía y no se había implementado | **Corregido** |
| 2 | Baja | El formulario leía el archivo completo antes de comprobar su tamaño. Un video de varios GB podía agotar la memoria y cerrar la pestaña, con lo escrito | **Corregido** |
| 3 | Baja | `settings.storage` guardaba en claro la fecha y hora del primer guardado (`firstRunAt`, `persistRequestedAt`). Quien copiara la base sabría cuándo empezó a usarse el expediente. Nada usaba esos valores | **Corregido** |
| 4 | Baja | Tras guardar, el formulario conservaba en memoria el texto y los bytes originales de las fotos hasta salir de la pantalla | **Corregido** |

**Cómo se corrigió cada uno:**
1. **Pestañas:** `shell/other-tabs.ts` abre un `BroadcastChannel` de nombre neutro (`p.s`), con solo dos mensajes posibles. Salir avisa `exit` y las demás pestañas también salen. Borrar avisa `lock` antes de empezar y las demás sueltan la llave.
2. **Tamaño del archivo:** se comprueba `file.size` antes de `arrayBuffer()`.
3. **Fechas en `settings`:** se sustituyeron por indicadores (`persistRequested`, `persistGranted`).
4. **Memoria del formulario:** al guardar se vacían los campos y se ponen a cero los bytes de las fotos.

**Evidencia de las correcciones:**
- **Hallazgo 1:** `e2e/tabs.e2e.ts`. Con el oyente desactivado fallan las 2 pruebas; con la corrección pasan las 4 (claro y oscuro).
- **Hallazgo 2:** el e2e existente de una imagen de 5 MiB + 1 B sigue pasando por el camino nuevo. **No** hay una prueba con un archivo de varios GB.
- **Hallazgo 3:** `vault.test.ts` comprueba que el registro es exactamente `{ key, persistRequested, persistGranted }`.
- **Hallazgo 4:** solo se verificó revisando el código. La memoria de JavaScript no se puede inspeccionar desde las pruebas.

## Revisado sin hallazgos

| Área | Qué se comprobó |
|---|---|
| Sobre cifrado | Coincide byte a byte con el vector del contrato. IV nuevo en cada cifrado. AAD `id\|kind\|v\|kid`. Relleno verificado. Ocho tipos de alteración rechazados |
| Datos en claro en `secure_records` | Solo `id`, `kind`, `v`, `kid`, `iv` y `ct`. El repositorio rechaza cualquier otro campo, al escribir y al leer. Escaneo de toda la base con 0 coincidencias, en Node y en Edge |
| Bloqueo durante una operación | Si la llave cambia o se suelta, no se escribe ni se devuelve nada. URL `blob:` revocadas al bloquear. Las vistas se desmontan |
| Entradas no confiables | Formato detectado por la firma de los bytes. Enlaces solo `http`/`https`, mostrados como texto, nunca como enlace. React escapa todo el texto |
| PDF | Cadenas escapadas: `\`, paréntesis y controles. Sin acciones (`/URI`, `/JavaScript`), sin cifrado (D-10), título neutro. Imágenes reconvertidas sin EXIF |
| Red | El código de la app no hace llamadas. `connect-src 'self'`. Exportar funciona sin conexión |
| CSP | `blob:` solo en `img-src` y solo en la app. Trusted Types sigue activo. El fragmento del PDF se carga con `import()`, que no es un sumidero de Trusted Types |
| Errores | Los mensajes no incluyen nada de lo que escribió la usuaria |
| Llave de sesión | `sessionInternals` solo lo importan `services/`. Ningún componente toca la llave |

## Riesgos que siguen abiertos

| Riesgo | Por qué sigue | Recomendación |
|---|---|---|
| Borrar todo sin PIN desde "Olvidé mi PIN" | Decisión del responsable (`fase-2-decisiones.md`) | Que RF-19 lo diga (ya lo dice) |
| `enc_count` y rotación de la DEK no implementados | Contrato §6 y §8.5 | Implementarlos antes de publicar. El umbral está lejos del uso real |
| Dos pestañas que escriben en el mismo incidente a la vez | La cola de escrituras es por pestaña | Bajo impacto. Se puede bloquear la escritura con Web Locks si hace falta |
| La memoria de JavaScript no se puede borrar de forma garantizada | Límite de la plataforma (contrato §3.1) | Ya se hace lo posible: se ponen a cero los bytes y se sueltan las referencias |
| PIN corto frente a una copia de la base | `threat-model.md` §4 | Frase de paso opcional. RF-19 lo explica |
| El ícono del modo visible se ve en Ajustes en modo calculadora | Hace falta para elegir | Aceptable: Ajustes es una pantalla secundaria |
| PDF generado y blob en memoria hasta que actúe el recolector de basura | Límite de la plataforma | La URL se revoca al salir y al bloquear |

## Lo que esta revisión no cubre

- Pruebas en teléfonos reales: memoria, cámara, instalación y persistencia.
- Una auditoría externa o una prueba de penetración.
- Las dependencias de terceros más allá de su lista. Las de producción siguen siendo `idb`, `react` y `react-dom`; esta fase no agregó ninguna.
- La revisión jurídica (C-24).
