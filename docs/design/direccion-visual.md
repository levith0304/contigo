# Contigo — Dirección visual y flujos críticos de UX (FASE 0)

> Rol: `ui-ux-designer` (subagente genérico con ese rol). Fase 0: solo especificación; no hay código de funcionalidades.
> Fuente de verdad: `docs/requerimientos.md` (38 RF + 9 RNF). Fecha: 2026-11-06.
> Etiquetas: **[CONFIRMADO]** viene del documento · **[SUPOSICIÓN]** lo asumo y hay que validarlo · **[PROPUESTA]** decisión de diseño mía · **[PENDIENTE]** necesita decisión del usuario · **[NO VERIFICADO]** no lo comprobé.
> Complemento: `design-tokens.json` (mismos valores de color, tipografía, espacio y radios).

---

## 0. Resumen ejecutivo

1. **PIN y ayuda inmediata chocan** (RF-16 vs RF-01/RNF-6). Se diseñan dos variantes. **Recomendación [PROPUESTA]: Variante A** (ayuda siempre libre; PIN solo para expediente y contactos). La variante B no cumple "máximo tres toques" ni siquiera contando el teclado del PIN como un solo paso. Requiere cambiar el texto de RF-16 → **[PENDIENTE] decisión del usuario (BLOQUEANTE)**.
2. **Salida rápida (RF-04)**: botón fijo en la barra global, a la derecha, en todas las pantallas (también PIN). Reemplaza la entrada del historial, sin animación, sin "Contigo" en el título. **[PROPUESTA]** pantalla neutra = calculadora funcional.
3. **Modo discreto (RF-15)**: 3 conceptos (Calculadora, Bloc de notas, Clima) además de la versión "Contigo". El documento **no define** si cambia solo nombre/ícono o también la UI → **[PENDIENTE]**. Propongo Nivel 1 (nombre, ícono, splash, títulos, notificaciones, PDF) como base.
4. **Accesibilidad**: el documento no fija nivel. **[PROPUESTA]** WCAG 2.2 AA. Los contrastes de la paleta se calcularon con script (sección 2.2).
5. **Tono**: sobrio, calmado, tuteo mexicano, sin alarmismo, sin rojo dominante, sin tecnicismos (RNF-9).

---

## 1. Dirección visual

### 1.1 Principios [PROPUESTA]

| # | Principio | Cómo se traduce | Req. |
|---|-----------|-----------------|------|
| 1 | **Calma antes que urgencia** | Fondos cálidos neutros, azul-verdoso apagado como color de acción, mucho espacio en blanco. La urgencia se resuelve con *rapidez* (pocos toques), no con color estridente. | RNF-9, RNF-6 |
| 2 | **Una cosa por pantalla** | Una acción principal por pantalla, texto corto, pasos numerados. Pensado para alguien con estrés y poca atención. | RNF-9, RF-03 |
| 3 | **Control para la usuaria** | Siempre hay salida: "Volver", "Salir", "Cancelar". Nada se borra ni se envía sin confirmar. | RF-04, RF-14, RF-18 |
| 4 | **Discreción por defecto** | Sin sonidos, sin vibración, sin imágenes llamativas, sin la palabra "acoso" en títulos de pestaña, notificaciones ni nombres de archivo. | RF-15, RF-17 |
| 5 | **Honestidad sobre los límites** | Decir con claridad qué protege la app y qué no (por ejemplo: "borrar datos del navegador borra tu registro"). | RF-08, RF-19 |
| 6 | **Ayuda siempre a la mano, sin condiciones** | Sin cuenta, sin pagos, sin registro previo, funciona sin conexión. | RF-01, RF-02, RNF-5, RNF-7 |

### 1.2 Tono de voz y microcopy (español de México) [PROPUESTA]

- **Tuteo** ("tú"), nunca "usted" ni voseo. Frases de 12–15 palabras o menos. Voz activa.
- **Validar sin dramatizar**: "Lo que estás viviendo importa." "No es tu culpa." Sin diagnósticos ni etiquetas ("víctima" se usa lo menos posible en la UI).
- **Decir qué pasa y qué sigue**: "Se guardó en este teléfono. Nadie más lo ve."
- **Verbos concretos** en botones: "Anotar lo que pasó", "Llamar", "Guardar", "Borrar todo".
- **Palabras: usar / evitar** (RNF-9, "sin tecnicismos"):

| Evitar | Usar |
|--------|------|
| cifrado, encriptación | "protegido en este teléfono" / "solo se abre con tu PIN" |
| caché, offline, service worker | "sin internet", "ya está guardado en tu teléfono" |
| sincronizar, respaldo en la nube | "guardar una copia en tu cuenta" |
| evidencia (jerga legal) | "pruebas (capturas, fotos, enlaces)"; la primera vez "evidencias" entre paréntesis |
| expediente | **[PENDIENTE]** probar "Mi carpeta" o "Mi registro" contra "Mi expediente" (RF usa "expediente") en pruebas con personas (RNF-9) |
| error 500, fallo de red | "No pudimos conectarnos. Tus guías y líneas de ayuda siguen aquí." |
| ¡URGENTE!, ¡PELIGRO!, mayúsculas sostenidas, signos de exclamación múltiples | frases tranquilas, un solo énfasis |

- **Qué evitar siempre**: alarmismo (sirenas, triángulos de advertencia, parpadeos, cuentas regresivas que presionen), **rojo dominante** (el rojo/ladrillo solo en acciones destructivas y con texto explícito), lenguaje técnico, culpar ("deberías haber…"), prometer protección absoluta, emojis decorativos, ilustraciones de violencia o de personas llorando.
- **Ejemplos de microcopy** [PROPUESTA]:

| Situación | Texto |
|-----------|-------|
| Botón principal (RF-01) | **Me están acosando** · subtexto: "Te guío paso a paso. Es gratis." |
| Inicio de guía | "Respira. Estás en un lugar seguro. Empecé a anotar la hora: **6 nov 2026, 9:14 p. m.**" |
| Pasos inmediatos (RF-03) | "1. No respondas. 2. No borres nada. 3. Toma capturas de pantalla. 4. Bloquea si te sientes lista." |
| Guardado | "Guardado en este teléfono." |
| Sin internet | "Sin internet. Las guías y las líneas de ayuda siguen disponibles." |
| PIN incorrecto | "PIN incorrecto. Te quedan 2 intentos antes de una pausa." |
| Pausa por intentos | "Espera 5 minutos para intentar de nuevo." (sin mencionar "bloqueo", "seguridad" ni "ataque") |
| Aviso de pérdida (RF-08) | "Si borras los datos del navegador o desinstalas la app, se borra tu registro. Descarga una copia en PDF de vez en cuando." |
| Sin cuenta (RNF-5) | "No necesitas cuenta para pedir ayuda ni para anotar lo que pasó." |
| Salida rápida (tooltip/lector de pantalla) | "Salir ahora. Te lleva a una pantalla de calculadora." |

### 1.3 Identidad [PROPUESTA]

- No existe marca/logotipo en el documento. Se propone un **wordmark tipográfico** "Contigo" con fuente del sistema en peso medio, sin símbolo, y un **ícono concepto**: dos círculos abiertos que se tocan en un borde (compañía), color primario sobre fondo cálido. Original, sin referencias a marcas existentes. **[PENDIENTE]** si el equipo tiene marca propia.
- Iconografía de interfaz: trazo de 2 px, esquinas redondeadas, set propio mínimo (flecha, casa, candado, llamar, escribir, check, x, cámara, enlace). **No se dibujan aquí íconos finales**; solo conceptos. Evitar íconos de alerta (triángulo, sirena, escudo con exclamación).
- Fotografía/ilustración: ninguna en flujos de ayuda. En Academia (RF-20) solo ilustración abstracta suave. **[PENDIENTE]** alcance de Academia en diseño.

---

## 2. Sistema de diseño base

Valores completos en `design-tokens.json`.

### 2.1 Paleta (claro y oscuro, RF-33) [PROPUESTA]

| Token | Claro | Oscuro | Uso |
|-------|-------|--------|-----|
| bg | `#F7F5F2` | `#11171B` | Fondo de página |
| surface | `#FFFFFF` | `#1A2227` | Tarjetas, hojas |
| surfaceAlt | `#EDEAE5` | `#232D33` | Zonas secundarias |
| text | `#1E2A30` | `#E9EEF0` | Texto principal |
| textMuted | `#46555D` | `#B2BEC4` | Texto de apoyo |
| primary / onPrimary | `#1D5C70` / `#FFFFFF` | `#86C8DB` / `#0A1A20` | Botón de ayuda y acciones principales |
| link | `#1A5470` | `#9ED5E6` | Enlaces |
| exit / onExit | `#2B3640` / `#FFFFFF` | `#D9E0E4` / `#11171B` | **Botón de salida rápida** (neutro, no rojo) |
| border | `#7C8A91` | `#7F8E96` | Bordes de campos y controles |
| focus | `#1747B8` | `#8FB4FF` | Anillo de foco |
| danger / onDanger | `#9A2B2B` / `#FFFFFF` | `#F0A3A3` / `#2A0B0B` | Solo acciones destructivas (RF-18, RF-32) |
| warnBg / warnText | `#FFF1D6` / `#6B4200` | `#33270F` / `#F2D49A` | Avisos de atención (pérdida de PIN, límites) |
| infoBg / infoText | `#E3EFF3` / `#17485A` | `#16303A` / `#B8E2EF` | Aviso sin conexión, información |
| success | `#1F6B45` | `#8FD2AB` | Confirmaciones |

Racional: el color de acción es azul-verdoso apagado (calma); el botón de salida es gris-pizarra para que sea visible pero **no parezca emergencia**; el ladrillo `danger` queda reservado a "Borrar".

### 2.2 Contrastes (calculados)

**Método**: calculé la razón de contraste con la fórmula WCAG 2.x (luminancia relativa sRGB, (L1+0.05)/(L2+0.05)) en un script de Python 3 ejecutado en esta sesión (2026-11-06). Verifica **solo los pares listados**, no el renderizado real, antialiasing, ni modos de alto contraste del sistema **[NO VERIFICADO]**.

| Par | Claro | Oscuro | Umbral AA |
|-----|-------|--------|-----------|
| text / bg | 13.50 | 15.45 | 4.5 |
| text / surface | 14.69 | 13.79 | 4.5 |
| textMuted / bg | 7.10 | 9.51 | 4.5 |
| textMuted / surface | 7.73 | 8.49 | 4.5 |
| onPrimary / primary | 7.45 | 9.56 | 4.5 |
| onExit / exit | 12.32 | 13.54 | 4.5 |
| onDanger / danger | 7.62 | 9.10 | 4.5 |
| warnText / warnBg | 7.82 | 10.20 | 4.5 |
| infoText / infoBg | 8.48 | 9.99 | 4.5 |
| link / bg | 7.58 | 11.28 | 4.5 |
| border / bg (componente) | 3.27 | 5.34 | 3.0 |
| border / surface (componente) | 3.56 | 4.77 | 3.0 |
| focus / bg (componente) | 7.34 | 8.73 | 3.0 |
| success / bg | 5.94 | 10.30 | 4.5 |

Todos los pares calculados cumplen. Los temas del modo discreto también se calcularon (ver `design-tokens.json`, `discretoTemas`): todos ≥ 6.5 en pares de texto/acento.

### 2.3 Tipografía [PROPUESTA]

- **Familia**: pila del sistema `system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Helvetica Neue", Arial, sans-serif`. **Sin CDN externos ni Google Fonts** (consistente con RNF-1 y con el aviso RF-19 que solo declara enviar enlaces a Google). Si luego se quiere una fuente propia, debe ser **autohospedada** y precacheada (RF-36). **[PENDIENTE]**.
- **Escala a 100 %** (px): caption 14 · body 16 · bodyLarge 18 · h3 20 · h2 24 · h1 28 · display 34. Interlineado 1.5 (cuerpo) / 1.25 (títulos). Campos de formulario ≥ 16 px (evita zoom automático en iPhone).
- **Tamaño de texto (RF-33)**: el documento solo dice "cambiar el tamaño del texto". **[PROPUESTA]** 3 niveles: Normal (×1), Grande (×1.25), Muy grande (×1.5); el diseño debe soportar hasta ×2 sin perder contenido ni funciones (WCAG 1.4.4). Se aplica con unidades relativas (rem) y se guarda en el dispositivo (RF-33). **[PENDIENTE]** confirmar niveles.
- Modo oscuro: **[PROPUESTA]** seguir la preferencia del sistema por defecto y ofrecer interruptor Claro / Oscuro / Automático (RF-33).

### 2.4 Espaciado, radios, objetivos táctiles [PROPUESTA]

- **Espaciado** (base 4 px): 4, 8, 12, 16, 24, 32, 48, 64. Margen lateral de página 16 px. Separación mínima entre objetivos táctiles 8 px.
- **Radios**: 8 (campos, chips), 12 (botones, tarjetas), 16 (hojas inferiores), píldora 999.
- **Objetivos táctiles**: mínimo **48×48 px** (WCAG 2.2 exige 24 px, criterio 2.5.8; se propone 48 por uso con estrés y manos temblorosas). Cómodo 56. Botón de ayuda ≥ 72 px de alto y ancho completo. Botón de salida ≥ 72×48. Teclas del PIN 64 px.
- **Layout**: mobile-first desde 360 px (RNF-8), sin scroll horizontal, respeto de áreas seguras (notch, barra de gestos).

### 2.5 Estados [PROPUESTA]

Por-componente: normal · foco visible (anillo 3 px `focus`, offset 2) · presionado · deshabilitado · cargando · error · éxito. **Ningún estado se comunica solo con color** (WCAG 1.4.1): se añade texto, ícono o borde. Los botones de ayuda y salida **nunca** se deshabilitan. Respetar `prefers-reduced-motion`; transiciones ≤ 200 ms; la salida rápida no tiene ninguna (0 ms).

### 2.6 Componentes base

**a) Botón de ayuda "Me están acosando" (RF-01)**
- Ancho completo, alto ≥ 72, fondo `primary`, texto `onPrimary` 20 px peso medio, subtexto 14 px. Radio 12. Sin sombras llamativas, sin animación de pulso, sin rojo.
- En la pantalla principal, en la mitad superior (alcanzable con el pulgar y visible sin desplazar).
- En modo discreto la etiqueta puede cambiar ("Necesito apoyo") **[PENDIENTE]** (RF-01 nombra el botón "Me están acosando").

**b) Botón de salida rápida (RF-04)**
- Texto **"Salir"** + ícono simple (flecha hacia fuera; original). Fondo `exit`, texto `onExit`, ≥ 72×48. Ver sección 4.
- Fijo en la barra global, extremo derecho, mismo lugar en **todas** las pantallas.

**c) Barra global (RF-04, RF-19)**
- Fija arriba, alto 56 px, sobre toda interfaz, incluidos diálogos y la pantalla de PIN. z-index máximo.
- Contenido, izquierda → derecha: `[← Atrás / Inicio]` · título de la pantalla (sin "Contigo" en modo discreto) · `[Privacidad]` (RF-19) · `[Salir]` (RF-04).
- A 360 px: atrás 48 + título flexible (se trunca con elipsis, nunca empuja los botones) + Privacidad 48 (ícono + etiqueta accesible) + Salir 72.
- Con texto Muy grande (×1.5) la barra crece en alto en vez de ocultar botones; Salir y Privacidad nunca se esconden en un menú.

**d) Tarjetas de guía (RF-03, RF-11)**
- Una tarjeta = un paso: número grande, verbo en negrita, máximo 2–3 líneas, enlace "Ver más" opcional. Opción de marcar "Hecho" (solo local). Tipo de acoso (mensajes ofensivos, perfil falso, difusión de contenido íntimo, amenazas) como 4 botones grandes, texto de 18 px, sin íconos dramáticos.

**e) Formularios (RF-05, RF-06, RF-13, RF-29/30)**
- Etiqueta arriba, ayuda breve debajo, marca textual **"Obligatorio"** (RF-05: fecha y descripción). Campos de fecha/hora nativos del sistema. Errores en línea + resumen arriba; texto comprensible (RNF-9). Teclado correcto por campo (`tel`, `url`, `numeric`). Autocompletar desactivado en descripción y datos del agresor.
- Botón principal al pie, siempre visible (barra inferior fija).

**f) Diálogos de doble confirmación (RF-18, RF-32)** [PROPUESTA]
- **Paso 1** (hoja): título "¿Borrar todo lo que guardaste?", lista de qué se borra y "No se puede deshacer". Botones: **Cancelar** (principal, foco inicial) y "Continuar" (secundario).
- **Paso 2** (diálogo): "Confirma una vez más". Para RF-18, escribir la palabra **BORRAR**; alternativa accesible: mantener presionado 3 s. Botón "Borrar todo" en `danger` solo aquí. Resultado: pantalla de confirmación "Listo. Se borró todo lo guardado en este teléfono."
- RF-32 (cuenta): mismo patrón; texto aparte: "Tus datos en este teléfono solo se borran si tú lo decides" con casilla separada, sin marcar por defecto **[CONFIRMADO RF-32]**.
- La barra global y Salir permanecen visibles dentro de los diálogos.

**g) Aviso sin conexión (RF-36, RNF-7)**
- Banda fina bajo la barra, color `infoBg/infoText` (**no** es advertencia): "Sin internet. Las guías y las líneas de ayuda siguen disponibles." Se oculta al volver la conexión. Funciones que requieren internet (verificador de enlaces RF-24, cuenta, pagos) muestran en su lugar: "Esto necesita internet. Inténtalo cuando tengas conexión." No bloquea nada de ayuda.

**h) Otros** [PROPUESTA]: toast de guardado (`role=status`, 4 s), hoja inferior para PIN, chips de plataforma (RF-05), lista de línea de tiempo (RF-07), tarjetas de línea de ayuda con botones "Llamar" y "Escribir" (RF-02).

### 2.7 Accesibilidad (nivel objetivo) [PROPUESTA]

- **Nivel objetivo: WCAG 2.2 AA.** El documento no lo define → **[PENDIENTE]** confirmar. RNF-9 pide facilidad de uso incluso con estrés y distintos niveles de experiencia.
- Medidas: `lang="es-MX"`; contraste calculado (2.2); foco visible; orden de tabulación lógico; etiquetas de formulario asociadas; mensajes dinámicos con `aria-live`; no usar solo color; objetivos ≥ 48 px; sin límites de tiempo ni parpadeos; `prefers-reduced-motion`; lectura sencilla (meta: nivel de secundaria o menor); modo oscuro y texto ampliable (RF-33).
- **No verificado**: pruebas con TalkBack/VoiceOver, ampliación de pantalla, daltonismo real, o auditoría automática; **[NO VERIFICADO]**. Se recomiendan pruebas con personas (RNF-9: ≥ 80 % completa el flujo de ayuda sin asistencia, valor propuesto en el documento).

---

## 3. Flujo "Me están acosando" (RF-01, RNF-6)

### 3.1 Definiciones de conteo [SUPOSICIÓN]

- **Toque** = una pulsación sobre un control en pantalla, contada **desde la pantalla de inicio de la app ya abierta** (el toque para abrir el ícono en el teléfono no se cuenta; si se cuenta, súmese 1 a todo).
- Los dígitos del PIN se cuentan **aparte** para mostrar ambos criterios. **[PENDIENTE]**: si el usuario considera "introducir el PIN" como 1 toque, 0 o N.
- RF-01 pide: con **un solo toque** abre la guía **y** permite iniciar el registro con fecha y hora; alcanzable en **máximo tres toques**. Lo interpreto como: toque 1 abre la guía y fija fecha/hora; toques 2–3 completan el registro mínimo. **[SUPOSICIÓN]**

### 3.2 Wireframes (Variante A, sin PIN o con sesión desbloqueada)

Convención: `[ ]` botón, `‹T1›` número de toque. La barra global aparece en todas las pantallas.

**Pantalla 1 — Inicio**
```
┌──────────────────────────────────────┐
│ Inicio                [Privacidad][Salir]│   <- barra global (fija)
├──────────────────────────────────────┤
│  Hola. Aquí puedes pedir ayuda y     │
│  guardar lo que pasó. Sin cuenta.    │
│                                      │
│ ┌──────────────────────────────────┐ │
│ │  Me están acosando          ‹T1› │ │   <- botón de ayuda (≥72px, primary)
│ │  Te guío paso a paso. Es gratis. │ │
│ └──────────────────────────────────┘ │
│                                      │
│  [ Líneas de ayuda ]  [ Qué hacer ]  │   RF-02 / RF-03
│  [ Mi expediente 🔒 ] [ Contactos 🔒 ]│   candado = pide PIN (var. A)
│  [ Aprender ]         [ Más ]        │
├──────────────────────────────────────┤
│ Inicio · Guías · Expediente · Más    │   navegación inferior [PROPUESTA]
└──────────────────────────────────────┘
```
(El candado se representa con un ícono propio, no emoji.)

**Pantalla 2 — Guía inmediata (se abre con T1; el registro queda "iniciado" con fecha y hora de ese toque)**
```
┌──────────────────────────────────────┐
│ ← Ayuda               [Privacidad][Salir]│
├──────────────────────────────────────┤
│  Respira. Estás en un lugar seguro.  │
│  Empecé a anotar la hora:            │
│  6 nov 2026, 9:14 p. m.   [Cambiar]  │   <- fecha/hora fijadas en T1
│                                      │
│  Qué hacer ahora                     │
│  1  No respondas.                    │
│  2  No borres nada.                  │
│  3  Toma capturas de pantalla.       │
│                                      │
│  ¿Qué está pasando? (opcional)       │   RF-03: por tipo
│  [Mensajes ofensivos] [Perfil falso] │
│  [Contenido íntimo]   [Amenazas]     │
│                                      │
│ ┌──────────────────────────────────┐ │
│ │ Anotar lo que pasó          ‹T2› │ │   <- abre formulario
│ └──────────────────────────────────┘ │
│  [ Llamar a una línea de ayuda ]     │   RF-02 (1 toque más)
└──────────────────────────────────────┘
```

**Pantalla 3 — Registro mínimo (RF-05)**
```
┌──────────────────────────────────────┐
│ ← Anotar lo que pasó  [Privacidad][Salir]│
├──────────────────────────────────────┤
│ Fecha y hora (obligatorio)           │
│ [ 6 nov 2026 ] [ 9:14 p. m. ]        │   prellenado desde T1, editable
│ ¿Qué pasó? (obligatorio)             │
│ [______________________________]     │
│ [______________________________]     │
│ ▸ Más detalles (opcional)            │   plataforma, usuario, enlace
│ ▸ Agregar pruebas (opcional)  RF-06  │
│                                      │
│ ┌──────────────────────────────────┐ │
│ │ Guardar                     ‹T3› │ │
│ └──────────────────────────────────┘ │
└──────────────────────────────────────┘
```
Al guardar → toast "Guardado en este teléfono." + opciones: "Agregar pruebas", "Ver mi línea de tiempo", "Listo".

**Pantalla 3b — Pedir PIN al guardar (solo Variante A con PIN configurado y expediente bloqueado)**
```
┌──────────────────────────────────────┐
│ Ingresa tu PIN        [Privacidad][Salir]│
│  ● ● ● ○                             │
│  [1][2][3]  [4][5][6]  [7][8][9]     │
│  [Borrar] [0] [Entrar]               │
│  Tu texto no se pierde. Se guarda    │
│  al entrar.                          │
│  [ Seguir sin guardar ]              │
└──────────────────────────────────────┘
```

### 3.3 Tabla de toques

| Escenario | Variante A (ayuda libre, PIN solo en expediente/contactos) | Variante B (ayuda tras PIN) |
|-----------|-----------------------------------------------------------|-----------------------------|
| **Sin PIN configurado** | T1 guía + fecha/hora · T2 formulario · T3 guardar → **3 toques** (guía en 1) | Igual que A (**3 toques**; no se obliga a crear PIN para pedir ayuda, ver 3.4) |
| **Con PIN, expediente bloqueado** | T1 guía (libre) · T2 formulario (borrador en memoria) · T3 Guardar → pide PIN: **3 toques + PIN (4–6 dígitos + Entrar = 5–7 toques de teclado)**. La *guía* se alcanza en **1**. | Abrir app → PIN (5–7 toques de teclado) → T1 guía → T2 formulario → T3 guardar = **3 toques + 5–7 de PIN**. La *guía* se alcanza en **6–8 toques**. |
| **Con PIN, ya desbloqueado en la sesión** | 3 toques | 3 toques |
| **Llamar a una línea de ayuda (RF-02)** | T1 "Líneas de ayuda" · T2 "Llamar" = **2** (+ confirmación del sistema telefónico) | PIN (5–7) + 2 = **7–9** |
| **Cumple "máximo tres toques" (RF-01, RNF-6)** | **Sí** para llegar a la ayuda; el guardado con PIN excede si se cuentan dígitos **[PENDIENTE]** | **No** (ni siquiera contando el PIN como 1 paso: guía en 2, guardado en 4) |

### 3.4 Qué ocurre si no hay PIN configurado
- **No se exige crear PIN para pedir ayuda** (RF-01, RNF-5: ninguna función de ayuda ni el registro requieren iniciar sesión/credenciales). [PROPUESTA]
- Tras **guardar el primer incidente**, mostrar una invitación descartable: "Si compartes este teléfono, puedes proteger tu registro con un PIN." [Crear PIN] [Ahora no]. Con advertencia de pérdida del PIN (sección 5.3).
- Sin PIN, la información queda cifrada por el navegador según la arquitectura (RF-08), pero **no protegida de quien use el teléfono desbloqueado**. La UI debe decirlo con claridad: "Sin PIN, quien use este teléfono podría ver tu registro." **[SUPOSICIÓN]** sobre cómo se gestiona la llave sin PIN → ver conflictos (sección 9).

### 3.5 Cómo se inicia el registro con fecha y hora desde la guía (RF-01)
1. **T1** abre la guía y crea un **borrador** `{fecha_hora = ahora}` **[PROPUESTA]**. El texto de pantalla dice la hora anotada.
2. La hora es editable ("Cambiar") porque el incidente pudo ocurrir antes.
3. **T2** abre el formulario con fecha y hora prellenadas; solo falta la descripción (RF-05: fecha y descripción obligatorias).
4. El borrador vive en memoria y, si el expediente está abierto, se autoguarda cada campo; si está bloqueado, se conserva en memoria hasta desbloquear (el cómo es decisión de seguridad/arquitectura, ver sección 9). Si la usuaria usa "Salir" a medias, **[PENDIENTE]** si se pierde el borrador o se conserva cifrado.
5. Si solo abre la guía y no anota nada, **no se crea incidente vacío** [PROPUESTA]: "iniciado" = borrador con hora; se descarta si no se guarda. **[PENDIENTE]** confirmar con el usuario si RF-01 exige que quede un registro persistente al tocar el botón.

### 3.6 Recomendación entre A y B
- **Recomiendo Variante A [PROPUESTA]**: cumple RF-01/RNF-6 y protege lo sensible (expediente, contactos, evidencias). Riesgo: alguien con el teléfono puede abrir la guía y ver que la app existe; se mitiga con el modo discreto (sección 7) y porque en A la guía no muestra datos personales ni guarda qué tipo de acoso se eligió sin PIN.
- La Variante B protege más el "propósito de la app", pero obliga a 6–8 toques en un momento de crisis y contradice dos requisitos de prioridad alta.
- **[PENDIENTE — BLOQUEANTE]** el usuario debe elegir. Si elige A, **RF-16 debe reformularse** ("proteger el expediente y los contactos" en lugar de "expediente y funciones de ayuda"). Híbrido posible: A por defecto + ajuste opcional "Pedir PIN para abrir la app" (es B voluntaria, con aviso del costo de toques).

---

## 4. Salida rápida y pantalla neutra (RF-04)

### 4.1 Posición y comportamiento [PROPUESTA salvo indicación]
- **Posición fija**: extremo derecho de la barra global, mismo lugar en todas las pantallas, incluida la de PIN, diálogos, guía, formularios, aviso de privacidad **[CONFIRMADO RF-04: visible en todas las pantallas]**. Nunca dentro de un menú.
- **Inmediata [CONFIRMADO]**: un toque, **sin confirmación**, **sin animación** (0 ms), sin spinner.
- **Reemplazo del historial**: la navegación debe **reemplazar** la entrada actual (`location.replace`-style) para que el botón "Atrás" no regrese a Contigo. No abre pestaña nueva. Se limpia el estado de pantalla en memoria y **se bloquea el expediente** (si hay PIN) **[PROPUESTA]**.
- **Título**: antes de salir, el título del documento pasa a un valor neutro; la pantalla neutra **no muestra "Contigo"** en título, encabezado ni URL visible de ser posible.
- **Volver a la app**: desde la pantalla neutra, el regreso debe ser discreto (ej. reabrir el ícono; o gesto/entrada secreta). **[PENDIENTE]** definir; no debe haber botón visible "Volver a Contigo".
- **Atajo de teclado** para uso en escritorio (Esc dos veces) **[PROPUESTA, opcional]**.
- Accesibilidad: `aria-label` "Salir ahora"; tamaño ≥ 72×48; contraste 12.32 claro / 13.54 oscuro (calculado).
- Riesgo de toque accidental: se acepta (RF-04 exige inmediatez); la mitigación es el borrador conservado **[PENDIENTE]**.

### 4.2 Tres opciones de pantalla neutra

| Opción | Pros | Contras |
|--------|------|---------|
| **1. Calculadora funcional** (propia, en el mismo origen) | Funciona sin internet (RF-36); creíble y útil; no requiere permisos ni datos falsos; puede servir como "puerta" de regreso (teclear PIN + `=`) **[PENDIENTE]**; coherente con la versión Calculadora de RF-15 | Si la persona instaló la versión "Notas" o "Clima", la calculadora no coincide con el nombre; hay que construirla y probarla bien (una calculadora falsa delata) |
| **2. Clima** (pantalla con pronóstico) | Muy común y creíble en un teléfono | Datos reales exigirían red y ubicación (peor privacidad, RF-19); datos estáticos son falsos y se notan; más trabajo de diseño |
| **3. Página en blanco / buscador externo** | Mínimo esfuerzo; creíble como "estaba buscando algo" | Requiere internet y salir del alcance de la PWA; deja rastro en el historial del navegador y en el proveedor del buscador; en iPhone/Android puede abrir un navegador visible y delatar el cambio; depende de un tercero (RNF-1/RF-19) |

**Recomendación [PROPUESTA]: Opción 1, calculadora funcional**, con un parámetro opcional de que coincida con la versión instalada (Notas → nota genérica, Clima → pantalla simple) **[PENDIENTE]**.

### 4.3 Qué NO resuelve la salida rápida (declararlo en la ayuda/FAQ, RF-34)
- **Selector de aplicaciones recientes (app switcher)**: la miniatura de la última pantalla puede seguir en el sistema. Mitigación parcial **[PROPUESTA]**: al pasar la app a segundo plano, cubrir el contenido con un velo neutro; **no está garantizado en iPhone ni en todos los Android [NO VERIFICADO]**.
- **Historial del navegador**: reemplazar la entrada de sesión no borra el registro global de visitas del navegador (Chrome/Safari). En una PWA instalada es menos visible, pero **[NO VERIFICADO]** el comportamiento en cada navegador. Dar una guía "Cómo borrar el historial de este sitio".
- **Nombre e ícono instalados** (se mitiga con RF-15), notificaciones previas, capturas de pantalla en la galería, el aviso de cámara, copias del portapapeles, cuentas de Google/Apple con respaldo, y el hecho de que el atacante pueda conocer el dominio.
- **No borra datos**: la salida rápida no equivale a "Borrar mis datos" (RF-18).

---

## 5. Pantalla de bloqueo por PIN (RF-16)

### 5.1 Qué muestra [PROPUESTA]
- Barra global completa: **Privacidad** (RF-19) y **Salir** (RF-04) visibles también aquí.
- Título neutro: "Ingresa tu PIN". **Sin wordmark, sin ícono de Contigo y sin la palabra "acoso" en ninguna versión** (en el modo discreto, además, sin el nombre "Contigo").
- Indicador de dígitos (4 a 6 puntos; aparecen conforme se escribe, sin revelar la longitud real al inicio), teclado numérico propio de 3×4 con teclas de 64 px, "Borrar" y **"Entrar"** (no se auto-envía porque el PIN mide 4–6 dígitos **[CONFIRMADO RF-16]**).
- Opcional: "Ver" para mostrar los dígitos (apagado por defecto).
- Enlaces mínimos: "Olvidé mi PIN" y, en Variante A, "Volver al inicio".

```
┌──────────────────────────────────────┐
│ Ingresa tu PIN        [Privacidad][Salir]│
├──────────────────────────────────────┤
│              ● ● ● ○                 │
│        [1]   [2]   [3]               │
│        [4]   [5]   [6]               │
│        [7]   [8]   [9]               │
│     [Borrar] [0] [Entrar]            │
│                                      │
│  [ Olvidé mi PIN ]                   │
└──────────────────────────────────────┘
```

### 5.2 Intentos fallidos y bloqueo temporal (RF-16: "bloqueo temporal tras varios intentos fallidos")
- El documento **no define** cuántos ni cuánto → **[PENDIENTE]**. **[PROPUESTA]**: 5 intentos libres; luego pausas crecientes: 30 s, 1 min, 5 min, 15 min.
- Mensajes (sin lenguaje de seguridad ni de ataque):
  - Intento 1–2: "PIN incorrecto. Inténtalo de nuevo."
  - Intento 3–4: "PIN incorrecto. Te quedan 2 intentos antes de una pausa."
  - Pausa: "Espera 5:00 para intentar de nuevo." con cuenta regresiva en texto y teclado deshabilitado (con texto, no solo color).
- La pausa debe persistir al recargar o cerrar (decisión técnica). Durante la pausa, **Salir y Privacidad siguen activos**.
- Nota sobre RF-16: el PIN "no se guarda en texto plano"; la UI no debe mostrar nunca pistas del PIN.

### 5.3 Advertencia de pérdida de PIN (RF-08) y creación del PIN [PROPUESTA]
- Al **crear** el PIN: pedir dos veces; aviso en `warnBg`: "Si olvidas tu PIN no podemos recuperarlo. Tendrías que borrar los datos de este teléfono y empezar de nuevo." + casilla "Entiendo". Recordar también (RF-08): "Si borras los datos del navegador, se borra tu registro."
- Evitar PIN obvios (0000, 1234) con sugerencia suave, no bloqueo.
- **"Olvidé mi PIN"** → explica que no hay recuperación y conduce a "Borrar mis datos" con la doble confirmación de RF-18.
- Bloqueo automático por inactividad y al ir a segundo plano **[PROPUESTA]**; tiempo **[PENDIENTE]**.

---

## 6. Versiones del modo discreto (RF-15)

### 6.1 Lo que el documento define y lo que no
- **[CONFIRMADO]**: "varias versiones de instalación con nombre e ícono alternativos (por ejemplo, calculadora o notas)"; el nombre y el ícono no deben mencionar acoso; depende de las capacidades del navegador; la versión se elige al instalar.
- **[PENDIENTE — BLOQUEANTE en alcance]**: el documento **no define** si el modo discreto es **solo nombre/ícono** (Nivel 1) o **también la interfaz inicial** disfrazada (Nivel 2, p. ej. se abre una calculadora que funciona y solo el PIN + `=` abre Contigo). El Nivel 2 protege más, pero entra en tensión con RF-01 ("botón en la pantalla principal") y con RNF-6 (≤3 toques). **[PROPUESTA]** Nivel 1 como base de Fase 0–1; Nivel 2 como decisión posterior.
- **[PENDIENTE]**: cuántas versiones ("varias"), y si hay versión "Contigo" visible además de las discretas **[SUPOSICIÓN]**: sí.

### 6.2 Tres conceptos [PROPUESTA]

| Versión | Nombre corto / completo | Concepto de ícono (original, sin copiar marcas) | Colores | Título de pestaña / splash |
|---------|-------------------------|-------------------------------------------------|---------|-----------------------------|
| **Calculadora** | "Calculadora" | Cuadrado redondeado grafito con una cuadrícula de 4 teclas simples (+ − × =) en verde salvia. Sin degradados ni naranja característicos de otras apps | fondo `#20262B`, tecla `#3A444B`, acento `#7FB89A`, texto `#F2F5F4` (contrastes calculados 6.7–13.9) | Título "Calculadora"; splash gris grafito con ícono, sin texto de Contigo |
| **Bloc de notas** | "Notas" / "Bloc de notas" | Hoja crema con esquina doblada y tres líneas, acento azul-gris. Sin amarillo/ cuaderno específico de otra marca | fondo `#FBF7EC`, acento `#3E5C76`, texto `#2A2F36` (6.6–12.6) | Título "Notas"; splash crema con hoja |
| **Clima** | "Clima" | Cuadrado azul con contorno simple de nube y arco de sol | fondo `#2F5D7C`, tarjeta `#E6F0F6`, texto `#FFFFFF` (7.1–13.9) | Título "Clima"; splash azul con nube |
| *(Versión visible)* | "Contigo" | Dos círculos abiertos que se tocan | theme `#1D5C70`, fondo `#F7F5F2` | "Contigo" |

Contrastes calculados con el mismo script que la paleta base. Los colores de ícono se validarán con diseño final **[NO VERIFICADO]** como imagen real en pantallas de inicio.

### 6.3 Qué elementos deben cambiar para no delatar la app

| Elemento | Cambio en modo discreto | Req. |
|----------|-------------------------|------|
| Nombre y nombre corto del manifiesto, ícono, color de tema, splash | Los de la versión elegida | RF-15 |
| `<title>` de cada pantalla y favicon | Sin "Contigo" ni "acoso"; usar el nombre de la versión o el nombre de la sección | RF-15 |
| Encabezados y barra global | No mostrar wordmark "Contigo" | RF-15 |
| Pantalla de PIN | Sin marca; texto genérico | RF-16 |
| Notificaciones | Nombre de app lo da el sistema (nombre de la versión). Texto genérico: p. ej. "Tienes un pendiente"; **nunca** acoso, violencia, ayuda, denuncia, expediente, Contigo. Ícono/insignia = ícono de la versión. Los eventos que las generan **no están definidos** → **[PENDIENTE]** | RF-17 |
| Pantalla neutra de salida | Sin marca; coincide con la versión si es posible | RF-04 |
| PDFs (RF-09, RF-10) | Nombre de archivo y metadatos neutros ("documento-2026-11-06.pdf"); formato neutro sin marca ya existe en RF-12 | RF-09, RF-12 |
| Mensaje prediseñado a contactos (RF-14) | **[PENDIENTE]**: si menciona Contigo o no; editable | RF-14 |
| Botón principal | Etiqueta alternativa "Necesito apoyo" **[PENDIENTE]** | RF-01 |
| Página de error / sin conexión | Sin marca | RF-36 |
| Aviso de privacidad | Título "Privacidad" | RF-19 |
| Dominio / URL | El dominio puede delatar la app en configuración de aplicaciones o historial → **[PENDIENTE]** (dominio neutro) | RNF-1 |

---

## 7. Selector de versión durante la instalación (RF-15 + RF-35)

### 7.1 Dónde y cuándo
- **Antes** del aviso de instalación del navegador, porque en Android el nombre e ícono que muestra el diálogo vienen del manifiesto de la página que se está instalando **[SUPOSICIÓN, verificar con ingeniería PWA; no probado aquí]**. Por tanto cada versión necesita su propia página de entrada y manifiesto.
- Aparece en el paso "Instalar" de RF-35: tras tocar "Instalar en tu teléfono".

### 7.2 Cómo se ve [PROPUESTA]
```
┌──────────────────────────────────────┐
│ Instalar              [Privacidad][Salir]│
├──────────────────────────────────────┤
│  ¿Cómo quieres verla en tu pantalla  │
│  de inicio?                          │
│                                      │
│  ┌────────┐ ┌────────┐               │
│  │ ícono  │ │ ícono  │               │
│  │Contigo │ │Calculad│               │
│  └────────┘ └────────┘               │
│  ┌────────┐ ┌────────┐               │
│  │ ícono  │ │ ícono  │               │
│  │ Notas  │ │ Clima  │               │
│  └────────┘ └────────┘               │
│  Así se verá. Puedes cambiarla       │
│  instalándola otra vez.              │
│                                      │
│  [ Continuar ]                       │
└──────────────────────────────────────┘
```
- La pantalla muestra **iconos reales con su nombre**, como se verán en el teléfono, sin texto que explique que existe una versión "para esconderla" ni la palabra acoso.
- Tras elegir: **Android** → botón "Instalar" que dispara el aviso del navegador (RF-35). **iPhone** → guía paso a paso ilustrada (Compartir → Agregar a pantalla de inicio) con el nombre prellenado en el texto "Se llamará: Calculadora" (en iPhone el nombre es editable por la persona; qué tanto se puede prellenar desde la página **[NO VERIFICADO]**).
- Después: invitación a crear PIN, a leer la privacidad y, solo si lo pide, a activar notificaciones (RF-17).
- Aviso al final (recomendación de discreción): "Cierra esta pestaña del navegador. Si quieres, borra el historial de este sitio" con enlace "Cómo hacerlo" (el rastro de la visita al sitio queda en el navegador).
- RNF-8: documentar limitaciones de iPhone (instalación manual; notificaciones solo con PWA instalada, RF-17) con lenguaje sencillo.
- Cambiar de versión después implica instalar otra copia (dos íconos) y quitar la anterior; explicarlo en RF-34 (FAQ). **[SUPOSICIÓN]** sobre comportamiento por navegador.

---

## 8. Decisiones de UX pendientes para el usuario

| # | Decisión | Opciones / propuesta | Bloqueante |
|---|----------|----------------------|-----------|
| 1 | **PIN vs ayuda inmediata**: Variante A o B (o A + ajuste opcional) | Propuesta A; implica reformular RF-16 | **Sí** |
| 2 | **Alcance del modo discreto**: solo nombre/ícono (Nivel 1) o también UI inicial (Nivel 2) | Propuesta Nivel 1 | **Sí** (condiciona arquitectura de manifiestos y flujo) |
| 3 | Qué cuenta como "toque" (¿teclado del PIN? ¿abrir el ícono?) | Ver 3.1 | No (afecta la verificación) |
| 4 | Pantalla neutra de salida rápida | Propuesta calculadora | No |
| 5 | Regreso desde la pantalla neutra y qué pasa con el borrador al salir | Entrada discreta; autoguardar | No |
| 6 | Intentos permitidos y tiempos de pausa del PIN | 5 intentos; 30 s→15 min | No |
| 7 | Nivel de accesibilidad | WCAG 2.2 AA | No |
| 8 | Niveles de tamaño de texto (RF-33) | ×1, ×1.25, ×1.5 | No |
| 9 | Palabra para "expediente" en la UI | Probar "Mi carpeta" / "Mi registro" | No |
| 10 | Cuántas versiones discretas y cuáles | Calculadora, Notas, Clima + Contigo | No |
| 11 | Mensaje a contactos (RF-14): con o sin "Contigo" | Sin marca por defecto | No |
| 12 | Eventos que disparan notificaciones neutras (RF-17) y textos | No definidos en el documento | No |
| 13 | Dominio neutro / URL | Valorar con seguridad | No |
| 14 | Marca propia (logo, colores) | Wordmark tipográfico | No |
| 15 | ¿RF-01 exige registro persistente al primer toque o basta el borrador con hora? | Borrador | No |
| 16 | Etiqueta del botón principal en modo discreto | "Necesito apoyo" | No |
| 17 | Datos de las líneas de ayuda (RF-02) verificados por el equipo; el documento los trae pero no su fecha de verificación | Ver con RF-37 | No |

---

## 9. Conflictos y alertas para seguridad/arquitectura (no son decisiones de diseño)

1. **PIN y llave de cifrado**: RF-16 (PIN) y RF-08 (cifrado local sin cuenta) no definen si el PIN deriva la llave. Un PIN de 4–6 dígitos es fácil de adivinar si alguien extrae los datos cifrados; el bloqueo temporal en pantalla (RF-16) no frena un ataque fuera de la UI. → Revisar.
2. **Borrador mientras el expediente está bloqueado** (Variante A): dónde y cómo se guarda sin PIN.
3. **Sin PIN**: dónde vive la llave; la UI debe avisar que no protege contra quien use el teléfono.
4. **Múltiples versiones (RF-15)** = varios manifiestos, páginas de entrada, alcances (scope) y posible caché de service worker distinto por versión; afecta RF-36.
5. **Salida rápida**: reemplazo del historial y límites en navegadores (sección 4.3).
6. **Rastro de la instalación**: dominio, historial del navegador, nombre de la app en ajustes del sistema.
7. **Aviso de privacidad accesible desde cualquier pantalla (RF-19)** incluida la de PIN: su contenido debe poder abrirse sin desbloquear, y no debe contener datos personales.
8. **Metadatos de PDF y nombres de archivo** pueden delatar "Contigo" (RF-09/10).
