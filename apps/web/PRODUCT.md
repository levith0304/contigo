# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Principal (confirmado por el responsable, 2026-11-18):** mujeres jóvenes y adolescentes, de 13 a 30 años, en México, que viven acoso digital (mensajes ofensivos, perfiles falsos, difusión de contenido íntimo, amenazas). También cualquier persona que lo viva.
- **Situación de uso:** a menudo con miedo o prisa, desde el teléfono, a veces con la persona que acosa cerca. Puede haber menores de edad (RNF-3).
- **Trabajo que vienen a hacer:** saber qué hacer ahora, pedir ayuda, guardar pruebas y, si lo deciden, preparar una denuncia. Con calma, aprender a reconocer el acoso.

## Product Purpose

PWA de apoyo ante el acoso digital. Da ayuda inmediata (guía de qué hacer, líneas de ayuda, botón de emergencia), un expediente cifrado en el teléfono con evidencias, exportación a PDF y formatos de denuncia, contactos de confianza, una Academia con evaluaciones y monedas, y verificadores de perfiles y enlaces. Éxito: que la persona encuentre ayuda en pocos toques y conserve pruebas útiles sin exponerse.

## Positioning

**Ayuda sin cuenta ni internet** (lo que el diseño nunca debe perder, confirmado por el responsable): las guías, las líneas de ayuda y el registro funcionan sin conexión, sin crear cuenta y siempre gratis. La cuenta (Fase 6) es opcional y solo respalda el progreso.

## Operating Context

- Se abre desde el navegador del teléfono o instalada como app. Puede instalarse con nombre e ícono neutros ("Calculadora").
- El botón "Me están acosando" es la entrada principal; la guía se alcanza en un toque y el registro con fecha y hora en tres como máximo (RF-01, RNF-6).
- La salida rápida ("Salir") está en todas las pantallas y cambia al instante a una pantalla neutra (RF-04).
- El expediente y los contactos piden PIN; la ayuda nunca.
- Contenido en español de México, con tuteo.

## Capabilities and Constraints

- **Rutas, lógica, APIs y funciones existentes no cambian** con el trabajo visual.
- **Sin conexión:** todo el contenido de ayuda y la Academia van empaquetados (RF-36, D-16). Nada visual puede depender de la red.
- **Seguridad del navegador (CSP):** solo recursos del propio sitio: sin fuentes, imágenes ni scripts externos (`font-src 'self'`, `connect-src 'self'`). Cualquier fuente debe ir alojada en la app y precacheada.
- **Modo discreto (RF-15):** en modo "Calculadora" no pueden aparecer la marca, el logo ni palabras como "acoso" en títulos de pestaña, íconos o notificaciones. Las rutas y títulos de documento son opacos.
- **Salida rápida:** instantánea, sin animación.
- **Rendimiento:** JavaScript inicial ≤ 150 KB comprimido (hoy ~125 KB); carga < 3 s en 4G lento (AC-1.8).
- **Temas:** claro y oscuro según el teléfono; el selector propio de tema y tamaño de letra es de la Fase 7 (RF-33).
- **Pendiente de producto:** revisión humana del contenido (D-18), hospedaje y dominio neutro (D-17).

## Brand Commitments

- **Nombre:** "Contigo". Se conserva.
- **Logo actual (se conserva, confirmado):** una "C" formada por dos manos que abrazan un corazón, en lilas y violetas, con el nombre en letra redondeada y un corazón sobre la "i". Archivos: `public/icons/contigo.svg`, `contigo-*.png`.
- **Tono:** tuteo mexicano, calmado, sin alarmismo, frases cortas, verbos concretos, sin culpar (`docs/design/direccion-visual.md` §1.2).
- **Discreción:** sin sonidos, sin vibración, sin imágenes llamativas.

## Evidence on Hand

- Requisitos: `docs/requerimientos.md` (38 RF, 9 RNF). Dirección visual de la Fase 0: `docs/design/direccion-visual.md`.
- Contenido real: guías, directorio (2 líneas), 5 temas de la Academia en borrador sin verificar (D-18).
- **No existen** testimonios, cifras de uso, fotografías ni ilustraciones propias. No se deben inventar.

## Product Principles

1. **La ayuda primero:** lo urgente se alcanza en pocos toques, sin cuenta, sin internet y gratis.
2. **Calma antes que urgencia:** la urgencia se resuelve con rapidez, no con alarma visual.
3. **Discreción por defecto:** nada debe delatar la app a quien mire el teléfono.
4. **Control para la usuaria:** siempre hay salida; nada se borra, envía ni gasta sin confirmar.
5. **Honestidad sobre los límites:** decir qué protege la app y qué no.

## Accessibility & Inclusion

- Objetivo: WCAG 2.2 AA (`direccion-visual.md` §2.7). Pruebas automáticas con axe-core en Edge: 0 infracciones críticas o graves.
- Objetivos táctiles de 48 a 72 px; foco visible; movimiento reducido respetado; lenguaje sencillo (RNF-9).
- Usuarias jóvenes y adolescentes, posiblemente con estrés: lectura fácil y una acción principal por pantalla.
