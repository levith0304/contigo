# ADR-004 — Modo discreto (manifiestos múltiples)

- **Estado:** Propuesto. **Condicionado a un spike en dispositivos reales** (ver "Verificación obligatoria"). Nada de lo técnico está probado.
- **Fecha:** 2026-11-06
- **Autor:** tech-lead (coordinación), con el diseño de `ui-ux-designer` (`docs/design/direccion-visual.md`, §6 y §7)
- **Requisitos relacionados:** RF-15, RF-16, RF-17, RF-35, RF-36, RNF-8

## Contexto

RF-15: "varias versiones de instalación con nombre e ícono alternativos (por ejemplo, calculadora o notas)". El nombre y el ícono **no deben mencionar acoso**; **depende de las capacidades del navegador**; la versión se elige **al instalar**.

Hechos comprobados (https://firt.dev/notes/pwa-ios/, fuente secundaria, **[CONFIRMADO]**): en iOS el `name` del manifiesto se usa desde 11.3, los `icons` desde 15.4 (un `apple-touch-icon` presente tiene prioridad), `id` desde 16.4, y **no existe `beforeinstallprompt`**. Web Push en iOS solo funciona con la app instalada.

Lo que el documento **no** define: cuántas versiones, cuáles, y si el sigilo cubre solo nombre e ícono o también la interfaz (**D-05**).

## Qué puede y qué no puede garantizar esta decisión

Puede: que el ícono, el nombre en la pantalla de inicio y el nombre de la ventana no mencionen acoso. No puede: ocultar el dominio, el historial del navegador, la miniatura en el selector de apps, ni lo que aparezca en los ajustes del sistema. Esas limitaciones se documentan en el FAQ (RF-34) y en RNF-8; no se prometen.

## Decisión (propuesta)

### 1. Una sola aplicación, varias identidades

- **Un origen, un código, un service worker, una base IndexedDB.** Las versiones difieren solo en la identidad de instalación y en un *tema* de texto (qué marca se muestra).
- Cada versión tiene **su propia página de entrada** y **su propio manifiesto**:

| Versión | Entrada | Manifiesto | `name` / `short_name` |
|---|---|---|---|
| Contigo (visible) | `/` | `/m/contigo.webmanifest` | Contigo |
| Calculadora | `/calc/` | `/m/calc.webmanifest` | Calculadora |
| Notas | `/notas/` | `/m/notas.webmanifest` | Notas |
| Clima | `/clima/` | `/m/clima.webmanifest` | Clima |

  La lista de versiones es la **propuesta de UX**, pendiente de **D-05**.
- Cada manifiesto lleva un **`id` distinto y estable**, su `start_url`, `icons`, `theme_color`, `background_color`. Cada entrada declara su `<title>`, favicon y `apple-touch-icon` propios.
- **`id` y `start_url` no deben cambiar nunca después de publicar**: cambiarlos genera instalaciones nuevas, no actualizaciones. Por eso se fijan antes de la primera publicación.
- La versión elegida se guarda en las preferencias locales (`variant`) para que la interfaz use el tema correcto (títulos, encabezados, PIN, notificaciones, nombre de los PDF).

### 2. Alcance del sigilo: Nivel 1 como base

- **Nivel 1** (propuesto): nombre, ícono, splash, color, `<title>`, favicon, encabezados y barra sin marca, pantalla de PIN genérica, pantalla neutra coherente con la versión, nombres y metadatos de PDF neutros.
- **Nivel 2** (la app se abre como una calculadora funcional y solo un gesto o código lleva a Contigo): protege más, pero choca con RF-01 ("botón en la pantalla principal") y RNF-6 (≤3 toques). **No se incluye** sin tu decisión (**D-05**).

### 3. Selector de versión

Se muestra **antes** del aviso de instalación, con los íconos reales y sin texto que explique que existe una versión "para esconderse" (UX §7). Android: botón "Instalar" que dispara el aviso del navegador. iPhone: guía manual con el nombre sugerido. Se integra con RF-35 (Fase 7); una versión mínima llega en la Fase 2 (**C-15**).

### 4. Qué se comparte entre versiones

- **Datos y PIN:** compartidos (mismo origen). Dos versiones instaladas muestran el mismo expediente. Para cambiar de versión se instala otra copia y se quita la anterior; el FAQ lo explica.
- **Service worker y caché:** compartidos. La caché contiene las cadenas y los íconos de todas las versiones. La palabra "Contigo" existe en el código descargado; solo se ve con herramientas de desarrollador. Es un **riesgo residual aceptado** hasta que digas otra cosa.

## Verificación obligatoria (spike, antes de publicar)

Pruebas manuales en dispositivos reales (un Android con Chrome y un iPhone con Safari), **ninguna realizada todavía**. Propongo hacerlas al final de la Fase 1 para fijar `id` y `start_url` antes de la primera publicación:

1. Chrome Android muestra el nombre e ícono de **la página desde la que se instala** y permite **dos instalaciones coexistiendo** con `id` distintos. **[NO VERIFICADO]**
2. Safari iOS toma nombre e ícono de cada entrada (manifiesto y `apple-touch-icon`) y qué tanto se puede sugerir el nombre. **[NO VERIFICADO]**
3. La navegación interna dentro de `scope: "/"` se mantiene en la ventana instalada de cada versión. **[NO VERIFICADO]**
4. Qué muestra Android en "Información de la app" y los ajustes del sistema (¿el dominio?). **[NO VERIFICADO]**
5. Comportamiento de las notificaciones (RF-17): nombre de app mostrado por el sistema. **[NO VERIFICADO]**

Si 1 o 3 fallan se evalúa la alternativa de manifiesto dinámico (abajo) antes de aceptar este ADR.

## Criterios de aceptación **[PROPUESTA]** (Fase 2)

- Cada manifiesto pasa una validación automatizada: `id` único, `name`/`short_name` e íconos sin palabras de una lista prohibida (acoso, violencia, ayuda, denuncia, Contigo… salvo en la versión visible).
- Ninguna cadena visible de interfaz de las versiones discretas contiene "Contigo" ni palabras de la lista (prueba automática sobre las pantallas principales).
- Prueba manual en 1 Android y 1 iPhone con acta del resultado, incluida la lista "qué NO se oculta".

## Alternativas consideradas

| Alternativa | Por qué no |
|---|---|
| Un solo manifiesto y nombre editable | iOS permite editar el nombre al agregar, Android no; tampoco cambia el ícono |
| Un subdominio por versión | Origen distinto = IndexedDB y PIN separados; certificados y despliegue multiplicados |
| Manifiesto dinámico según el ajuste guardado | Frágil: el navegador lee el manifiesto al instalar, antes de que existan ajustes; queda como plan B |
| Nivel 2 desde el inicio | Choca con RF-01 y RNF-6; decisión tuya |

## Consecuencias

- (+) Un solo código y un solo expediente para todas las versiones.
- (−) Más superficie de mantenimiento: íconos, manifiestos y pruebas por versión.
- (−) Cambiar de versión implica reinstalar.
- (−) El sigilo es parcial (ver arriba) y depende del navegador (RF-15 lo reconoce).

## Decisiones pendientes

**D-05** (alcance, número y nombres de versiones), **D-17** (dominio neutro, hospedaje).
