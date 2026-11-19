# Contigo: estado de la Fase 2

**Corte:** 2026-11-17.

**Qué registra:** solo pruebas **realmente ejecutadas**. Decisiones: [architecture/fase-2-decisiones.md](architecture/fase-2-decisiones.md). Alcance: [architecture/fase-2-alcance.md](architecture/fase-2-alcance.md).

**Avance:**
- **Pasos 1 a 3 del plan:** hechos. Están implementados todos los requisitos de la Fase 2: RF-05 a RF-09, RF-15, RF-18 y RF-19.
- **Paso 4 (QA, revisión de seguridad y documentación):**
  - Se hicieron las pruebas automáticas de esta sesión, sin agentes, por instrucción del responsable.
  - Revisión de seguridad hecha el 2026-11-17 por el coordinador, sin agentes: [security/revision-fase-2.md](security/revision-fase-2.md). Se corrigieron 4 hallazgos (1 medio y 3 bajos). No es una auditoría externa.
  - **Pruebas en teléfonos:** el responsable informó que salieron con éxito. **El acta está pendiente**; AC-2.8, AC-1.11 y AC-2.6 quedan como "aprobados por el responsable, sin acta".
- **Estado:** **cerrada** por el responsable el 2026-11-17 ([architecture/fase-3-decisiones.md](architecture/fase-3-decisiones.md)).
- **Siguen bloqueando la publicación, no el desarrollo:** la revisión jurídica del aviso y los datos del responsable (AC-2.10), y la revisión humana de contenido (D-18).

## 1. Qué se implementó

| Pieza | Requisitos | Dónde |
|---|---|---|
| Base de datos v2: `secure_records` (solo índice `kind`) y `settings` | RF-08 | `src/core/storage/` |
| Sobre cifrado v1, idéntico byte a byte al vector del contrato | RF-08, RNF-1 | `src/core/crypto/record.ts` |
| Servicio del expediente: crear, listar, leer, agregar o quitar evidencia y borrar | RF-05, RF-06, RF-07 | `src/core/records/` |
| Almacenamiento persistente, pedido al primer guardado | AC-2.11 | `src/core/records/persistence.ts` |
| Ventana de 120 s del autobloqueo al abrir el selector de fotos | RF-06, contrato §10.2 | `src/core/lock/auto-lock.ts` |
| `/a5`: pública. Bloqueada muestra orientación y "Guardar en mi expediente" (pide el PIN, D-02); desbloqueada muestra el formulario | RF-01, RF-05, AC-1.1 | `src/features/record/RecordEntry.tsx` |
| Formulario: fecha, hora, qué pasó, dónde, quién, fotos y enlaces | RF-05, RF-06 | `src/features/record/IncidentForm.tsx` |
| Mi expediente (`/d1`): línea de tiempo de lo más antiguo a lo más reciente | RF-07 | `src/features/record/Timeline.tsx` |
| Registro (`/d3`): detalle, evidencias que se descifran al tocarlas y borrado con confirmación | RF-05, RF-06 | `src/features/record/IncidentDetail.tsx` |
| CSP: `img-src 'self' blob:`, solo en la app, para ver evidencias descifradas | RF-06 | `security-headers.ts` |
| Borrado completo, modo A: bloquear, eliminar `crypto_meta`, vaciar y eliminar la base, vaciar el almacenamiento local y las cachés que no son el precaché, y verificar | RF-18, D-09 | `src/core/storage/wipe.ts`, `src/services/wipe.ts` |
| Borrar mis datos (`/d4`, pública): explicación y luego escribir BORRAR | RF-18 | `src/features/record/WipeData.tsx` |
| Olvidé mi PIN (`/p3`): sin recuperación (D-03); intentar otra vez o borrar todo y empezar de nuevo | RF-16, RF-18 | `src/features/pin/ForgotPin.tsx` |
| Generador de PDF 1.4 propio, sin dependencias: Courier con WinAnsi, JPEG incrustados, numeración de páginas, sin cifrar (D-10). Se carga bajo demanda: 3.6 KB gzip, aparte del arranque | RF-09, D-10 | `src/core/export/` |
| Imágenes del PDF: se vuelven a codificar como JPEG de hasta 2000 px con un canvas, **sin metadatos**. El PDF imprime el SHA-256 del original | RF-09 | `src/services/pdf-images.ts` |
| Exportar PDF (`/d5`): elegir registros, incluir o no las imágenes, aviso D-10 ("no está cifrado", "no se puede reimportar") y descarga con nombre neutro `documento-AAAA-MM-DD.pdf` | RF-09, D-10 | `src/features/record/ExportPdf.tsx` |
| Validador de manifiestos según ADR-004: campos de instalación, íconos de 192 y 512 y uno maskable, `id` únicos y lista de palabras prohibidas ("Contigo" solo en la versión visible) | RF-15, AC-2.8 | `src/core/install/manifest-check.ts` |
| Aviso de privacidad (`/i1`): resumen, qué se guarda, qué más guarda la app, dónde, cómo se protege, lo que la protección no cubre, lo que queda fuera de la app, cómo borrar, funciones futuras (Google y cuenta) y responsable (**pendiente**). Texto como datos verificables y sin la marca. Marcado como borrador | RF-19, AC-2.10, C-24 | `src/features/privacy/privacy-text.ts`, `PrivacyNotice.tsx` |
| Ajustes (`/c1`, pública, enlazada desde Inicio): elegir "Calculadora (recomendado)" o "Nombre original", con cambio inmediato; instrucciones de instalación para Android y iPhone; botón "Instalar ahora" cuando Chromium lo permite; y lo que el modo **no** oculta | RF-15, D-05, C-15 | `src/features/settings/Settings.tsx`, `src/services/install.ts` |

**Decisiones de interfaz tomadas al implementar** (se pueden revisar):
- `/a5` no se volvió protegida. Así se respeta AC-1.1 (anotar a 2 toques sin PIN) y la ayuda nunca pide PIN.
- El registro elegido vive en memoria, no en la URL. Al recargar, `/d3` vuelve al expediente.
- Los enlaces se muestran como texto y no se abren: abrir otro sitio deja rastro en el historial.
- Al bloquear (por inactividad, Salir o recarga), el formulario se desmonta y lo escrito se pierde. No se guarda un borrador.

## 2. Criterios de aceptación

| Criterio | Estado | Evidencia |
|---|---|---|
| AC-2.1: fecha y descripción obligatorias; confirmación al guardar | ✅ Cumplido | e2e en Edge: sin fecha ni descripción no se guarda (0 registros). Una fecha futura se rechaza. Hay pantalla "Guardado". Unitarias en `vault.test.ts` |
| AC-2.2: 0 coincidencias en claro; descifrado fiel; sobre alterado rechazado | ✅ Cumplido | **Node:** escaneo de toda la base con controles positivos, descifrado byte a byte con SHA-256 y 8 tipos de alteración. **Edge real:** escaneo del IndexedDB del navegador con 0 coincidencias de los 8 textos sembrados y de la imagen; el control positivo sí aparece |
| AC-2.3: 0 solicitudes con datos del incidente | ✅ Cumplido en Edge | Registro de red durante todo el flujo: solo GET al mismo origen, ninguna con datos sembrados y ninguna después de "Guardar". **No verificado** en un hospedaje real |
| AC-2.4: formatos y tamaño de D-07; mensaje comprensible | ✅ Cumplido | e2e: HEIC, GIF, MP4 y JPEG de 5 MiB + 1 B se rechazan, cada uno con su mensaje. Unitarias: 5 MiB exactos se aceptan |
| AC-2.5: orden por fecha de 50 incidentes | ✅ Cumplido | Prueba unitaria con 50 incidentes guardados en desorden |
| AC-2.6: guardar ≤100 ms p95; imagen de 5 MB ≤1 s | ⬜ Sin verificar | No se midió. Falta el dispositivo de referencia |
| AC-2.7: PDF sin conexión, con fecha de generación, solo los elegidos, legible en un lector estándar y con 20 imágenes de 3 MB | ✅ Cumplido en Edge | **e2e:** se generó con la red cortada (0 solicitudes), con la fecha de generación, sin el incidente no elegido, sin `/Encrypt` y sin la marca EXIF/GPS del JPEG original. Con 20 imágenes de unos 2.9 MB tardó 1.4 a 1.5 s y pesó 13.7 MB. **Lector externo:** `pdftotext` (Poppler) abrió los 4 PDF sin errores, con 1 y 21 páginas, y extrajo acentos y ñ correctamente. **No verificado:** el dispositivo de referencia, Adobe Reader y los visores de iOS y Android, ni que las imágenes se vean bien (Poppler no las dibuja en esta prueba). Falta la revisión visual |
| AC-2.8: cada versión cumple ADR-004 (manifiestos válidos y sin palabras prohibidas) | 🟡 Parcial: la parte automática se cumple, falta el acta manual | **Unitarias:** los 2 manifiestos reales pasan el validador y el validador detecta los casos negativos. **Edge (CDP):** Chromium analiza el manifiesto de cada modo con 0 errores; el único impedimento de instalación es `in-incognito`, propio del perfil de prueba; los íconos cargan con el tamaño declarado. **e2e:** el modo cambia desde Ajustes, persiste al recargar y cambia la salida. En modo calculadora, 13 pantallas y `/s/` no muestran "Contigo" en el título, el texto, los `alt` ni los `aria-label`. **Pendiente:** la prueba manual en 1 Android y 1 iPhone con acta, que ADR-004 exige junto con el spike de AC-1.11 |
| AC-2.9: borrar mis datos | ✅ Cumplido en Edge (modo A) | e2e con PIN y sin PIN: sin escribir BORRAR no se borra. Después, `crypto_meta` y todos los almacenes quedan en 0, `localStorage` y `sessionStorage` vacíos, la caché de datos borrada y el precaché conservado. El PIN anterior ya no abre nada. **No verificado:** que el service worker siga registrado y la ayuda funcione sin internet después del borrado, porque el SW está bloqueado en las pruebas. Falta probarlo en un teléfono |
| AC-2.10: aviso accesible desde el 100 % de las rutas, en lenguaje sencillo, que explica qué se guarda, dónde y cómo se protege | 🟡 Parcial: la parte automática se cumple, faltan la revisión jurídica y el responsable | **e2e en Edge:** desde las 19 rutas de `ROUTES` y una ruta inexistente, el enlace de la barra abre el aviso. También funciona sin conexión. **Unitarias:** están los temas obligatorios, incluidos Google y la cuenta. Las cifras del texto (2 min, 15 s, 5 intentos y la ventana de 2 min) se comparan con las constantes del código. Ninguna oración pasa de 30 palabras, el promedio es de 16 o menos, no hay tecnicismos y no se nombra la marca. **axe:** `/i1` sin infracciones. **Pendiente:** la revisión jurídica (C-24, ley de 2025), los datos del responsable y del contacto para los derechos ARCO, y la prueba con personas. Yo no certifico cumplimiento legal. `/s/` queda fuera a propósito: no tiene controles |
| AC-2.11: persistencia pedida y aviso | ✅ Cumplido | e2e: `persist()` se llama 1 vez, solo al primer guardado. Con la persistencia negada aparece el aviso reforzado. Unitarias: concedido, negado, sin API y con error |
| RNF-9: sin infracciones críticas ni graves de axe | ✅ Cumplido (automatizado) | 88 estados auditados en claro y oscuro, 0 críticas y 0 graves. Ver la sección 3 |

## 3. Pruebas ejecutadas (2026-11-17)

| Prueba | Resultado |
|---|---|
| `typecheck` (incluye `e2e/`) | Sin errores |
| Unitarias (Vitest) | 558 de 558, en 33 archivos |
| `vite build` | Correcto |
| Playwright en Edge, emulación Pixel 7, claro y oscuro | 54 de 54: flujos e2e del expediente, borrado (RF-18), PDF (RF-09), modo discreto (RF-15), aviso de privacidad (RF-19), varias pestañas (revisión de seguridad) y auditoría de axe |
| `pdftotext` de Poppler sobre los PDF descargados en las pruebas | 4 de 4 sin errores de sintaxis |

**Detalle de axe:**
- Infracciones moderadas: solo `page-has-heading-one` en `/s/` (4 casos). Es intencional y ya estaba registrado en la Fase 1.
- "Por revisar" en el formulario con evidencias: axe no pudo leer el fondo de la etiqueta "Usuario o nombre", tapada por la barra fija al desplazar. Esa etiqueta usa los mismos colores que las demás, que sí pasaron.

## 4. Riesgos y pendientes

- **No probado en teléfonos reales:** ni el selector de fotos con la cámara, ni la ventana de 120 s, ni la persistencia real.
- **`enc_count` y rotación de la DEK** (contrato §6 y §8.5): no implementados. Hay que agregarlos antes de publicar.
- ~~**Dos pestañas** modificando el mismo incidente a la vez~~: **cerrado en la Fase 3.** Las escrituras usan un candado de Web Locks entre pestañas (`security/revision-fase-3.md`, hallazgo 2). Salir y "Borrar mis datos" ya cerraban todas las pestañas desde la revisión de la Fase 2.
- **Metadatos de las fotos:** en la app se guardan sin recomprimir (D-07), con su EXIF y su GPS, cifrados. **En el PDF se quitan:** las imágenes se vuelven a codificar y se imprime el SHA-256 del original. Es una decisión de implementación [PROPUESTA]: si en algún trámite se necesitan los metadatos originales, hay que entregar el archivo original, que hoy no se puede exportar aparte.
- **Emojis y otros alfabetos en el PDF:** las fuentes estándar solo cubren WinAnsi (latín), así que se imprimen como "?". El PDF lo advierte. Incrustar una fuente Unicode costaría cientos de KB.
- **Reducción a 2000 px en el PDF:** baja la resolución de capturas muy grandes. La imagen original sigue intacta en la app.
- **Valores propuestos sin aprobar:** 20 evidencias por incidente y 10 000 caracteres de descripción.
- **Borrar sin PIN:** cualquiera con el teléfono puede borrar la evidencia, con dos confirmaciones. Riesgo aceptado por el responsable (`fase-2-decisiones.md`).
- **Aviso de privacidad:** es un borrador. No debe publicarse a usuarias hasta completar al responsable y el contacto, y hasta la revisión jurídica (C-24). Si cambia un flujo de datos, el texto debe cambiar en el mismo cambio; las pruebas solo vigilan las cifras.
- **Peso del JavaScript:** el arranque pesa 103.0 KB gzip, dentro del tope de 150 KB de AC-1.8. El generador de PDF va aparte (3.6 KB gzip) y se carga al abrir "Exportar PDF".
- **Modo discreto (RF-15):**
  - Usa un solo manifiesto enlazado que cambia según el modo, que ADR-004 llamaba "plan B". Las entradas separadas por versión (`/calc/`) no se implementaron: con D-05 hay solo dos modos y la Fase 1 ya funcionaba así.
  - Falta comprobar en teléfonos que la instalación tome el nombre y el ícono del modo vigente (spike de AC-1.11).
  - Cambiar de modo no cambia una app ya instalada: hay que reinstalarla. Ajustes lo explica.
  - La opción visible se llama "Nombre original" en la interfaz, para que ningún texto del modo calculadora diga "Contigo". El nombre sí aparece en el manifiesto de esa versión, como permite ADR-004.
  - Riesgo residual que ADR-004 acepta: "Contigo" existe en el código descargado y en el nombre del archivo `contigo.webmanifest`, visibles con herramientas de desarrollador.
