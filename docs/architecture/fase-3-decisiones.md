# Fase 3: decisiones cerradas

> **Fuente:** aprobación del responsable del proyecto, 2026-11-17.
> **Prioridad:** si un ADR o contrato en estado "Propuesto" contradice este documento, **prevalece este documento**.

## Cierre de la Fase 2
- **Cerrada** por el responsable.
- **Pruebas en teléfonos:** el responsable informó que "salieron con éxito".
- **Acta pendiente de recibir:** modelos y versiones, navegadores, flujos probados y tiempo de guardado de AC-2.6. Mientras no llegue, AC-2.8, AC-1.11 y AC-2.6 se registran como **aprobados por el responsable, sin acta**.
- **Bloquean la publicación, no el desarrollo:**
  - AC-2.10: revisión jurídica del aviso de privacidad y datos del responsable.
  - D-18: revisión humana de teléfonos y guías.

## Decisiones de entrada

| ID | Decisión | Efecto en la Fase 3 |
|---|---|---|
| **D-06** | Texto por defecto del aviso de RF-14: **«Hola, ¿me puedes llamar cuando puedas? Es importante.»** | Neutro: no menciona el acoso, porque queda en el historial de la app de mensajería. Siempre se puede editar antes de enviar |
| **D-11** | **3 formatos gratuitos**, con el mismo contenido y la misma estructura (ver abajo) | AC-3.3: el formato neutro tiene 0 menciones de la marca en el texto y en los metadatos |
| **C-29** | Datos personales opcionales de la denuncia: **nombre, teléfono y correo**. **No se guardan** | Solo viven en memoria para generar el PDF. Nunca se escriben en IndexedDB |
| **C-12** | Contactos de confianza: **de 0 a 3**; se recomiendan 2 o 3 | Prefijo **+52** por defecto: un número de 10 dígitos se guarda como `+52XXXXXXXXXX` |
| **C-27** | La guía de RF-11 cubre **WhatsApp, Facebook, Instagram, TikTok y X**, más la **vía oficial** | Ver "Contenido de RF-11" |
| **D-18 / AC-3.7** | Responsable de la revisión legal de los formatos: **por asignar (bloquea la publicación)** | Se puede desarrollar. No se publica sin la firma |
| **D-18 (Fase 1)** | Responsables de teléfonos y guías, y frecuencia de revisión: **por asignar (bloquea la publicación)** | Sin cambios |

### Los 3 formatos (D-11)

| Formato | Para qué | Marca |
|---|---|---|
| **Formal** | Policía Cibernética, Fiscalía o Ministerio Público | Pie con "Elaborado con la app Contigo" |
| **Sencillo** | Lectura fácil: letra más grande y más espacio | Pie con "Elaborado con la app Contigo" |
| **Neutro** | Entregar a una plataforma o a terceros sin revelar qué herramienta se usó | **Ninguna:** ni en el texto ni en los metadatos |

**"Mismo contenido y estructura" (RF-10, RF-12, AC-3.2):** los tres formatos producen exactamente el mismo texto y las mismas secciones, en el mismo orden. Solo cambian el tamaño de letra, los espacios, los márgenes y el pie de marca, que se considera presentación.

### Contenido de RF-11 (C-27)

- **Borrador sin verificar:** los menús de cada red cambian con frecuencia. Cada guía lo dice y muestra "Última verificación: sin verificar" hasta la revisión de D-18. No se inventan procedimientos oficiales.
- **Vía oficial:** se mencionan de forma general la Policía Cibernética y la Fiscalía o el Ministerio Público de cada estado.
- **Ley Olimpia:** se menciona cuando hay contenido íntimo difundido sin consentimiento. Queda **sujeto a revisión legal**.

## Orden de trabajo
1. Contactos (RF-13), guía de cómo denunciar (RF-11), y generador de denuncia con sus formatos (RF-10 y RF-12).
2. Aviso por mensaje (RF-14), que depende de los contactos.
3. QA, revisión de seguridad y documentación.

**Forma de trabajo:** sin agentes ni Git, por instrucción del responsable.
