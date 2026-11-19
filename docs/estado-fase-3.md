# Contigo: estado de la Fase 3

**Corte:** 2026-11-17.

**Qué registra:** solo pruebas **realmente ejecutadas**. Decisiones: [architecture/fase-3-decisiones.md](architecture/fase-3-decisiones.md).

**Estado:** **cerrada** por el responsable el 2026-11-17, con las pruebas en teléfonos informadas como positivas (acta de AC-3.6 pendiente de recibir). Ver [architecture/fase-4-decisiones.md](architecture/fase-4-decisiones.md). La revisión legal (AC-3.7) y la verificación de las guías (AC-3.4) siguen bloqueando la publicación.

**Avance:**
- **Paso 1:** hecho. Incluye contactos (RF-13), guía de cómo denunciar (RF-11) y generador de denuncia con sus 3 formatos (RF-10 y RF-12).
- **Paso 2:** hecho. Es el aviso por mensaje (RF-14). Falta el acta manual en teléfonos (AC-3.6).
- **Paso 3:** revisión de seguridad hecha el 2026-11-17 ([security/revision-fase-3.md](security/revision-fase-3.md)):
  - Se corrigieron los 3 hallazgos: 2 bajos y el medio (enlace de WhatsApp en el historial del navegador).
  - El medio se resolvió con la **opción B**, aprobada por el responsable: `whatsapp://send`. Falta confirmarlo en teléfonos.
  - QA en teléfonos (actas de AC-3.6) pendiente.

**Forma de trabajo:** sin agentes ni Git, por instrucción del responsable.

## 1. Qué se implementó (paso 1)

| Pieza | Requisitos | Dónde |
|---|---|---|
| Contactos cifrados: de 0 a 3, nombre y teléfono, número normalizado a E.164 con +52 por defecto, mismas protecciones de bloqueo que el expediente | RF-13, C-12 | `src/core/records/contacts.ts` |
| Contactos (`/d2`, protegida): agregar, editar, quitar con confirmación; al llegar a 3 ya no se puede agregar | RF-13 | `src/features/contacts/Contacts.tsx` |
| Cómo denunciar (`/a6` y `/a6/1..6`, pública): vía oficial (Policía Cibernética, Fiscalía o Ministerio Público, Ley Olimpia) y WhatsApp, Facebook, Instagram, TikTok y X. **Borrador sin verificar** | RF-11, C-27 | `src/content/report-guides.ts`, `src/features/help/ReportGuides.tsx` |
| Generador de denuncia: un solo contenido por bloques y tres estilos (Formal, Sencillo y Neutro sin marca). Destinatario: autoridad o plataforma. Anexo de imágenes sin metadatos | RF-10, RF-12, D-11 | `src/core/export/complaint.ts`, `blocks.ts` |
| Preparar denuncia (`/d6`, protegida): destinatario, formato, registros, imágenes, datos personales opcionales **solo en memoria**, vista previa, aviso de que el PDF no está cifrado y descarga | RF-10, RF-12, C-29 | `src/features/record/Complaint.tsx` |
| Recolector compartido entre el PDF del expediente y la denuncia | RF-09, RF-10 | `src/core/export/report.ts` (`collectIncidents`) |
| Utilidades comunes del expediente y los contactos | Mantenimiento | `src/core/records/shared.ts` |
| Aviso de privacidad actualizado: ahora incluye los contactos guardados, los datos de la denuncia (que no se guardan) y los avisos por mensaje (quedan en la otra app; el enlace de WhatsApp lleva número y texto) | RF-19 | `src/features/privacy/privacy-text.ts` |
| Aviso por mensaje: "Avisar a …" en cada contacto. Abre un panel con el texto de D-06, editable, y dos botones: "Abrir WhatsApp" (`whatsapp://send?phone=<dígitos>&text=…`, abre la app directamente: opción B de la revisión de seguridad) y "Abrir mensajes (SMS)" (`sms:<+número>?body=…`). La app no envía nada ni guarda el texto. Antes de abrir la otra app, ventana de 120 s del autobloqueo | RF-14, D-06, C-04 | `src/core/records/alert-message.ts`, `src/features/contacts/Contacts.tsx` |

## 2. Criterios de aceptación

| Criterio | Estado | Evidencia |
|---|---|---|
| AC-3.1: denuncia sin conexión y sin cuenta | ✅ Cumplido en Edge | e2e: se generaron 3 denuncias con la red cortada después de abrir la pantalla |
| AC-3.2: mismo texto y estructura en todos los formatos | ✅ Cumplido | **Unitarias:** texto idéntico (sin el pie) en los 3 formatos y para los 2 destinatarios, con las secciones en el mismo orden. **e2e:** texto idéntico en los 3 PDF descargados. **Poppler (`pdftotext`):** los 3 abren sin errores y, quitando el pie, el texto extraído es idéntico |
| AC-3.3: al menos 3 formatos gratuitos, sin pasar por lecciones; el neutro sin marca | ✅ Cumplido | 3 formatos disponibles sin requisito. El neutro tiene 0 menciones de "Contigo" en los bytes del PDF (texto y metadatos), comprobado en las unitarias, en el e2e y con Poppler. Formal y Sencillo la llevan solo en el pie |
| AC-3.4: guía de las redes aprobadas, sin conexión, con fecha de verificación | 🟡 Parcial | Las 6 guías se abren sin conexión y muestran "sin verificar" y "Borrador". **Pendiente:** la revisión humana y legal (D-18). Hasta entonces no hay fecha de verificación |
| AC-3.5: agregar, editar y quitar; el cuarto se rechaza; cifrados | ✅ Cumplido en Edge | e2e: 3 contactos, el cuarto no se permite, edición y quitar con confirmación. 0 coincidencias de nombres y teléfonos en el IndexedDB real. Unitarias: normalización, tope y bloqueo |
| AC-3.6: el contacto abre WhatsApp o SMS con el mensaje editable; la PWA no envía nada; acta en 1 Android y 1 iPhone | 🟡 Parcial: la parte automática se cumple, falta el acta | **e2e en Edge:** el texto de D-06 aparece por defecto y es editable. Los enlaces son exactos y cambian con el texto. WhatsApp se abre en una ventana aparte (`noopener noreferrer`). **0 solicitudes de red** y nada escrito en IndexedDB durante el aviso. **Unitarias:** codificación de acentos, ¿, &, # y saltos de línea; tope de 1000 caracteres; el texto por defecto no tiene palabras prohibidas. **Pendiente: el acta manual (sección 5)** |
| AC-3.7: revisión legal firmada de los formatos | ⬜ Por asignar | Bloquea la publicación (`fase-3-decisiones.md`) |
| C-29: los datos personales de la denuncia no se guardan | ✅ Cumplido en Edge | e2e: 0 coincidencias del nombre y el correo en el IndexedDB real después de generar. El estado se vacía al crear el PDF |
| RNF-9: axe sin infracciones críticas ni graves | ✅ Automatizado | 106 estados en claro y oscuro: 0 críticas y 0 graves. Se corrigió un `heading-order` moderado en la vista previa |

## 3. Pruebas ejecutadas (2026-11-17)

| Prueba | Resultado |
|---|---|
| `typecheck` | Sin errores |
| Unitarias (Vitest) | 592 de 592, en 38 archivos (incluye la carrera entre pestañas: 4 contactos sin candado, 3 con él) |
| `vite build` | Correcto. Arranque: 108.0 KB gzip (tope de 150 KB). Generador de PDF y denuncia: 5.5 KB gzip, aparte |
| Playwright en Edge, emulación Pixel 7, claro y oscuro | 66 de 66: regresión completa de las Fases 1 a 3 |
| Poppler `pdftotext` sobre las 3 denuncias | 3 de 3 sin errores; texto idéntico sin el pie |

**Fallos durante el trabajo, ya corregidos (todos de las pruebas):**
- Navegar al mismo hash no recarga la pantalla.
- Un `(` dentro de los bytes de un JPEG confundía al extractor de texto.

**Correcciones de la app que salieron de las pruebas:**
- "Se describen 1 hecho": error de concordancia.
- El orden de encabezados de la vista previa.

## 4. Riesgos y pendientes

- **Contenido legal:**
  - La guía oficial, la mención de la Ley Olimpia y los formatos de denuncia son **orientativos**.
  - Necesitan revisión legal firmada: AC-3.7 y D-18, con responsable por asignar.
  - Hasta entonces, no publicar.
- **Menús de las redes:** los pasos son generales a propósito, porque los menús cambian. Hay que verificarlos en cada red antes de publicar.
- **Formatos y fuente:**
  - Courier en los tres formatos: los formatos difieren en tamaño, espacio y pie, no en tipo de letra.
  - Los emojis salen como "?", como en el PDF del expediente.
- **Datos personales en el PDF:** quedan en el archivo descargado, que no está cifrado. La pantalla lo advierte.
- **Duplicación conocida:** `layout.ts` (PDF del expediente) y `blocks.ts` (denuncia) se parecen. Se puede migrar el expediente a bloques más adelante.
- **Acta de pruebas en teléfonos de la Fase 2:** pendiente de recibir.

## 5. Acta pendiente de AC-3.6 (la hace el responsable)

En **1 Android con Chrome** y **1 iPhone con Safari**, con la app instalada y un contacto real de prueba:

| # | Qué comprobar | Resultado esperado |
|---|---|---|
| 1 | "Abrir WhatsApp" con un número mexicano de 10 dígitos | WhatsApp se abre en el chat correcto, con el texto escrito. No se envía solo |
| 2 | "Abrir mensajes (SMS)" en **Android** | La app de mensajes se abre con el número y el texto |
| 3 | "Abrir mensajes (SMS)" en **iPhone** | Lo mismo. [NO VERIFICADO] Algunos iPhone esperaban `&body=` en lugar de `?body=`. Si el texto no aparece, anotarlo: es un cambio de una línea en `alert-message.ts` |
| 4 | Texto con acentos, ¿ y un salto de línea | Llega igual |
| 5 | Volver a la app desde WhatsApp en menos de 2 min | La sesión sigue abierta (ventana de 120 s) |
| 6 | Volver después de más de 2 min | Se pide el PIN |
| 7 | Sin WhatsApp instalado | No se abre nada, o el sistema avisa que no hay app; el botón de SMS sigue disponible. Anotar qué pasa |
| 8 | Historial del navegador después de avisar por WhatsApp | No aparece ninguna dirección de WhatsApp con el número ni el texto |

Anotar el modelo, la versión del sistema y del navegador, y el resultado de cada fila.
