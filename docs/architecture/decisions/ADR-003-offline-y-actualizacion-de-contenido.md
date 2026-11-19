# ADR-003 — Estrategia offline y actualización de contenido

- **Estado:** Propuesto
- **Fecha:** 2026-11-06
- **Autor:** tech-lead (coordinación)
- **Requisitos relacionados:** RF-02, RF-03, RF-11, RF-12, RF-20, RF-34, RF-36, RF-37, RNF-6, RNF-7

## Contexto

- RF-36/RNF-7: guías, directorio, formatos gratuitos y "lecciones básicas" disponibles sin internet, mediante service worker. Verificador de enlaces, cuenta y pagos requieren conexión.
- RF-02 y RF-11 exigen información **actualizable** y **actualizada**; RF-37 (panel de administración) llega en la Fase 7 (**C-09**).
- Un teléfono de ayuda alterado o desactualizado es un riesgo real para una persona en peligro. La integridad del contenido importa tanto como su disponibilidad.
- iOS no tiene Background Sync (firt.dev, **[CONFIRMADO]** fuente secundaria): no se puede depender de colas de sincronización en segundo plano.

## Decisión (propuesta)

### 1. Capas de caché del service worker

| Capa | Contenido | Estrategia |
|---|---|---|
| Precaché (instalación) | Shell de la app, Bloque I completo (RF-01 a 04), directorio, guías de RF-03/RF-11, formatos gratuitos (RF-12), FAQ (RF-34), aviso de privacidad (RF-19) | Precaché versionado; **línea base incluida en el propio build**, de modo que funciona sin red tras la primera carga |
| Bajo demanda | Lecciones de la Academia (RF-20) | Se guardan al abrirlas; botón explícito "Descargar para usar sin conexión" |
| "Lecciones básicas" (RF-36) | Conjunto por definir (**D-16**) | Precaché, con presupuesto de tamaño **[PROPUESTA]** |
| Nunca en caché | Datos del expediente, evidencias, respuestas de `/links/check`, `/auth/*` | Excluidos explícitamente; los datos personales no deben vivir en Cache Storage |

La primera visita **requiere conexión**: ninguna PWA puede funcionar sin haberse cargado antes. Hay que decirlo en RF-34/RNF-8.

### 2. Actualización de la app (service worker)

- La nueva versión se descarga en segundo plano y **se activa en el siguiente arranque**. Nunca recarga la página mientras la usuaria está en un flujo de ayuda o llenando un registro. **[PROPUESTA]**
- Si hay una versión nueva incompatible con los datos locales, la migración de IndexedDB (`indexeddb-schema.md`) corre al abrir y es reversible mientras sea posible; si falla, la app conserva los datos y avisa. No se borra nada automáticamente.

### 3. Paquetes de contenido versionados

- El contenido (directorio, guías, formatos, lecciones, preguntas) se publica como **paquetes JSON** con un manifiesto: `contentVersion` (entero creciente), `schemaVersion`, fecha de generación, y por cada archivo ruta, tamaño y SHA-256. Los archivos llevan hash en el nombre (inmutables); el manifiesto no se cachea más de lo necesario (`ETag`/`If-None-Match`).
- El cliente rechaza paquetes con `schemaVersion` mayor al que entiende, **conserva el contenido anterior** y sugiere actualizar la app.
- Cada entrada del directorio y cada guía muestran "Actualizado el <fecha>" y, para teléfonos, la **fuente** y la fecha de verificación (**C-22**, **D-18**).
- **Integridad:** verificar el SHA-256 de cada archivo contra el manifiesto, y **firmar el manifiesto** (p. ej. Ed25519) con una llave del equipo cuya parte pública va en el build. Evita que un CDN comprometido sustituya un teléfono de ayuda. **[PROPUESTA]**, la revisa security-engineer antes de la Fase 1.

### 4. Fuente del contenido por fase

| Fases | Fuente | Cómo se actualiza |
|---|---|---|
| 1–6 | `packages/content/*.json` en el repositorio, validado con JSON Schema en CI | Despliegue (equipo técnico) |
| 7 | Panel de administración (RF-37) → PostgreSQL → paso "publicar" que **genera los mismos paquetes y manifiesto** | Panel; el cliente no cambia |

El esquema del contenido es **el mismo** en ambos casos, así el cliente no se entera del cambio. `GET /content/manifest` del OpenAPI devuelve el mismo manifiesto.

### 5. Comportamiento sin conexión

- Funciones que requieren red (RF-24, RF-29 a 32) muestran un mensaje claro y no bloquean el resto (RNF-7).
- Al abrir con conexión, la app consulta el manifiesto como máximo una vez por sesión y descarga solo lo que cambió. Si falla, sigue con lo que tiene.

## Criterios de verificación **[PROPUESTA]**

- Con la red desconectada (Playwright), tras una primera carga: todas las rutas del Bloque I y los formatos gratuitos cargan y funcionan.
- Una falla del backend (respuestas 5xx o tiempo agotado) no impide abrir la guía ni el directorio.
- Un paquete con hash o firma inválidos **no** se instala y se conserva el anterior (prueba negativa).

## Alternativas consideradas

| Alternativa | Por qué no |
|---|---|
| Contenido solo desde el API | Rompe RF-36/RNF-7 |
| Contenido empaquetado solo en el build | No cumple "actualizable" (RF-02) sin redesplegar la app; se usa como **línea base**, no como único canal |
| Actualización inmediata con recarga | Puede interrumpir a quien pide ayuda |

## Consecuencias

- (+) Cumple RNF-7 con o sin backend; la migración al panel (Fase 7) no toca el cliente.
- (−) Hasta la Fase 7 cambiar un teléfono exige un despliegue.
- (−) La firma del contenido exige custodiar una llave (proceso a definir).

## Decisiones pendientes

D-16 (qué son lecciones básicas), D-18 (autoría y verificación de contenido), D-17 (hospedaje del contenido estático).
