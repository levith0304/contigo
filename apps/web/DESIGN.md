---
name: Contigo
description: Apoyo ante el acoso digital, sin cuenta ni internet, que te habla como una amiga en un chat tranquilo.
colors:
  lavender: "#6a4bb4"
  lavender-night: "#7759c6"
  lavender-ink: "#5e3fa8"
  lavender-mist: "#cdb8f5"
  lilac-ground: "#f5f1fa"
  lilac-wash: "#ece5f6"
  hairline-lilac: "#e1d8ee"
  plum-ink: "#241c33"
  plum-muted: "#5b5070"
  field-border: "#8a7fa0"
  paper: "#ffffff"
  night-ground: "#15111d"
  night-surface: "#211a2c"
  night-wash: "#2b2238"
  night-hairline: "#33293f"
  night-text: "#eee9f5"
  night-muted: "#bdb3cf"
  sticker-yellow: "#f2b84b"
  sos-red: "#e0533d"
  success-green: "#1f6b45"
  warn-amber-text: "#6b4200"
  warn-amber-bg: "#fff1d6"
  danger-red: "#9a2b2b"
typography:
  headline:
    fontFamily: "Nunito, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1.2
    letterSpacing: "-0.01em"
  title:
    fontFamily: "Nunito, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    lineHeight: 1.2
  body:
    fontFamily: "Nunito, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  body-strong:
    fontFamily: "Nunito, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.5
  label:
    fontFamily: "Nunito, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 800
    letterSpacing: "0.08em"
rounded:
  sm: "8px"
  md: "12px"
  lg: "18px"
  bubble: "22px"
  tail: "6px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  base: "16px"
  lg: "24px"
  xl: "32px"
components:
  reply-bubble:
    backgroundColor: "{colors.lavender}"
    textColor: "{colors.paper}"
    rounded: "{rounded.bubble}"
    padding: "24px"
  incoming-bubble:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.plum-ink}"
    rounded: "{rounded.bubble}"
    padding: "12px 16px"
  button-primary:
    backgroundColor: "{colors.lavender}"
    textColor: "{colors.paper}"
    rounded: "{rounded.lg}"
    height: "60px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.plum-ink}"
    rounded: "{rounded.lg}"
    height: "60px"
  button-disabled:
    backgroundColor: "{colors.lilac-wash}"
    textColor: "{colors.plum-muted}"
    rounded: "{rounded.lg}"
  sos-chip:
    backgroundColor: "{colors.plum-ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    height: "56px"
  pinned-list:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.plum-ink}"
    rounded: "{rounded.lg}"
  avatar:
    backgroundColor: "{colors.lilac-wash}"
    textColor: "{colors.lavender-ink}"
    rounded: "{rounded.md}"
    size: "40px"
  sticker:
    backgroundColor: "{colors.sticker-yellow}"
    textColor: "{colors.plum-ink}"
    rounded: "14px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.plum-ink}"
    rounded: "{rounded.md}"
    height: "56px"
---

# Design System: Contigo

## Overview

**Creative North Star: "Conversación de confianza"**

Contigo habla como una amiga en un chat tranquilo: la ayuda llega en mensajes cortos, no en menús. Cada pantalla abre con lo que Contigo te dice (el título vive dentro de una burbuja entrante), la acción principal es tu respuesta rápida en lavanda, y el resto se agrupa como chats fijados con su ícono. Los pasos de una guía llegan como un hilo de mensajes numerados; los logros se pegan como stickers.

Es una app para personas con miedo o prisa (mujeres jóvenes y adolescentes en México). La calma se logra con rapidez y orden, no con alarma: la urgencia (911) es una ficha de tinta con el teléfono en rojo, nunca un bloque rojo. El mundo parte del logo (una "C" de manos que abrazan un corazón, en lilas) y rechaza dos cosas: la lista gris uniforme de ajustes del sistema y la app de bienestar pastel con tarjetas flotantes.

**Key Characteristics:**
- Burbujas propias: esquina amplia (22 px) y una esquina chica (6 px) hacia quien habla; contorno de línea fina, sin sombras de tarjeta.
- Un solo color de acción y de estado activo: la lavanda del logo.
- Amarillo sticker solo para logros y monedas.
- Jerarquía por peso (Nunito 800) y versalitas, con pocas medidas de letra.
- Números fijos como índice (temas 1-5, lecciones 1.1, 1.2) y tiras de etapas a la misma escala para el avance.
- Oscuro "noche": rellenos profundos con texto claro, nunca bloques pastel.

## Colors

Lilas tomados del logo sobre una tinta ciruela profunda; un amarillo sticker como único acento cálido.

### Primary
- **Lavanda del logo** (#6a4bb4; en oscuro #7759c6): botones principales, burbuja de respuesta ("Me están acosando"), números de pasos, opción elegida, segmentos de avance hechos, selección de texto y cursor. Blanco encima: 6.4:1 (claro), 5.2:1 (oscuro).
- **Lavanda tinta** (#5e3fa8; en oscuro #cdb8f5): texto y enlaces en lavanda sobre el fondo; íconos dentro de los cuadros de avatar.

### Secondary
- **Amarillo sticker** (#f2b84b): saldo de monedas, monto ganado en el historial, sticker "+10" al ganar. Texto siempre ciruela (9.1:1).

### Neutral
- **Fondo lila** (#f5f1fa / noche #15111d): fondo de la app.
- **Papel** (#ffffff / noche #211a2c): burbujas, listas fijadas, tarjetas, campos.
- **Lila lavado** (#ece5f6 / noche #2b2238): avatares, nota de sistema (hora anotada), estado presionado, botón deshabilitado.
- **Línea fina lila** (#e1d8ee / noche #33293f): separadores y contornos decorativos.
- **Tinta ciruela** (#241c33 / noche #eee9f5): texto. 14.6:1 y 15.6:1 contra el fondo.
- **Ciruela apagada** (#5b5070 / noche #bdb3cf): texto secundario (≥ 6.6:1).
- **Borde de campo** (#8a7fa0 / noche #8c819f): bordes de campos y controles (3.7:1 y 4.6:1).

### Estados
- **Rojo SOS** (#e0533d): solo el ícono del teléfono del 911.
- **Verde éxito** (#1f6b45), **ámbar aviso** (#6b4200 sobre #fff1d6), **rojo peligro** (#9a2b2b): estados de resultado, avisos y acciones irreversibles.

### Named Rules
**The One Lavender Rule.** La lavanda es el único color de acción y de estado activo. Nada más compite por "esto es lo que puedes tocar".
**The No Red Block Rule.** El rojo nunca llena una superficie de ayuda; en el 911 vive solo en el ícono.
**The Sticker Is Earned Rule.** El amarillo aparece solo cuando algo se ganó o se cuenta (monedas). Nunca como decoración.

## Typography

**Display/Body Font:** Nunito (variable 200-1000, alojada en `src/assets/fonts/nunito-latin.woff2`), con `system-ui` de respaldo.

**Character:** Redondeada como el nombre del logo, cálida y muy legible en tamaños chicos. Una sola familia: la jerarquía la da el peso.

### Hierarchy
- **Headline** (800, 1.875rem, 1.2): el h1 de cada pantalla, dentro de la burbuja de Contigo en Inicio y la guía inmediata; suelto en las demás (1.5rem).
- **Title** (800, 1.25rem, 1.2): títulos de sección y de tarjeta.
- **Body strong** (600-800, 1.125rem): filas de lista, verbo de cada paso, etiquetas de opción.
- **Body** (400, 1rem, 1.5): texto de lectura (lecciones, guías).
- **Label** (800, 0.875rem, +0.08em, MAYÚSCULAS): títulos de grupo ("AYUDA AHORA", "QUÉ HACER AHORA").

Cifras tabulares en toda la app (hora, saldo, "Parte 1 de 3").

### Named Rules
**The Weight Not Size Rule.** Para subir de rango, primero sube el peso o usa versalitas; agrega una medida nueva solo si el peso no alcanza.

## Layout

Columna única de lectura de 30 rem (480 px) con márgenes de 16 px. En pantallas de 600 px o más, la app se presenta como un teléfono centrado sobre el fondo lila (decisión de la Fase 1). Ritmo: 16 px entre bloques; 24 px en las pantallas de conversación; burbujas seguidas a 8 px. Las burbujas entrantes ocupan hasta 88 %, la respuesta 92 % alineada a la derecha. Áreas táctiles: 48 px mínimo, 56 px cómodas, botones de 60 px.

## Elevation & Depth

Plano por defecto: la profundidad se da con capas tonales (fondo lila → papel → lila lavado) y líneas finas. Solo dos sombras existen.

### Shadow Vocabulary
- **Lift** (`box-shadow: 0 12px 28px rgb(106 75 180 / 0.24)`): solo la burbuja de respuesta principal.
- **Sticker** (`box-shadow: 0 3px 8px rgb(36 28 51 / 0.18)`): stickers y saldo, para que se vean "pegados".

### Named Rules
**The Flat Bubble Rule.** Burbujas, listas y tarjetas no llevan sombra; las separa su contorno fino y el tono.

## Shapes

Esquinas generosas y redondeadas, coherentes con el logo. Burbujas: 22 px con una esquina de 6 px hacia quien habla (Contigo a la izquierda arriba; la usuaria a la derecha abajo). Listas y tarjetas: 18 px. Campos: 12 px. Fichas (911) y títulos de pastilla: completamente redondas. Números de paso: círculos de 28 px.

## Components

- **Burbuja entrante** (`.bubble`, `.steps__item`): papel, contorno fino, esquina chica arriba a la izquierda. Los pasos llevan su número en un círculo lavanda.
- **Respuesta principal** (`.help-btn`): lavanda llena, texto blanco 800, alineada a la derecha, esquina chica abajo a la derecha, sombra Lift, pulso suave 3 veces al llegar (sin pulso con movimiento reducido).
- **Ficha 911** (`.btn--emergency`): tinta ciruela (en oscuro, lila claro) con texto 800 y el teléfono en rojo SOS. Junto a la conversación es una pastilla alineada a la derecha; en otras pantallas ocupa el ancho.
- **Lista fijada** (`.pinned`, `.list`): grupo de papel con esquinas de 18 px y separadores de línea fina; filas de 56 px con avatar (cuadro lila lavado con ícono, número o sticker), texto 600 y flecha. Presionada: lila lavado.
- **Tira de etapas** (`.strip`): segmentos de 6 px de la misma escala; hecho = lavanda, actual = contorno lavanda, pendiente = línea fina. Siempre acompañada del avance en texto.
- **Sticker** (`.sticker`, `.balance strong`, `.ledger__amount`): amarillo con borde de papel de 3 px, giro de -4° a -6°.
- **Nota de sistema** (`.chat-note`): pastilla centrada lila lavada, como la fecha en un chat (hora anotada).
- **Botones**: primario lavanda; secundario papel con borde de campo; deshabilitado lila lavado con borde punteado y texto apagado (nunca un botón "vacío").
- **Opción** (`.option`): papel con borde de campo; elegida: borde lavanda de 2 px y fondo lila.
- **Aviso de contenido** (`.content-mark`): nota al pie con línea fina superior, en texto apagado. Nunca una caja de color.

## Do's and Don'ts

- **Do** abrir las pantallas de ayuda con lo que Contigo dice, en burbuja, y poner la acción principal como respuesta.
- **Do** mantener la lavanda como único color de acción; el amarillo solo para logros.
- **Do** acompañar cada dibujo de avance (tira, sticker) con el texto equivalente para lectores de pantalla.
- **Don't** imitar a WhatsApp ni a otra red: nada de verde, palomitas, avatares de personas ni fondos con patrón.
- **Don't** llenar de rojo un botón de ayuda o emergencia.
- **Don't** usar barras de color a un solo lado de una caja, sombras de tarjeta, degradados en texto, emojis como íconos ni eyebrows sobre los títulos.
- **Don't** animar la Salida rápida: es instantánea. Todo movimiento se apaga con `prefers-reduced-motion`.
- **Don't** mostrar la marca o el logo en el modo discreto (Calculadora).
