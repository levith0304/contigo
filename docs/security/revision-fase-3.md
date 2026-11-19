# Revisión de seguridad: Fase 3

> **Fecha:** 2026-11-17.
> **Quién la hizo:** el coordinador, sin agentes, por instrucción del responsable. No es una auditoría externa.
> **Base:** `threat-model.md`, `encrypted-record-format.md`, `fase-3-decisiones.md` y la revisión de la Fase 2.

## Alcance

| Área | Archivos |
|---|---|
| Contactos | `core/records/contacts.ts`, `features/contacts/Contacts.tsx` |
| Aviso por mensaje | `core/records/alert-message.ts`, `AlertComposer` en `Contacts.tsx` |
| Denuncia | `core/export/complaint.ts`, `blocks.ts`, `report.ts`, `features/record/Complaint.tsx` |
| Guía de cómo denunciar | `content/report-guides.ts`, `features/help/ReportGuides.tsx` |
| Utilidades comunes | `core/records/shared.ts` |

## Método

1. **Búsqueda de patrones:** `innerHTML`, `eval`, `window.open`, `target="_blank"`, `console.*`, quién importa la llave de sesión, llamadas de red y a dónde van los datos personales de la denuncia.
2. **Lectura del código** contra el modelo de amenazas.
3. **Correcciones con su prueba.** Para el hallazgo 2 se comprobó que la prueba falla sin la corrección.

**Resultado de la búsqueda:**
- **`target="_blank"`:** el único es el enlace de WhatsApp, que es intencional y lleva `noopener noreferrer`.
- **Red y `console`:** ninguna llamada.
- **Llave de sesión:** solo la importan los servicios.
- **Datos personales de la denuncia:** solo viven en el estado de la pantalla.

## Hallazgos

| # | Severidad | Hallazgo | Estado |
|---|---|---|---|
| 1 | **Media** | El enlace de WhatsApp (`https://wa.me/<número>?text=<mensaje>`) lleva **el teléfono del contacto y el mensaje en la dirección**. Esa dirección puede quedar en el **historial del navegador**, y si se abre la página web de WhatsApp, llega a sus servidores. El texto por defecto es neutro (D-06), pero el número del contacto de confianza queda expuesto | **Corregido (opción B, aprobada por el responsable el 2026-11-17)**: el enlace es `whatsapp://send?phone=…&text=…` y abre la app sin pasar por el navegador. Pendiente de confirmar en teléfonos (acta de AC-3.6, filas 1, 7 y 8) |
| 2 | Baja | **Dos pestañas a la vez** podían guardar más de 3 contactos (el tope se comprueba antes de escribir y la cola era por pestaña). Es la misma causa del riesgo abierto de la Fase 2: dos pestañas que editan el mismo incidente podían perder un cambio | **Corregido** |
| 3 | Baja | Un contacto guardado con un teléfono mal formado (registro dañado o de otra versión) hacía fallar **toda la pantalla** al abrir "Avisar" | **Corregido** |

**Cómo se corrigieron:**
- **Hallazgo 2:**
  - `createQueue` toma un candado de **Web Locks** (`navigator.locks`) con nombre neutro (`p.w`). Lo comparten el expediente y los contactos.
  - Si el navegador no tiene Web Locks, queda la cola por pestaña de antes.
- **Hallazgo 3:** al leer, un teléfono que no está en formato E.164 se trata como registro dañado. Se cuenta como "no se pudo abrir" y nunca llega a la pantalla.

**Evidencia de las correcciones:**
- **Hallazgo 2, unitarias:**
  - Dos "pestañas" (dos instancias) sobre la misma base.
  - **Sin candado se guardan 4 contactos:** el problema se reproduce.
  - **Con Web Locks se guardan 3** y una de las dos altas se rechaza.
  - Además, pruebas de la cola: orden, errores y funcionamiento sin Web Locks.
- **Hallazgo 2, e2e:**
  - `tabs.e2e.ts` comprueba el flujo con dos pestañas reales en Edge.
  - **Esta prueba no detecta la carrera:** con el candado desactivado pasó 3 de 3 veces, porque Playwright ejecuta los clics uno tras otro.
  - Solo demuestra que el flujo funciona con el candado. La prueba de la carrera es la unitaria.
- **Hallazgo 3, unitaria:** un contacto con teléfono "123" cuenta como ilegible y la lista sigue funcionando.

## Hallazgo 1: decisión tomada (opción B)

| Opción | Ventaja | Costo |
|---|---|---|
| **A. Mantener `https://wa.me/…`** (como está) | Funciona en Android, iPhone y escritorio. Si WhatsApp no está instalado, abre la web | El número y el texto pueden quedar en el historial del navegador y llegar a WhatsApp por la web |
| **B. Usar `whatsapp://send?phone=…&text=…`** | Abre la app directamente: no pasa por el navegador ni por la web de WhatsApp | Si WhatsApp no está instalado, no pasa nada (o sale un error del sistema). Hay que comprobarlo en teléfonos |
| **C. B con A como respaldo** | Lo mejor de ambos | Detectar si la app se abrió no es fiable desde una PWA. Más complejo y frágil |

**Recomendación: B.**
- **Por qué:** quien usa la app para avisar a un contacto casi siempre tiene WhatsApp instalado, y el historial es justo lo que alguien revisaría en el teléfono.
- **Respaldo:** SMS sigue disponible.
- **Cómo verificarlo:** hay que comprobarlo en el acta de AC-3.6.

## Revisado sin hallazgos

| Área | Qué se comprobó |
|---|---|
| Contactos cifrados | Nombre y teléfono solo dentro del sobre. 0 coincidencias en la base real (e2e). Las operaciones se rechazan sin la llave |
| Datos personales de la denuncia (C-29) | Solo en el estado de la pantalla. Se vacían al crear el PDF y al salir. 0 coincidencias en la base real (e2e). No van en los metadatos del PDF |
| PDF de la denuncia | Texto escapado (`\`, paréntesis, controles). Sin acciones. Título neutro. Neutro sin marca (0 coincidencias en los bytes). Imágenes del anexo sin EXIF |
| Enlaces de aviso | Teléfono validado (E.164). Texto codificado: acentos, `&`, `#` y saltos de línea no rompen el enlace. `noopener noreferrer`. La app no hace ninguna solicitud (e2e) |
| Autobloqueo | Ventana de 120 s solo al abrir la otra app. Se consume al volver |
| Guía de cómo denunciar | Contenido estático, sin enlaces externos ni datos de la usuaria |
| Borrado (RF-18) | Los contactos están en `secure_records`: "Borrar mis datos" también los borra |
| Varias pestañas | Salir y borrar siguen cerrando todas las pestañas (hallazgo 1 de la Fase 2) |

## Riesgos que siguen abiertos

- **Hallazgo 1:** corregido con la opción B. Falta confirmarlo en teléfonos (AC-3.6): que abra el chat con el texto y que no quede nada en el historial del navegador.
- **Número de contactos visible:** se puede saber cuántos hay, con el índice `kind`. Es la fuga de metadatos aceptada en el contrato §4.
- **Datos personales en el PDF descargado:** el archivo no está cifrado. La pantalla lo advierte.
- **Contenido legal orientativo:** guías y formatos. Falta la revisión legal firmada (AC-3.7, D-18).
- **Fuera de esta revisión:** las pruebas en teléfonos reales (AC-3.6) y una auditoría externa.
