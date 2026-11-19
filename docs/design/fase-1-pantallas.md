# Contigo: pantallas de la Fase 1 en alta fidelidad

> Rol: `ui-ux-designer`. Fecha: 2026-11-06. Destinatario: `frontend-developer`. Este documento no contiene código de aplicación.
> Precedencia: `docs/architecture/fase-1-decisiones.md` prevalece sobre este documento. Este documento prevalece sobre `direccion-visual.md` donde lo indica la sección 16.
> Etiquetas: **[CONFIRMADO]** viene de los documentos · **[PROPUESTA]** decisión de diseño pendiente de aprobación · **[BORRADOR]** contenido pendiente de revisión humana (D-18) · **[NO VERIFICADO]** no comprobado.
> Nada de esto se probó en un navegador ni en un dispositivo. Los anchos y altos en px son estimaciones de diseño, no mediciones.

---

## 1. Reglas comunes

### 1.1 Lo que no existe en la Fase 1

No se implementa ni se muestra deshabilitado: formulario de registro (RF-05), "Borrar mis datos" (RF-18), aviso de privacidad completo (RF-19), navegación inferior, "Aprender", "Más", "Hecho" y "Ver más" en las guías, ajustes de texto y tema (RF-33), cambio de PIN, modo discreto (RF-15), diálogos modales. Un control que no tiene acción definida no se dibuja.

No hay modales en esta fase. Esto evita trampas de foco y garantiza que Salir siempre sea alcanzable.

### 1.2 Base visual

- Mobile-first desde 360 px. Sin desplazamiento horizontal. Una columna hasta 600 px. Desde 600 px el contenido se centra con ancho máximo de 480 px y la barra global ocupa todo el ancho.
- Unidades relativas (rem) en texto y espacios internos; `min-height`, nunca `height` fija, en todo lo que contiene texto. Nunca se desactiva el zoom del navegador.
- Se usan listas con separadores antes que tarjetas. Las únicas tarjetas son las líneas de ayuda y la hora.
- Números de teléfono, hora y cuenta regresiva con `font-variant-numeric: tabular-nums`.
- Tema claro y oscuro según `prefers-color-scheme` (el interruptor llega con RF-33). La calculadora siempre usa su tema propio.
- **Sin animación entre pantallas.** Solo retroalimentación al presionar: `motion.durationMs.fast` (120 ms), que se anula con `prefers-reduced-motion`. Salir: `motion.quickExitMs` (0 ms). No hay pulsos, parpadeos, sonido ni vibración.
- Compatibilidad con la CSP de `threat-model.md` §10.1: sin estilos en línea ni atributos `style`, y `form-action 'none'`, así que ningún formulario depende del envío nativo.
- Los textos de esta especificación son finales salvo los marcados [BORRADOR]. Se escriben sin marcar género gramatical de quien usa la app.

### 1.3 Notación de tokens

Los nombres vienen de `design-tokens.json`. `color.*` usa la misma clave en claro y oscuro. `type.*` es `typography.scalePxAt100.*`. `sp.N` es `spacing.scale.N`: sp.1 = 4, sp.2 = 8, sp.3 = 12, sp.4 = 16, sp.5 = 24, sp.6 = 32, sp.7 = 48, sp.8 = 64 px. `radius.*`, `size.*` y `states.*` conservan su ruta.

Patrones que se reutilizan:

| Patrón | Tokens |
|---|---|
| **Botón principal** | fondo `color.primary`, texto `color.onPrimary`, `type.body` peso `medium`, `min-height` `size.touchTargetComfortPx` (56), `radius.md`, ancho completo |
| **Botón secundario** | fondo `color.surface`, texto `color.text`, borde `size.borderPx` `color.border`, `type.body` peso `medium`, `min-height` 56, `radius.md`, ancho completo |
| **Fila de lista** | fondo transparente sobre `color.bg`, texto `color.text`, `type.bodyLarge`, `min-height` 56, separador `color.border` de 1 px, ícono de flecha `size.iconPx.sm` a la derecha |
| **Enlace de texto** | `color.link` subrayado sobre `color.bg`, `type.body`, `min-height` `size.touchTargetMinPx` (48) |
| **Aviso informativo** | fondo `color.infoBg`, texto `color.infoText`, `type.caption`, padding sp.3, `radius.sm`. Sin controles dentro |
| **Aviso de atención** | fondo `color.warnBg`, texto `color.warnText`, `type.body`, padding sp.3, `radius.sm`. Sin controles dentro |
| **Página** | fondo `color.bg`, padding lateral `spacing.pageGutterPx` (16), padding superior sp.4, inferior sp.6 más el área segura |
| **Título de contenido** | `h1` real en cada pantalla, `type.h1` o `type.h2` según se indique, `color.text`, peso `bold`, interlineado `lineHeight.heading` |
| **Foco** | `states.focusVisible`: anillo `size.focusRingPx` `color.focus` con separación `size.focusRingOffsetPx` |

### 1.4 Cambio de pantalla (accesibilidad)

Al llegar a una ruta: se actualiza `<title>`, se lleva el foco al `h1` (con `tabindex="-1"`) y la página vuelve arriba. No se usa una región viva para anunciar la pantalla, porque el foco ya la anuncia. `lang="es-MX"` en el documento.

### 1.5 Texto ×1.5

Se prueba con el tamaño raíz al 150 %. Reglas para todas las pantallas: los botones crecen en alto, el texto se ajusta en varias líneas y nunca se trunca; ningún control se oculta; no hay desplazamiento horizontal. Cada pantalla indica solo lo que cambia. El diseño debe tolerar ×2 (`typography.textSizeSettingRF33.maximoSoportadoLayout`).

---

## 2. Rutas de la Fase 1 [PROPUESTA]

Base de la prueba de AC-1.4. Nombres opacos, siguiendo el ejemplo de `threat-model.md` §6.6 (`/#/a1`).

**Decisión:** la app usa rutas con `#` en un solo documento (`/`). No requiere reescritura en el hospedaje, aún sin decidir (D-17). La calculadora es un **documento aparte y pequeño** (`/calculadora/`), sin el código de la app. Las entradas de ADR-004 (`/calc/`, `/notas/`, `/clima/`) quedan reservadas para el modo discreto y no se usan aquí. Por eso la pantalla neutra no se llama `/calc/`.

| # | Ruta | Pantalla | `<title>` y título en barra | Atrás lógico (ver 3.3) | Barra global | Requisito de estado |
|---|---|---|---|---|---|---|
| 1 | `/#/` | Inicio | Inicio | Ver 3.4 | Sí, sin Atrás | Ninguno |
| 2 | `/#/a1` | Guía inmediata | Guía | `/#/` | Sí | Ninguno |
| 3 | `/#/a2` | Selector de tipo | Guía | `/#/` | Sí | Ninguno |
| 4 | `/#/a2/1` | Guía: mensajes ofensivos | Guía | `/#/a2` | Sí | Ninguno |
| 5 | `/#/a2/2` | Guía: perfil falso | Guía | `/#/a2` | Sí | Ninguno |
| 6 | `/#/a2/3` | Guía: contenido íntimo | Guía | `/#/a2` | Sí | Ninguno |
| 7 | `/#/a2/4` | Guía: amenazas | Guía | `/#/a2` | Sí | Ninguno |
| 8 | `/#/a4` | Directorio | Teléfonos | `/#/` | Sí | Ninguno |
| 9 | `/#/a5` | Anotar (Fase 1) | Nota | `/#/a1` | Sí | Ninguno |
| 10 | `/#/p1` | Crear PIN | Acceso | `/#/` | Sí | Sin `crypto_meta`; si existe, redirige a la 11 |
| 11 | `/#/p2` | Ingresar PIN | Acceso | `/#/` | Sí | Con `crypto_meta`; si no existe, redirige a la 10 |
| 12 | `/#/p3` | Olvidé mi PIN | Acceso | `/#/p2` | Sí | Con `crypto_meta` |
| 13 | `/#/d1` | Expediente | Mis datos | `/#/` | Sí | Desbloqueado; si no, redirige a la 10 o la 11 |
| 14 | `/#/d2` | Contactos | Contactos | `/#/` | Sí | Desbloqueado; si no, redirige a la 10 o la 11 |
| 15 | `/#/i1` | Privacidad (marcador) | Privacidad | `/#/` | Sí | Ninguno |
| 16 | `/#/` + cualquier otra (ej. `/#/zz`, `/#/a2/9`) | No encontrada | Inicio | `/#/` | Sí | Ninguno |
| 17 | `/calculadora/` | Calculadora neutra | Calculadora | Ver 3.5 | **No** (C-33) | Ninguno |

Reglas:

- Las cuatro guías comparten `<title>` "Guía", para que el tipo no aparezca en el historial del navegador ni en el selector de apps. Ninguna ruta ni título lleva "Contigo". `manifest.name` sigue siendo "Contigo" en la Fase 1 (versión visible, ADR-004).
- Las redirecciones por estado reemplazan la ruta actual (no agregan paso al Atrás lógico). La prueba de AC-1.4 debe visitar las rutas 10 a 14 en los tres estados: sin PIN, con PIN bloqueado y desbloqueado.
- **Lista negra propuesta para SEC-16** (minúsculas y sin acentos; se busca como subcadena en rutas y `<title>`; `threat-model.md` §9 deja la lista final a UX): `acos`, `violencia`, `denuncia`, `agresor`, `ayuda`, `victima`, `amenaza`, `intimo`, `sexual`, `perfil`, `ofensiv`, `falso`, `expediente`, `evidencia`, `policia`, `emergencia`, `peligro`, `contigo`. En `manifest` se exceptúa `contigo` solo en la versión visible.

---

## 3. Historial y botón Atrás [PROPUESTA]

### 3.1 El problema

`location.replace` (contrato §10.2) solo sustituye la entrada actual. Con historial normal, tras recorrer Inicio → Guía → Teléfonos y salir, la pila queda `[Inicio, Guía, Calculadora]` y Atrás regresa a la Guía. **Con `location.replace` solo, AC-1.4 no se cumple.**

### 3.2 Protocolo

Tres invariantes:

- **H-1.** La navegación dentro de la app **nunca agrega entradas**. Cambiar de pantalla usa `history.replaceState` sobre una sola entrada superior (T) y apila la ruta anterior en una pila **en memoria**.
- **H-2.** Debajo de T hay una entrada de guarda (G) cuya URL es `/calculadora/`. Solo existe para recibir el botón Atrás del sistema.
- **H-3.** La única entrada con URL de la app es siempre T, y Salir reemplaza justo esa entrada. Por eso no queda ninguna pantalla de la app a la cual volver, sin importar cuántas rutas se recorrieron.

| Evento | Qué se hace | Pila de sesión resultante |
|---|---|---|
| Arranque en una entrada nueva P | `replaceState` de P a G (`/calculadora/`, estado de guarda). `pushState` de T con la ruta pedida. | `[anteriores, G, T*]` |
| Recarga estando en T | Detecta su marca en `history.state` y no crea otra guarda. La pila en memoria queda vacía. | Igual |
| Ir a otra pantalla | Apila la ruta actual en memoria. `replaceState` de T con la ruta nueva. | Igual (`history.length` no crece) |
| Toque en "Atrás" de la barra | Saca la ruta previa (o usa el Atrás lógico de la sección 2). `replaceState` de T. | Igual |
| Atrás del sistema en T | El navegador va a G (mismo documento) y dispara `popstate`. Se saca la ruta previa, se pinta y `pushState` recrea T. | `[anteriores, G, T*]` |
| Salir | Ver sección 4.3. `location.replace('/calculadora/')` sobre T. | `[anteriores, G, Calculadora*]` |
| Atrás en la calculadora | G se carga como documento: también es la calculadora. | `[anteriores, G*, Calculadora]` |
| Otro Atrás | Sale al sitio anterior, o cierra la app si está instalada. | Fuera de la app |
| Regreso desde la calculadora (13.4) | `location.replace('/')` carga la app. Es un arranque nuevo: crea otra guarda. | `[anteriores, G, G2, T*]`: todo lo de abajo sigue siendo neutro |

Las marcas de `history.state` usan claves sin significado (`{n: 1}`) y nunca incluyen datos.

**Rutas absolutas obligatorias:** mientras el documento está en G su URL base es `/calculadora/`. Todo recurso de la app (código diferido, íconos, contenido) debe pedirse con ruta absoluta desde `/`, o fallará al volver a G.

**Copia en caché del navegador (bfcache):** G y T comparten documento, así que al volver a G el navegador podría restaurar el documento de la app desde bfcache. Antes del `location.replace`, Salir vacía el contenido de la app y deja una bandera en memoria. Si llega `pageshow` con `persisted` y la bandera está activa, el documento vuelve a ejecutar `location.replace('/calculadora/')`. **Es requisito, no opción.**

### 3.3 Comportamiento esperado de Atrás en Android dentro de la app

| Dónde está | Qué ve la persona al tocar Atrás |
|---|---|
| Cualquier pantalla con historial en memoria | La pantalla anterior real, con el foco en su `h1`. Ej.: Inicio → Guía → Teléfonos → Atrás → Guía. |
| Tras recargar, o con la pila en memoria vacía fuera de Inicio | El Atrás lógico de la sección 2 |
| Crear PIN, pasos 2 a 4 | El paso anterior. Se borra lo escrito en ese paso |
| Crear PIN, paso 1 | La pantalla desde la que llegó |
| Ingresar PIN, también durante una pausa | La pantalla desde la que llegó. Se borra lo escrito. La pausa sigue contando |
| Expediente o Contactos tras desbloquear | Inicio o la pantalla previa a pedir el PIN. Nunca regresa a la pantalla de PIN |
| Inicio | Ver 3.4 |

La flecha "Atrás" de la barra y el Atrás del sistema dan el mismo resultado.

### 3.4 Atrás en Inicio

Primer toque: se queda en Inicio y muestra un aviso breve: **"Toca atrás otra vez para cerrar."** Si hay un segundo toque en 4 s, el sistema cierra la app instalada o, en el navegador, regresa al sitio anterior. Pasados 4 s sin otro toque, `pushState` recrea T y se regresa al estado normal. Cualquier navegación durante esos 4 s también recrea T.

Se descartó mandar a la calculadora con Atrás en Inicio: quien no sabe de ella podría creer que abrió otra app y quedarse sin acceso a la ayuda.

### 3.5 Atrás en la calculadora

Se necesitan dos toques para cerrar (G y luego fuera). El primero no cambia lo que se ve. Se acepta: nunca muestra la app.

### 3.6 Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| Solo `location.replace` con historial normal | No cumple AC-1.4 (3.1) |
| `replaceState` sin guarda | Atrás del sistema cerraría la app desde cualquier pantalla. Choca con RNF-9 |
| Retroceder con `history.go(-n)` y luego reemplazar | Asíncrono, deja entradas hacia adelante y depende de que el contador sobreviva a recargas |
| Bandera en `sessionStorage` para "fingir" la calculadora | Deja un rastro y falla si se abre otro documento |

### 3.7 Lo que falta comprobar [NO VERIFICADO]

Debe validarse en un Android real y un iPhone real, junto con el spike de ADR-004:

1. La intervención de Chrome contra manipulación de historial podría saltarse G si aún no hubo interacción con la página. Si ocurre, Atrás saldría de la app con un solo toque, lo cual no expone nada.
2. La restauración desde bfcache de G en Chrome y Safari. Hasta donde recuerdo, Playwright desactiva bfcache en Chromium por defecto; si es así, **la prueba automática no cubre este caso y requiere revisión manual.**
3. El gesto de deslizar para volver en iPhone, instalada y en Safari.
4. Safari limita la frecuencia de llamadas a `pushState` y `replaceState`. Con uso normal no debería alcanzarse.
5. Al tocar el ícono con la app abierta en segundo plano, Android podría reanudar la calculadora en lugar de abrir Inicio (ver 13.4).

### 3.8 Prueba para AC-1.4

Para cada ruta de la lista, con recorridos de 1, 3 y 8 navegaciones previas, con y sin recarga intermedia:

1. Comprobar que Salir está visible y es el mismo control.
2. Comprobar que `history.length` no creció al navegar dentro de la app.
3. Tocar Salir y marcar el tiempo (sección 4.3).
4. Ejecutar Atrás repetidamente hasta salir del origen. En cada paso, la URL debe ser `/calculadora/` y no debe existir ningún elemento de la app.
5. En `/calculadora/` no existen barra global ni la cadena "Contigo" en el HTML o el JS de ese documento.

---

## 4. Barra global (RF-04, marcador de RF-19; C-33)

**Propósito:** dar salida inmediata en todas las pantallas. Se muestra en todas las rutas menos la 17, también en las de PIN y durante las pausas.

### 4.1 Disposición

```
360 px, ×1 (alto mínimo 56)
┌────────────────────────────────────────┐
│ [←]  Guía                  [i] [→ Salir]│
└────────────────────────────────────────┘
```

| Elemento | Medida a 360 px, ×1 | Tokens |
|---|---|---|
| Contenedor | `position: sticky`, arriba, `min-height` `size.globalBarHeightPx`, padding sp.2 más área segura superior, separación sp.2, `zIndex.globalBar` | `color.surface`, borde inferior `color.border` |
| Atrás | 48×48, ícono de flecha. Oculto en Inicio | `color.text`, `size.iconPx.md` |
| Título | Espacio restante, aprox. 152 px | `type.body` peso `medium`, `color.text` |
| Privacidad | 48×48, ícono "i" dentro de un círculo. Desde 600 px agrega la palabra "Privacidad" | `color.text`, `size.iconPx.md` |
| Salir | `size.exitButtonMinPx` (72×48), flecha hacia afuera + "Salir" | `color.exit`, `color.onExit`, `type.body` peso `medium`, `radius.md`, `size.iconPx.sm` |

**×1.5:** todos los títulos miden 10 caracteres o menos, así que siguen en una fila: Salir mide aprox. 98 px y al título le quedan aprox. 126 px. **×2:** el título pasa a una segunda fila de ancho completo; Atrás, Privacidad y Salir siguen en la primera. Nunca se van a un menú. El título no se trunca.

### 4.2 Accesibilidad y foco

- `<header>` con `<nav aria-label="Barra principal">`. El título es texto, no encabezado.
- Atrás: `aria-label="Atrás"`. Privacidad: enlace con `aria-label="Privacidad"`. Salir: `<button>` con `aria-label="Salir ahora. Abre una calculadora."`
- Orden: Atrás → Privacidad → Salir → contenido. Al cambiar de pantalla, el foco va al `h1`. Con Mayús+Tab se llega a la barra.
- Salir y Privacidad **nunca** se deshabilitan.
- **Atajo Esc doble:** la dirección visual lo dejó como opcional. No se implementa en la Fase 1.

### 4.3 Salir: secuencia exacta

Un toque, sin confirmación, sin animación y sin indicador de carga. En el manejador de `click`, en este orden:

1. Bloquear según contrato §8.3 y soltar llaves. Descartar lo escrito y la hora en memoria.
2. Ocultar la raíz de la app y vaciar su contenido. Mostrar la cobertura: un elemento estático de color `discretoTemas.calculadora.fondo`, ya presente en el HTML. Título a "Calculadora". `theme-color` a ese mismo color.
3. `location.replace('/calculadora/')`.

Dos marcas de rendimiento para AC-1.4, medidas desde el evento: **m1**, contenido de la app oculto; **m2**, teclado de la calculadora pintado. Objetivo: las dos en ≤100 ms. Si m2 no se logra en gama baja, se reporta como incumplimiento; no se oculta con m1.

### 4.4 Estados

| Estado | Comportamiento |
|---|---|
| Normal, foco, presionado | Según `states`. Sin retraso en Salir |
| Cargando, vacío | No aplica: la barra forma parte del *shell* y se pinta antes que cualquier contenido |
| Error | Vive fuera de la frontera de error de pantalla. Si una pantalla falla, la barra y Salir siguen funcionando |
| Sin conexión | Igual. Debajo aparece la banda de la sección 14 |

### 4.5 Privacidad como marcador (`/#/i1`)

Pantalla real y honesta, no un botón muerto. `h1` en `type.h1`, cuerpo en `type.body`, sin estados de carga ni dependencia de red. Se reemplaza en la Fase 2 con RF-19.

> **Privacidad**
> Estamos preparando el aviso completo. Mientras tanto, esto hace esta versión:
> - No te pide cuenta ni datos personales.
> - No guarda lo que te pasó. La hora que ves se borra al salir o al cerrar.
> - Si creas un PIN, el PIN no se guarda. En este teléfono solo queda lo necesario para revisarlo.
> - Las llamadas las hace tu teléfono y quedan en tu registro de llamadas.
> - **Salir** abre una calculadora al instante. Para volver, toca ÷ tres veces y luego =.

[BORRADOR]: este texto necesita revisión humana antes de publicarse; no sustituye a RF-19. Debajo: enlace "Ir al inicio". Foco: `h1` → enlace.

---

## 5. Inicio (`/#/`, RF-01, RNF-6)

**Propósito:** que el botón de ayuda sea lo primero y esté a un toque. Sin cuenta, sin PIN.

### 5.1 Disposición a 360 px

```
┌────────────────────────────────────────┐
│ Inicio                     [i] [→ Salir]│
├────────────────────────────────────────┤
│ Hola. Aquí tienes apoyo.               │  h1
│ Sin cuenta y sin costo.                │
│ ┌────────────────────────────────────┐ │
│ │ Me están acosando                  │ │  mín. 72
│ │ Te guío paso a paso. Es gratis.    │ │
│ └────────────────────────────────────┘ │
│ Líneas de ayuda                      > │  mín. 56
│ Qué hacer según lo que pasa          > │
│ Mi expediente                      ▢ > │  ▢ = candado
│ Contactos                          ▢ > │
│ ▸ Cómo funciona Salir                  │
└────────────────────────────────────────┘
```

Aprox. 56 + 16 + 30 + 24 + 16 + 72 + 16 + (4×56) + 48 = 502 px: todo entra en 640 px de alto y el botón queda en la mitad superior.

**×1.5:** el botón crece a aprox. 100 px y su subtexto puede ocupar dos líneas. El botón sigue visible sin desplazar. Las filas y el desplegable pasan debajo del pliegue.

### 5.2 Tokens

| Elemento | Tokens |
|---|---|
| `h1` | `type.h2`, `color.text`, peso `bold` |
| Línea de apoyo | `type.body`, `color.textMuted` |
| Botón "Me están acosando" | Ancho completo, `min-height` `size.helpButtonMinHeightPx`, `color.primary`, `color.onPrimary`, `radius.md`, padding sp.3/sp.4. Etiqueta `type.h3` peso `medium`; subtexto `type.caption`. Sin sombra ni pulso |
| Filas | Patrón fila de lista. Candado `size.iconPx.sm`, `color.textMuted`, decorativo |
| Desplegable | `<details>` nativo, resumen `type.body`, `color.link`, `min-height` 48; contenido `type.body`, `color.textMuted` |
| Separaciones | Botón a la línea de apoyo: sp.4. Filas al botón: sp.4 |

### 5.3 Textos finales

- `h1`: **Hola. Aquí tienes apoyo.**
- Apoyo: **Sin cuenta y sin costo.**
- Botón: **Me están acosando** / **Te guío paso a paso. Es gratis.**
- Filas: **Líneas de ayuda** · **Qué hacer según lo que pasa** · **Mi expediente** · **Contactos**
- Desplegable: **Cómo funciona Salir** → "Salir abre una calculadora al instante y cierra lo que tengas abierto. Para volver, toca ÷ tres veces y luego =. También puedes cerrar la app por completo y abrirla otra vez."

### 5.4 Comportamiento

- Botón: captura la hora en memoria **en ese mismo toque** y navega a `/#/a1`. Si ya hay una hora en memoria, se conserva: lo más valioso es la primera hora.
- Líneas de ayuda → `/#/a4` (AC-1.2: Inicio, Llamar = 2 toques).
- Qué hacer según lo que pasa → `/#/a2`. No captura hora.
- Mi expediente → `/#/d1`. Contactos → `/#/d2`.

### 5.5 Estados

| Estado | Comportamiento |
|---|---|
| Vacío | No aplica: el contenido es estático |
| Cargando | Sin indicador. La pantalla viene en el precaché. AC-1.8: <3 s |
| Error | Ver sección 14: "Algo falló en esta pantalla" |
| Sin conexión | Banda de la sección 14. Todo funciona igual |

### 5.6 Accesibilidad y foco

- Botón con nombre calculado de ambas líneas de texto. Es un `<button>`.
- Filas: enlaces. Candado con `aria-hidden`; nombres "Mi expediente, pide PIN" y "Contactos, pide PIN".
- Orden: (barra: Privacidad → Salir) → `h1` → botón → filas en orden → desplegable.

---

## 6. Guía inmediata (`/#/a1`, RF-01, RF-03)

**Propósito:** decir qué hacer ya, mostrar la hora capturada y ofrecer los dos siguientes pasos. Se abre con 1 toque (AC-1.1).

### 6.1 Disposición a 360 px

Las acciones van antes que el selector de tipo: en una crisis pesa más anotar o llamar que clasificar. Se aparta del orden del esquema de la dirección visual para que las acciones queden visibles sin desplazar.

```
┌────────────────────────────────────────┐
│ [←] Guía                   [i] [→ Salir]│
├────────────────────────────────────────┤
│ Respira. Vamos paso a paso.            │  h1
│ ┌────────────────────────────────────┐ │
│ │ Hora anotada                       │ │
│ │ 6 nov 2026, 9:14 p. m.    [Cambiar]│ │
│ │ Aún no se guarda. Se pierde si     │ │
│ │ sales o cierras.                   │ │
│ └────────────────────────────────────┘ │
│ Qué hacer ahora                        │  h2
│ 1  No respondas.                       │
│ 2  No borres nada.                     │
│ 3  Toma capturas de pantalla.          │
│ [ Anotar lo que pasó                 ] │  principal
│ [ Llamar a una línea de ayuda        ] │  secundario
│ ¿Qué está pasando?                     │  h2
│ Mensajes ofensivos                   > │
│ Perfil falso                         > │
│ Contenido íntimo                     > │
│ Amenazas                             > │
└────────────────────────────────────────┘
```

Aprox. 56 + 16 + 30 + 12 + 120 + 16 + 126 + 16 + 56 + 8 + 56 = 512 px hasta "Llamar". Entra en 640 px. Con ventana de navegador más baja, "Llamar" puede quedar justo en el pliegue.

**×1.5:** el `h1` ocupa dos líneas y la hora puede partirse en dos. "Cambiar" pasa a una fila propia. "Anotar" queda bajo el pliegue. No se fija una barra inferior, porque a ×1.5 ocuparía demasiada pantalla.

### 6.2 Tokens

| Elemento | Tokens |
|---|---|
| `h1` | `type.h2`, peso `bold`, `color.text` |
| Tarjeta de hora | `color.surface`, borde `color.border`, `radius.md`, padding sp.3 |
| "Hora anotada" | `type.caption`, `color.textMuted` |
| Valor de la hora | `<time>`, `type.bodyLarge`, peso `bold`, `color.text`, números tabulares |
| "Cambiar" | Botón secundario compacto, `min-height` 48, `radius.md` |
| Nota "Aún no se guarda…" | `type.caption`, `color.textMuted` |
| `h2` | `type.h3`, peso `bold`, `color.text` |
| Pasos | Lista `<ol>`, número `type.h3` peso `bold` `color.primary`, texto `type.bodyLarge` `color.text`, separación sp.2 |
| Acciones | Botón principal y secundario, separación sp.2 |
| Tipos | Patrón fila de lista |
| Marca de contenido | Aviso informativo (sección 8.2) al pie |

### 6.3 Textos finales

- `h1`: **Respira. Vamos paso a paso.**
- **Hora anotada** / formato `D mmm AAAA, h:mm a. m.` o `p. m.` / **Aún no se guarda. Se pierde si sales o cierras.**
- `h2`: **Qué hacer ahora**. Pasos [BORRADOR]: **No respondas.** · **No borres nada.** · **Toma capturas de pantalla.**
- Botones: **Anotar lo que pasó** · **Llamar a una línea de ayuda**
- `h2`: **¿Qué está pasando?** Filas: nombres de la sección 8.1.

**Formato:** la fecha se arma con una tabla propia de meses (`ene feb mar abr may jun jul ago sep oct nov dic`) y los sufijos `a. m.` y `p. m.`, porque `Intl` produce variantes entre navegadores. El reloj es el del dispositivo.

### 6.4 Editar la hora

"Cambiar" expande dentro de la tarjeta, sin cambiar de ruta:

- Etiquetas **Fecha** y **Hora**, con `<input type="date">` y `<input type="time">` nativos, `type.body` (≥16 px), `min-height` 48, borde `color.border`, `radius.sm`. Se apilan siempre en vertical a 360 px.
- Enlace **Usar la hora de ahora**.
- Botones **Listo** (principal) y **Cancelar** (secundario).

| Estado | Comportamiento |
|---|---|
| Listo, válido | Cierra, actualiza, el foco vuelve a "Cambiar". `role="status"`: **"Hora cambiada."** |
| Fecha u hora vacía | `states.error` en el campo. **"Escribe la fecha y la hora."** Foco en el primer campo con error |
| Fecha u hora futura | **"Elige una fecha y hora que ya pasaron."** |
| Cancelar | Cierra sin cambios. El foco vuelve a "Cambiar" |

Los errores se asocian con `aria-describedby` y `aria-invalid`.

### 6.5 Dónde vive la hora

Solo en memoria (`fase-1-decisiones.md`, "Hueco reservado"). Se conserva al moverse entre pantallas y si el autobloqueo actúa. **Se pierde** con Salir, recarga o cierre. Sin escritura en IndexedDB, `localStorage`, `sessionStorage`, ni en la URL. Si se llega a `/#/a1` o `/#/a5` sin hora en memoria (por ejemplo, tras recargar), se captura la hora actual.

### 6.6 Estados

| Estado | Comportamiento |
|---|---|
| Vacío | No aplica: siempre hay una hora |
| Cargando | Sin indicador (precaché) |
| Error | Pantalla de error de la sección 14 |
| Sin conexión | Banda. Todo funciona igual |

### 6.7 Accesibilidad y foco

- Orden: `h1` → Cambiar → Anotar → Llamar → cuatro tipos → pie.
- Con el editor abierto: Fecha → Hora → Usar la hora de ahora → Listo → Cancelar.
- Tarjeta de hora: `role="group"` con `aria-label="Hora anotada"`.

---

## 7. "Anotar lo que pasó" en la Fase 1 (`/#/a5`, RF-01)

**Decisión [PROPUESTA]:** es una pantalla real que confirma que el registro quedó iniciado con su hora, dice que todavía no se guarda y ayuda a anotar por otro medio. **No pide PIN ni muestra campos de texto ni botón "Guardar".** En la Fase 2 esta misma ruta aloja el formulario de RF-05.

**AC-1.1:** T1 "Me están acosando" (abre guía y captura hora), T2 "Anotar lo que pasó" (esta pantalla). Son 2 toques. Ver la salvedad en la sección 16.

**Por qué no pide PIN:** D-02 exige PIN antes del primer registro, y aquí no se crea ningún registro. Pedirlo pondría una barrera en plena crisis a cambio de nada.

### 7.1 Disposición a 360 px y tokens

De arriba hacia abajo, en una columna con separación sp.4:

1. `h1` en `type.h2`.
2. Tarjeta de hora y editor: mismo componente de la sección 6, incluida su nota.
3. Aviso de atención con el texto de abajo.
4. `h2` en `type.h3`, lista con viñetas en `type.body`, `color.text`.
5. Línea final en `type.caption`, `color.textMuted`.
6. Botón principal "Llamar a una línea de ayuda"; botón secundario "Volver a qué hacer".

**×1.5:** sin cambios estructurales; se desplaza en vertical.

### 7.2 Textos finales

- `h1`: **Anotar lo que pasó**
- Aviso: **Esta versión todavía no puede guardar tu nota. Anota por tu cuenta lo que puedas, en un lugar que solo tú veas.**
- `h2`: **Qué te conviene anotar** [BORRADOR]
  - La fecha y la hora.
  - La app o red social donde pasó.
  - Qué pasó, con las palabras exactas si puedes.
  - El usuario o enlace de quien lo hizo.
- Línea final: **Cuando puedas guardar aquí, te pediremos crear un PIN.**
- Botones: **Llamar a una línea de ayuda** → `/#/a4` · **Volver a qué hacer** → `/#/a1`

### 7.3 Estados, accesibilidad y foco

- Vacío: no aplica. Cargando: sin indicador. Error: sección 14. Sin conexión: banda, igual funcionamiento.
- No se copia nada al portapapeles (T-03).
- Orden: `h1` → Cambiar → Llamar → Volver.

---

## 8. Selector de tipo y las 4 guías (`/#/a2`, `/#/a2/1` a `/#/a2/4`, RF-03)

### 8.1 Selector

**Propósito:** elegir la guía. **Disposición:** `h1` en `type.h2`; cuatro filas altas con título `type.bodyLarge` peso `medium`, `color.text`, y descripción `type.caption`, `color.textMuted`; `min-height` 72, separador `color.border`. Sin íconos. El mismo bloque, sin descripciones, va al final de `/#/a1`.

- `h1`: **¿Qué está pasando?**
- Texto de apoyo: **Elige lo que más se parezca. Puedes ver más de una.**

| Ruta | Título | Descripción [BORRADOR] |
|---|---|---|
| `/#/a2/1` | **Mensajes ofensivos** | Insultos, burlas o mensajes que te lastiman. |
| `/#/a2/2` | **Perfil falso** | Alguien se hace pasar por ti. |
| `/#/a2/3` | **Contenido íntimo** | Comparten fotos o videos tuyos, o dicen que lo harán. |
| `/#/a2/4` | **Amenazas** | Te dicen que te van a hacer daño a ti o a alguien más. |

La elección de tipo no se guarda (`direccion-visual.md` §3.6). Foco: `h1` → cuatro filas en orden. Nombre accesible: título y descripción.

### 8.2 Plantilla de guía

De arriba hacia abajo, separación sp.4:

1. `h1` con el nombre del tipo, `type.h2`.
2. Introducción, si la hay: `type.bodyLarge`, `color.text`.
3. Lista `<ol>`: número `type.h3` peso `bold` `color.primary`; verbo en `type.bodyLarge` peso `bold` `color.text`; detalle `type.body`, `color.textMuted`. Separación entre pasos sp.4.
4. Botón principal **Llamar a una línea de ayuda** → `/#/a4`. Botón secundario **Anotar lo que pasó** → `/#/a5`.
5. Nota sobre capturas, si aplica: `type.caption`, `color.textMuted`.
6. Pie: **Esta guía da pasos generales. No es asesoría legal.** `type.caption`, `color.textMuted`.
7. Marca de contenido: aviso informativo. Con `reviewStatus` pendiente: **Borrador. Falta la revisión de una persona.** Cuando exista revisión: **Revisado el D mmm AAAA.** La marca viene del contenido, no se escribe en el código.

**×1.5:** sin cambios estructurales. Desplazamiento vertical.

**Datos que necesita del paquete de contenido:** identificador opaco, título, descripción, introducción opcional, pasos (verbo y detalle), estado de revisión, fecha de revisión (nula hasta que exista). `tech-lead` o `frontend-developer` fijan el esquema.

**Estados:**

| Estado | Comportamiento |
|---|---|
| Vacío o paquete ilegible | Se usa la línea base del *build* (ADR-003). Si tampoco está: **"No pudimos abrir esta guía. Puedes llamar a una línea de ayuda."** + botón a `/#/a4` |
| Cargando | Sin indicador (precaché) |
| Paquete con hash o firma inválidos | Se rechaza en silencio y se conserva el anterior (AC-1.10). No se muestra aviso |
| Sin conexión | Banda. Contenido completo (AC-1.3) |

**Foco:** `h1` → Llamar → Anotar. Los pasos son texto, no controles.

### 8.3 Contenido de las guías [BORRADOR]

**Todo este contenido está pendiente de revisión humana (D-18).** No hay responsable asignado. No es consejo legal. Nada se marca como revisado sin esa revisión.

Nota común para las guías 1, 2 y 4: **Tus capturas se quedan en la galería. Si alguien más revisa tu teléfono, podría verlas.**

#### Guía 1. Mensajes ofensivos

Introducción: **Lo que estás viviendo importa. No es tu culpa.**

1. **No respondas.** Contestar puede hacer que siga.
2. **No borres nada.** Los mensajes te pueden servir después.
3. **Toma capturas de pantalla.** Que se vean el mensaje, la fecha y el usuario.
4. **Reporta la cuenta.** Hazlo desde la app o red social donde pasó.
5. **Bloquea cuando ya tengas tus capturas.** Hazlo si te da tranquilidad.
6. **Cuéntale a alguien de confianza.** También puedes llamar a una línea de ayuda.

#### Guía 2. Perfil falso

Introducción: **Alguien usa tu nombre o tus fotos. Esto se puede reportar.**

1. **No le escribas a ese perfil.** Evita darle más información.
2. **Toma capturas del perfil.** Que se vean la foto, el nombre, el usuario y lo que publica.
3. **Guarda el enlace del perfil.** Te lo pueden pedir al reportarlo.
4. **Repórtalo en la red social.** Busca "reportar" y elige que se hace pasar por ti.
5. **Avisa a tu gente de confianza.** Diles que ese perfil no eres tú.
6. **Si crees que entraron a tu cuenta, cambia tu contraseña.** Hazlo desde un teléfono o computadora de confianza.

#### Guía 3. Contenido íntimo

Introducción: **No es tu culpa. Nadie tiene derecho a compartir esto sin tu permiso.**

1. **No pagues ni cedas si te amenazan.** Hacerlo no garantiza que se detenga.
2. **No borres los mensajes.** Guarda el usuario, los enlaces y las fechas.
3. **No reenvíes las fotos o videos.** Guarda el enlace en lugar de copiarlos.
4. **Repórtalo en la plataforma.** Busca "reportar" y elige contenido íntimo sin permiso.
5. **Busca apoyo.** Habla con alguien de confianza o llama a una línea de ayuda.

Nota: **Si guardas capturas, quedan en la galería. Si alguien más revisa tu teléfono, podría verlas.**

Para quien revise: decidir el caso de personas menores de edad, si se mencionan leyes o trámites (aquí no se mencionan a propósito) y si se incluyen servicios de retiro de contenido (ninguno está verificado). Revisar con especial cuidado el paso 1.

#### Guía 4. Amenazas

Introducción: **Si crees que te pueden hacer daño ahora, tu seguridad va primero.**

1. **Si estás en peligro ahora, busca un lugar con más gente.** Llama para pedir apoyo.
2. **Avisa a alguien de confianza.** Dile dónde estás y qué está pasando.
3. **No respondas ni enfrentes a esa persona.** Puede empeorar las cosas.
4. **No borres nada.** Toma capturas con la fecha y el usuario.
5. **Anota lo que sabes.** Qué dijo, cuándo, y si sabe dónde vives, trabajas o estudias.

Para quien revise: **decidir si el paso 1 debe incluir un número de emergencias.** El 911 no está en RF-02 ni en el PDF y no se agrega por iniciativa de diseño. Ver sección 16.

---

## 9. Directorio (`/#/a4`, RF-02)

**Propósito:** llamar a una línea de ayuda. Sin conexión, sin PIN.

### 9.1 Cómo se ve "sin verificar"

**Decisión [PROPUESTA]:** el estado sin verificar es información, no advertencia.

- El botón **Llamar** tiene el mismo color, tamaño y posición que tendrá una línea verificada, y aparece **antes** del estado.
- El estado es una línea discreta de texto, sin ícono, sin `warn`, sin rojo y sin triángulo.
- Se explica una sola vez, al pie, con un tono que anima a llamar y da una alternativa si no contestan.
- D-18 se cumple: la frase "sin verificar" se lee en cada línea, y no se inventan fechas ni fuentes.

### 9.2 Disposición a 360 px

```
┌────────────────────────────────────────┐
│ [←] Teléfonos              [i] [→ Salir]│
├────────────────────────────────────────┤
│ Líneas de ayuda                        │  h1
│ Toca para llamar. La llamada no        │
│ necesita internet.                     │
│ ┌────────────────────────────────────┐ │
│ │ Consejo Ciudadano                  │ │
│ │ 55 5533 5533                       │ │
│ │ [ Llamar                         ] │ │
│ │ Última verificación: sin verificar │ │
│ └────────────────────────────────────┘ │
│ ┌────────────────────────────────────┐ │
│ │ Policía Cibernética                │ │
│ │ 088                                │ │
│ │ [ Llamar                         ] │ │
│ │ Última verificación: sin verificar │ │
│ └────────────────────────────────────┘ │
│ Todavía estamos revisando estos…       │  aviso informativo
│ La llamada queda en el registro…       │
└────────────────────────────────────────┘
```

**×1.5:** el número mide 36 px y cabe en una línea (aprox. 240 px de los 296 disponibles). "Última verificación: sin verificar" ocupa dos líneas.

### 9.3 Tokens

| Elemento | Tokens |
|---|---|
| `h1` | `type.h2`, peso `bold`, `color.text` |
| Texto de apoyo | `type.body`, `color.textMuted` |
| Tarjeta | `color.surface`, borde `color.border`, `radius.md`, padding sp.4, separación entre tarjetas sp.3 |
| Nombre | `h2`, `type.h3`, peso `medium`, `color.text` |
| Número | `type.h2`, peso `bold`, `color.text`, tabular |
| Llamar | Botón principal, enlace `<a href="tel:…">` |
| Estado | `type.caption`, `color.textMuted` |
| Explicación | Aviso informativo |
| Registro de llamadas | `type.caption`, `color.textMuted` |

### 9.4 Textos y datos finales

- `h1`: **Líneas de ayuda**. Apoyo: **Toca para llamar. La llamada no necesita internet.**
- Sin verificar: **Última verificación: sin verificar**
- Verificada (formato, sin datos reales hoy): **Última verificación: D mmm AAAA. Fuente: \<fuente\>.**
- Aviso: **Todavía estamos revisando estos números. Puedes llamar. Si no te contestan, prueba con la otra línea.**
- Pie: **La llamada queda en el registro de llamadas de tu teléfono.**

| Nombre | Número mostrado | `href` | Fecha | Fuente | Canales de mensaje |
|---|---|---|---|---|---|
| Consejo Ciudadano | 55 5533 5533 | `tel:5555335533` | nula | nula | ninguno |
| Policía Cibernética | 088 | `tel:088` | nula | nula | ninguno |

Datos tomados del PDF, **no verificados** (D-18, C-22). AC-1.10 queda **no cumplido** en esta parte. No se agregan horarios ni descripciones de cada línea porque no tienen fuente.

**Regla de "Escribir":** se dibuja solo si el contenido trae un canal con fuente documentada. Hoy no hay ninguno: **el botón no existe en el DOM** (ni deshabilitado ni oculto). Si llega a existir: botón secundario **Escribir** debajo de Llamar, separación sp.2.

**La fecha de ejemplo no existe:** ningún dato de prueba debe llegar a producción con una fecha de verificación.

### 9.5 Estados

| Estado | Comportamiento |
|---|---|
| Vacío o paquete ilegible | No debe ocurrir: la línea base viene en el *build*. Respaldo fijo en el *shell*: **"No pudimos abrir la lista. Puedes marcar directo: 55 5533 5533 o 088."** con los dos números como enlaces `tel:` |
| Cargando | Sin indicador. Nunca un esqueleto sobre un número de teléfono |
| Paquete inválido | Se conserva el anterior, sin aviso |
| Sin conexión | Banda. Todo funciona igual (AC-1.2) |
| Dispositivo sin teléfono (computadora) | El número sigue visible como texto. La app no puede detectar si `tel:` falló, así que no muestra error |

### 9.6 Accesibilidad y foco

- Cada tarjeta es un `<article>` con `aria-labelledby` hacia su nombre.
- Llamar: `aria-label="Llamar a Consejo Ciudadano, 55 5533 5533"` y `aria-label="Llamar a Policía Cibernética, 088"`.
- Orden: `h1` → Llamar (Consejo) → Llamar (Policía). Sin más paradas.

---

## 10. Crear PIN (`/#/p1`, RF-16, D-02, D-03)

**Propósito:** crear el secreto que protege expediente y contactos. Se llega desde Mi expediente o Contactos si no hay `crypto_meta`. En la Fase 2 también se llegará antes del primer registro.

**Rechazo de PIN débil:** `direccion-visual.md` §5.3 dice "sugerencia suave, no bloqueo", pero `encrypted-record-format.md` §8.1 exige rechazarlo. **Se sigue el contrato: el PIN débil se rechaza.**

### 10.1 Pasos

Pasos internos de una sola ruta, indicados como **Paso N de 3** (`type.caption`, `color.textMuted`). No se guarda nada hasta el final (contrato §8.1.6).

**Paso 1. Aviso.** `h1` en `type.h2`, texto, aviso de atención, casilla, botones.

- `h1`: **Crea tu PIN**
- **Tu PIN protege tu expediente y tus contactos. Las guías y las líneas de ayuda nunca lo piden.**
- Aviso: **Si olvidas tu PIN, nadie puede recuperarlo: ni tú ni nosotros. Perderías lo que guardes aquí.**
- `type.body`, `color.textMuted`: **Si borras los datos del navegador o desinstalas la app, también se borra lo que guardes.**
- Casilla (48×48 de área, caja de 24 px, borde `color.border`, marcada en `color.primary`): **Entiendo que mi PIN no se puede recuperar.** Sin marcar por defecto.
- **Crear PIN** (principal) · **Prefiero usar una frase de paso** (secundario)
- Sin marcar la casilla, los botones siguen activos. Al tocar: `states.error` en la casilla, **"Marca la casilla para seguir."**, foco en la casilla.

**Paso 2. PIN.** `h1`: **Escribe un PIN**. Ayuda: **De 4 a 6 dígitos. Si puedes, usa 6.** Teclado de la sección 11.1, con la tecla **Seguir**.

| Caso | Mensaje (aviso de atención, `role="alert"`) | Efecto |
|---|---|---|
| Menos de 4 dígitos | **Escribe al menos 4 dígitos.** | Conserva lo escrito |
| PIN de la lista débil | **Ese PIN es muy fácil de adivinar. Elige otro.** | Borra lo escrito. No dice cuál regla falló ni muestra la lista |

Lista y validación: las define `core/lock` según contrato §8.1 (0000, 1111…, 1234, 123456, 654321, 000000, 121212, 2580, 1212…). La lista final es de `security-engineer`.

**Paso 3. Confirmar.** `h1`: **Escríbelo otra vez**. Teclado con la tecla **Guardar**. Si no coincide: vuelve al Paso 2, borra ambos, mensaje **"No coinciden. Vuelve a escribir tu PIN."**

**Preparando.** Tras Guardar, teclado oculto y `role="status"`: **"Preparando… Esto puede tardar unos segundos."** Salir sigue activo. Salir aquí cancela el alta sin escribir nada, salvo que la transacción ya haya terminado.

**Listo.** Solo se muestra si la verificación del contrato §8.1.5 pasó.

- `h1` en `color.success` con ícono de check: **Listo. Ya tienes PIN.**
- **Guárdalo en tu memoria. No lo anotes donde otra persona pueda verlo.**
- Botón principal: **Continuar** → destino original (`/#/d1` o `/#/d2`), por reemplazo.

### 10.2 Frase de paso (opcional)

Se llega con "Prefiero usar una frase de paso". También exige la casilla del Paso 1.

- `h1`: **Crea tu frase de paso**
- **Una frase larga es más difícil de adivinar, incluso si alguien copia los datos de tu teléfono. A cambio, toma más tiempo escribirla.**
- **Usa 5 palabras al azar, o al menos 14 caracteres. No uses canciones, nombres ni fechas.**
- Campo **Tu frase de paso**: `type="password"`, `autocomplete="off"`, `autocorrect="off"`, `autocapitalize="none"`, `spellcheck="false"` (SEC-26), `type.body`, `min-height` 56, `color.surface`, borde `color.border`, `radius.sm`.
- Campo **Escríbela otra vez**: mismos atributos.
- Interruptor **Mostrar** (apagado por defecto), botón con `aria-pressed`, que afecta a los dos campos. Justificación: escribir una frase larga sin verla en un teléfono provoca errores.
- Botón principal **Guardar** · enlace **Prefiero usar un PIN**.
- Sin ejemplos de frase, para que nadie copie un ejemplo.

| Caso | Mensaje (`states.error` en el campo) |
|---|---|
| Menos de 14 caracteres | **Tu frase es muy corta. Usa al menos 14 caracteres.** |
| No coinciden | **Las frases no coinciden. Revísalas.** |

El mínimo de 14 sale de `threat-model.md` §4; la app no puede comprobar que sea aleatoria. La normalización (espacios, mayúsculas, acentos) debe fijarla `security-engineer`.

### 10.3 Disposición a 360 px y ×1.5

- Pasos 2 y 3: aprox. 56 + 16 + 18 + 30 + 24 + 40 + 24 + 280 = 488 px. Entra en 640 px.
- **×1.5:** el teclado sigue completo, aprox. 296 px; el título y la ayuda ocupan más líneas y la pantalla se desplaza en vertical. El mensaje de error se muestra encima del teclado. "Guardar" cabe en una tecla de 104 px a 24 px (aprox. 92 px de texto); a ×2 la tecla crece en alto y el texto puede partirse.

### 10.4 Estados

| Estado | Comportamiento |
|---|---|
| Vacío | Puntos sin rellenar: no se muestra nada; se reserva el alto |
| Cargando | "Preparando…", arriba |
| El navegador no permite cifrar (sondeo del contrato §2) | **"Este navegador no puede proteger tus datos. Prueba con Chrome o Safari actualizados. Las guías y las líneas de ayuda funcionan igual."** + botón **Ir al inicio** |
| Falla al guardar | **"No pudimos crear tu PIN. Intenta otra vez. Las guías y las líneas de ayuda funcionan igual."** + **Intentar otra vez** (al Paso 2) + **Ir al inicio** |
| Sin conexión | Banda. Crear PIN no necesita internet |

### 10.5 Accesibilidad y foco

- Paso 1: `h1` → casilla → Crear PIN → Frase de paso.
- Pasos 2 y 3: `h1` → teclado (sección 11.4).
- Frase: `h1` → campo 1 → campo 2 → Mostrar → Guardar → Prefiero usar un PIN.
- Listo: `h1` → Continuar.
- Se aplica el mismo Salir y la misma regla de que nada queda escrito tras salir.

---

## 11. Ingresar PIN (`/#/p2`, RF-16, D-02)

**Propósito:** abrir expediente y contactos. Nunca aparece antes de la ayuda.

### 11.1 Teclado

Propio, 3×4. Mismo teclado en Crear PIN. Sin `<input>`, así no hay teclado predictivo ni ofertas del gestor de contraseñas (ver sección 16).

| Elemento | Medida o tokens |
|---|---|
| Rejilla | 3 columnas iguales en 328 px, separación sp.2: teclas de aprox. 104×`size.pinKeyPx` (64) |
| Tecla de dígito | `color.surface`, borde `color.border`, `color.text`, `type.pinDigit`, `radius.md` |
| Borrar | Mismo estilo, `type.body` peso `medium` |
| Entrar, Seguir, Guardar | `color.primary`, `color.onPrimary`, `type.body` peso `medium`, `radius.md` |
| Fila inferior | **Borrar**, **0**, **Entrar** |
| Teclado físico | Dígitos, Retroceso y Enter funcionan |

Máximo 6 dígitos: las pulsaciones extra se ignoran sin mensaje.

### 11.2 Indicador, sin revelar la longitud

- Los puntos (círculos de 12 px, `color.text`) aparecen a medida que se escribe, centrados en una fila de altura reservada de 40 px. **No hay casillas vacías** que sugieran un largo.
- **No hay autoenvío** en ningún largo. Siempre hace falta tocar Entrar (contrato §7).
- La longitud del PIN no se guarda ni se deduce. Entrar se comporta igual con 4, 5 o 6 dígitos.
- No hay opción de ver los dígitos (T-01).
- Lectores de pantalla: `role="status"` cuenta los dígitos escritos sin decir cuáles: **"2 dígitos escritos."** Nota: el lector puede leer la tecla tocada en voz alta; no se puede evitar desde la app.

### 11.3 Disposición, textos y mensajes

```
┌────────────────────────────────────────┐
│ [←] Acceso                 [i] [→ Salir]│
├────────────────────────────────────────┤
│ Ingresa tu PIN                         │  h1
│              ● ● ● ●                   │
│ [mensaje de intento o pausa]           │
│    [ 1 ]    [ 2 ]    [ 3 ]             │
│    [ 4 ]    [ 5 ]    [ 6 ]             │
│    [ 7 ]    [ 8 ]    [ 9 ]             │
│    [Borrar] [ 0 ]    [Entrar]          │
│ Olvidé mi PIN                          │
└────────────────────────────────────────┘
```

Aprox. 56 + 16 + 30 + 40 + 48 + 280 + 8 + 48 = 526 px. Sin marca de "Contigo" (dirección §5.1). `h1` en `type.h2`.

**×1.5:** el mensaje puede ocupar 3 líneas. La pantalla se desplaza. Como el mensaje queda sobre el teclado, sigue visible al recibir un error.

**Mensajes, según `lockout.fails`** (aviso de atención, encima del teclado, `role="alert"`). Sin las palabras "bloqueo", "seguridad" ni "ataque":

| Fallos seguidos | Espera | Mensaje |
|---|---|---|
| 1 y 2 | Ninguna | **PIN incorrecto. Inténtalo de nuevo.** |
| 3 | Ninguna | **PIN incorrecto. Te quedan 2 intentos antes de una pausa.** |
| 4 | Ninguna | **PIN incorrecto. Te queda 1 intento antes de una pausa.** |
| 5 | 30 s | **PIN incorrecto. Espera 0:30 para intentar de nuevo.** |
| 6 | 60 s | **PIN incorrecto. Espera 1:00 para intentar de nuevo.** |
| 7 | 5 min | **PIN incorrecto. Espera 5:00 para intentar de nuevo.** |
| 8 | 15 min | **PIN incorrecto. Espera 15:00 para intentar de nuevo.** |
| 9 o más | 15 min | **PIN incorrecto. Espera 15:00 para intentar de nuevo.** |

Secuencia según D-02, que sustituye el tope de 1 h del contrato §10.1. Pasan 5 intentos libres: la primera pausa empieza al fallar el quinto.

- Menos de 4 dígitos: **Escribe al menos 4 dígitos.** No cuenta como intento.
- La cuenta regresiva se muestra en `m:ss`, se actualiza cada segundo y sale de `lockout.locked_until` vía `core/lock`. Si se recarga o se cierra, continúa (AC-1.6, SEC-05). La pantalla no calcula la política.
- Durante la pausa, debajo del aviso: **Mientras esperas, las guías y las líneas de ayuda siguen disponibles.** + enlace **Ir al inicio**.
- Fin de la pausa: `role="status"`: **Ya puedes intentar de nuevo.** El teclado se activa.
- Llegada por autobloqueo: aviso informativo **Volvimos a pedir tu PIN para cuidar tus datos.**

**Modo frase de paso** (`auth.mode = 'passphrase'`): `h1` **Ingresa tu frase de paso**; un solo campo con los atributos de la sección 10.2, interruptor Mostrar y botón **Entrar**. Mismos mensajes, cambiando "PIN incorrecto" por **Frase incorrecta**. Enlace **Olvidé mi frase de paso**. Sin mínimo de longitud visible al ingresar.

### 11.4 Estados

| Estado | Comportamiento |
|---|---|
| Vacío | Sin puntos. Entrar activo; si se toca, da el mensaje de 4 dígitos |
| Cargando | Tras Entrar: `role="status"` **"Revisando…"**, teclado deshabilitado, sin mover el diseño. Puede tardar varios segundos (ADR-002). No se fuerza un mínimo. Salir sigue activo |
| Pausa | Teclado con `disabled`. Teclas con `color.textMuted`, mismo borde. El estado se explica con texto, no solo con color. Atrás, Privacidad, Salir, Olvidé mi PIN e Ir al inicio siguen activos |
| Error de lectura | **"No pudimos revisar tu PIN. Cierra la app y ábrela otra vez. Las guías y las líneas de ayuda funcionan igual."** + **Ir al inicio** |
| Sin conexión | Banda. El PIN no necesita internet |

Sin autoborrado por intentos (SEC-07). El mensaje de PIN incorrecto nunca detalla la causa (contrato §8.2.3).

### 11.5 Accesibilidad y foco

- Orden: `h1` → 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → Borrar → 0 → Entrar → Olvidé mi PIN.
- Teclado: `role="group"`, `aria-label="Teclado del PIN"`. Teclas: `aria-label` "1" a "9", "0", "Borrar un dígito", "Entrar".
- Al fallar: lo escrito se borra y el foco queda en la tecla 1.
- Al iniciar una pausa, las teclas quedan deshabilitadas: el foco pasa al aviso (`tabindex="-1"`). Cuenta regresiva `role="timer"` con `aria-live="off"`: el lector anuncia al inicio y al final, no cada segundo.
- Al desbloquear: reemplaza la ruta por el destino y lleva el foco a su `h1`.

### 11.6 Olvidé mi PIN (`/#/p3`)

**Decisión para la Fase 1:** RF-18 llega en la Fase 2, así que **no se muestra "Borrar mis datos"**, ni deshabilitado. Se explica y se ofrecen las salidas que sí existen. En la Fase 1 no hay registros, así que no se pierde nada.

- `h1` en `type.h2`: **Olvidé mi PIN**
- **No hay forma de recuperarlo. Tu PIN no se guarda en ningún lado, por eso nadie puede abrirlo por ti: ni nosotros.**
- **Esta versión todavía no guarda lo que te pasó, así que no has perdido nada.**
- **En una próxima versión podrás borrar los datos desde aquí y crear un PIN nuevo.**
- **Las guías y las líneas de ayuda no necesitan PIN.**
- Botones: **Intentar otra vez** (principal, → `/#/p2`) · **Ir al inicio** (secundario).

Tokens: párrafos `type.body`, `color.text`, separación sp.3. Primer párrafo en aviso de atención. Foco: `h1` → Intentar otra vez → Ir al inicio. Estados: sin carga ni error propios. Sin conexión: banda.

**Limitación que debe quedar a la vista:** en la Fase 1, quien olvide el PIN no puede crear otro desde la app. El texto "no has perdido nada" **debe cambiar en la Fase 2.** En modo frase: mismo texto cambiando "PIN" por "frase de paso".

---

## 12. Expediente y Contactos (`/#/d1`, `/#/d2`, RF-16)

**Propósito:** comprobar la frontera del PIN. Marcadores sin datos. No hay lectura ni escritura de `secure_records`.

**Acceso:** sin `crypto_meta` → `/#/p1`. Con `crypto_meta` y bloqueado → `/#/p2`. Desbloqueado → pantalla. El destino se recuerda en memoria. Sin destino (por ejemplo tras recargar), se usa `/#/d1`. Con la app bloqueada no se muestra contenido (SEC-09).

**Autobloqueo [valores del contrato §10.2, PROPUESTA]:** 2 min de inactividad o 15 s en segundo plano. Si ocurre en estas rutas: pasa a `/#/p2` antes de pintar. En rutas públicas no se cambia de pantalla.

### 12.1 Disposición, tokens y textos

Columna con `h1` en `type.h2`, `color.text`; párrafo `type.body`, `color.textMuted`; botón secundario. El término "expediente" sigue pendiente de probar con personas (dirección §1.2); se usa como texto de trabajo.

**Mi expediente:**
- `h1`: **Mi expediente**
- **Todavía no hay nada aquí. Pronto podrás anotar lo que pasó y guardarlo protegido con tu PIN.**
- **Ir al inicio**

**Contactos:**
- `h1`: **Contactos**
- **Todavía no hay contactos. Pronto podrás agregar a personas de confianza, protegidas con tu PIN.**
- **Ir al inicio**

**×1.5:** sin cambios estructurales.

### 12.2 Estados, accesibilidad y foco

| Estado | Comportamiento |
|---|---|
| Vacío | El texto de arriba. Es el único estado normal en esta fase |
| Cargando | Mientras se lee `crypto_meta`: fondo liso. Si pasa de 200 ms, `role="status"` **"Abriendo…"** |
| Error de lectura | **"No pudimos abrir esta sección. Las guías y las líneas de ayuda funcionan igual."** + **Ir al inicio** |
| Sin conexión | Banda. Funciona igual |

Foco: `h1` → Ir al inicio.

---

## 13. Calculadora neutra (`/calculadora/`, RF-04, D-04, C-33)

**Propósito:** pantalla creíble y funcional para que nadie note la salida. Documento propio, pequeño y precacheado, que funciona sin conexión.

**Requisitos de neutralidad:** sin barra global, sin marca, sin la cadena "Contigo" ni palabras de la lista negra en HTML, JS o atributos de ese documento. `<title>` **Calculadora**. `theme-color` igual a `fondo`. Favicon de calculadora (concepto de ADR-004). Sin enlace al manifiesto de Contigo. Sin escritura en ningún almacenamiento.

### 13.1 Disposición a 360 px

```
┌────────────────────────────────────────┐
│                               12 + 3 × │  expresión
│                                  1,234 │  resultado
│ [ AC ]  [ ⌫ ]  [ % ]  [ ÷ ]            │
│ [ 7 ]   [ 8 ]  [ 9 ]  [ × ]            │
│ [ 4 ]   [ 5 ]  [ 6 ]  [ − ]            │
│ [ 1 ]   [ 2 ]  [ 3 ]  [ + ]            │
│ [ ± ]   [ 0 ]  [ . ]  [ = ]            │
└────────────────────────────────────────┘
```

- Pantalla a alto completo. El teclado se ancla abajo, por encima del área segura. La zona de resultado ocupa el resto, alineada a la derecha y abajo.
- 4 columnas en 328 px, separación sp.2: teclas de aprox. 76×`size.pinKeyPx` (64). 5 filas = 352 px.
- En pantallas bajas (horizontal), las teclas se reducen hasta `size.touchTargetMinPx` (48) y la zona de resultado se reduce antes. Desde 600 px: columna centrada de ancho máximo 360 px.

**×1.5:** teclas con texto a 36 px, que cabe. El resultado se escala a 51 px. Cuando no cabe, baja a `type.h1` y luego a `type.h2` (36 px con ×1.5), y si aun así no cabe, se parte en dos líneas. **Nunca se trunca.**

### 13.2 Tokens

Usa `discretoTemas.calculadora`, sin valores nuevos, en claro y oscuro por igual.

| Elemento | Tokens | Contraste calculado en Fase 0 |
|---|---|---|
| Fondo | `fondo` `#20262B` | |
| Teclas | Fondo `tecla` `#3A444B`, texto `texto` `#F2F5F4`, `type.h2`, `radius.md` | texto/tecla 9.08 |
| Tecla `=` | Fondo `acento` `#7FB89A`, texto `fondo` `#20262B`, peso `bold` | acento/fondo 6.72 |
| Resultado | `texto`, `type.display`, tabular | texto/fondo 13.94 |
| Expresión | `texto`, `type.body` | texto/fondo 13.94 |
| Foco | Anillo `size.focusRingPx` en `texto`, separación `size.focusRingOffsetPx` | texto/fondo 13.94 |

La nota de `discretoTemas` limita estos colores a manifiesto, splash e ícono. Aquí se reutilizan sin cambiarlos. El foco no usa `color.focus` porque ese par con `fondo` no está calculado.

### 13.3 Operaciones

Debe comportarse como la calculadora común de un teléfono. Una calculadora falsa delata.

| Regla | Detalle |
|---|---|
| Precedencia | × y ÷ antes que + y − |
| Entrada | Hasta 12 dígitos. Un solo punto decimal. Formato es-MX: coma de miles, punto decimal |
| Precisión | Resultado redondeado a 12 cifras significativas, sin ruido de punto flotante |
| Números grandes | Notación exponencial desde 1e+15 |
| Operador repetido | Sustituye al anterior |
| Tras `=`, un dígito | Inicia cálculo nuevo. Un operador continúa con el resultado |
| `=` repetido | Repite la última operación |
| `=` sin segundo operando | Usa el valor mostrado como segundo operando |
| `%` | Solo: divide entre 100. Tras + o −: porcentaje del primer operando |
| `±` | Cambia de signo. Sobre 0 no hace nada |
| `⌫` | Borra el último dígito. Tras un resultado, no hace nada |
| `AC` | Borra todo |
| División entre 0 | **No se puede dividir entre 0**, en `type.h3`. El siguiente dígito o AC limpia |
| Sin memoria | No hay historial, memoria, sonido ni vibración |

Casos de prueba: `0.1 + 0.2 =` → `0.3` · `1 ÷ 3 =` → `0.333333333333` · `2 + 3 × 4 =` → `14` · `5 + 2 = = =` → `11` · `200 + 10 % =` → `220` · `50 %` → `0.5` · `5 ÷ =` → `1` · `1234567 × 1000 =` → `1,234,567,000` · `5 ÷ 0 =` → mensaje.

Teclado físico: dígitos, `.`, `+`, `-`, `*`, `/`, `%`, Enter o `=`, Retroceso, Esc.

### 13.4 Cómo se regresa [PROPUESTA]

**Secuencia: tocar `÷` tres veces seguidas y luego `=`.** Lleva a Inicio con `location.replace('/')`, sin animación. Otra tecla entre medio reinicia la cuenta.

| Criterio | Evaluación |
|---|---|
| No delata | No hay botón, ni texto, ni cambio visual, ni atributo que lo sugiera. `÷ ÷ =` (dos veces) se comporta como cálculo normal |
| Toque accidental | Muy poco probable: nadie repite división tres veces |
| Accesible | Solo toques, sin tiempo límite ni gestos de presión larga. Funciona con TalkBack, VoiceOver y teclado físico (`/ / / Enter`) |
| Sin datos | No necesita PIN ni almacenamiento |

**Otra vía, siempre disponible:** cerrar la app por completo y abrirla otra vez: abre en Inicio.

**Dónde se enseña:** "Cómo funciona Salir" en Inicio y en Privacidad. Nunca en la calculadora.

**Qué ocurre al volver:** Inicio, sin la hora ni la pantalla previa, con los datos bloqueados.

**Opciones descartadas:**

| Opción | Por qué no |
|---|---|
| Teclear el PIN y `=` (dirección §4.2) | No todas las personas tienen PIN. Convierte la calculadora en un intento de PIN fuera de la política de pausas, y un cálculo normal podría activarlo |
| Presión larga sobre `=` o sobre el resultado | Se puede activar por accidente y es más difícil con lector de pantalla |
| Código elegido por la persona | Requiere ajustes y almacenamiento que no hay en esta fase. Buena mejora para después |

**Riesgos residuales:**

- La secuencia es fija. Quien conozca Contigo y sospeche puede probarla. Solo llega a Inicio, que es público; los datos siguen tras el PIN. Pero revela que se usa la app (A-03).
- Quien no conozca la secuencia depende de cerrar y volver a abrir. Si Android reanuda la app sin recargar [NO VERIFICADO], tiene que cerrarla desde apps recientes. **Sin esto, una persona podría quedarse atorada en la calculadora sin saber cómo volver.**
- Desde la calculadora a la ayuda hay 4 toques más 1 de Inicio = 5. AC-1.1 cuenta desde la pantalla principal, así que no se incumple, pero conviene que el responsable lo conozca.
- En la Fase 1, el selector de apps de Android mostrará el nombre instalado "Contigo" sobre la calculadora hasta que exista RF-15.

### 13.5 Estados

| Estado | Comportamiento |
|---|---|
| Vacío | Muestra `0` |
| Cargando | Sin indicador. `fondo` liso hasta pintar (ver marca m2, sección 4.3) |
| Error | Solo el mensaje de división entre 0. Si falla el JS, el documento muestra `fondo` liso, sin marca |
| Sin conexión | Sin banda ni diferencia alguna. La calculadora no necesita red |

### 13.6 Accesibilidad y foco

- `h1` visualmente oculto: **Calculadora**. Resultado en `<output>` con `aria-live="polite"`, que anuncia solo tras `=` o error.
- Nombres: dígitos "0" a "9"; `AC, borrar todo`; `Borrar un dígito`; `Por ciento`; `Entre`; `Por`; `Menos`; `Más`; `Igual`; `Cambiar signo`; `Punto`.
- Orden: `h1` no recibe foco inicial; teclas por filas, de izquierda a derecha.

---

## 14. Banda sin conexión y avisos de error (RF-36, RNF-7, RNF-9)

### 14.1 Banda

- Debajo de la barra, en todas las rutas salvo la calculadora. Fluye con el contenido (no fija), ancho completo, `min-height` 40, padding sp.2/sp.4, `color.infoBg`, `color.infoText`, `type.caption`, `states.offline`. Sin íconos de alerta.
- **Texto:** **Sin internet. Las guías y las líneas de ayuda siguen disponibles.**
- Fuente: `navigator.onLine` más eventos `online` y `offline`. Esa señal puede equivocarse, así que nada se bloquea por ella.
- `role="status"`: se anuncia una vez. Se oculta sin aviso al volver la conexión. No recibe foco.
- **×1.5:** dos líneas.

En la Fase 1 ninguna función requiere internet, así que el mensaje "Esto necesita internet" (dirección §2.6 g) aún no se usa.

### 14.2 Catálogo de avisos

Regla: decir qué pasó, qué sigue y que la ayuda sigue disponible. Sin códigos ni tecnicismos. Ningún error muestra datos técnicos en pantalla.

| ID | Cuándo | Texto final | Acciones | Tokens |
|---|---|---|---|---|
| E-01 | Falla una pantalla (frontera de error) | **Algo falló en esta pantalla. Tus guías y líneas de ayuda siguen aquí.** | Ir al inicio | Aviso de atención. Barra activa |
| E-02 | Ruta inexistente | **No encontramos esta pantalla.** | Ir al inicio | `h1` `type.h2` |
| E-03 | Guía ilegible, sin línea base | **No pudimos abrir esta guía. Puedes llamar a una línea de ayuda.** | Llamar a una línea de ayuda | Aviso de atención |
| E-04 | Directorio ilegible, sin línea base | **No pudimos abrir la lista. Puedes marcar directo: 55 5533 5533 o 088.** | Enlaces `tel:` | Aviso de atención |
| E-05 | Paquete con hash o firma inválidos | Sin aviso | Se conserva el anterior | |
| E-06 | Paquete con `schemaVersion` mayor | **Hay una versión nueva. Cierra la app y ábrela otra vez para actualizarla.** | Ninguna | Aviso informativo |
| E-07 | Sondeo criptográfico falla | Ver sección 10.4 | Ir al inicio | Aviso de atención |
| E-08 | Falla el alta del PIN | Ver sección 10.4 | Intentar otra vez · Ir al inicio | Aviso de atención |
| E-09 | Falla lectura de `crypto_meta` en `/#/p2` | Ver sección 11.4 | Ir al inicio | Aviso de atención |
| E-10 | Falla lectura en `/#/d1` o `/#/d2` | Ver sección 12.2 | Ir al inicio | Aviso de atención |
| E-11 | `kdf.iter` menor al mínimo tras desbloquear (contrato §9) | **Actualizamos la protección de tus datos.** | Ninguna | Aviso informativo |

Los errores no se escriben con detalle en consola ni se envían a ningún lado. Nunca contienen el PIN.

### 14.3 Cobertura al pasar a segundo plano (SEC-27)

Con `visibilitychange` a `hidden`: se oculta el contenido y queda fondo liso `color.bg`, sin texto ni ícono. Al volver: si venció el autobloqueo en una ruta protegida, se bloquea antes de pintar. Es mejor esfuerzo: el sistema puede capturar la miniatura antes [NO VERIFICADO].

---

## 15. Contrastes y tokens

**Tokens nuevos: ninguno. `design-tokens.json` no se modificó.**

Pares usados ya calculados con script en la Fase 0 (`direccion-visual.md` §2.2 y `design-tokens.json`):

| Par | Claro | Oscuro |
|---|---|---|
| `text` / `bg` | 13.50 | 15.45 |
| `text` / `surface` | 14.69 | 13.79 |
| `textMuted` / `bg` | 7.10 | 9.51 |
| `textMuted` / `surface` | 7.73 | 8.49 |
| `onPrimary` / `primary` | 7.45 | 9.56 |
| `primary` / `bg` | 6.85 | 9.72 |
| `onExit` / `exit` | 12.32 | 13.54 |
| `warnText` / `warnBg` | 7.82 | 10.20 |
| `infoText` / `infoBg` | 8.48 | 9.99 |
| `link` / `bg` | 7.58 | 11.28 |
| `success` / `bg` | 5.94 | 10.30 |
| `border` / `bg` (componente) | 3.27 | 5.34 |
| `border` / `surface` (componente) | 3.56 | 4.77 |
| `focus` / `bg` (componente) | 7.34 | 8.73 |
| Calculadora: `texto`/`fondo`, `texto`/`tecla`, `acento`/`fondo` | 13.94, 9.08, 6.72 | Iguales |

Pares nuevos sin script. **Calculados a mano, sin ejecutar: [NO VERIFICADO].** En esta sesión no había herramienta para ejecutar código. `frontend-developer` o `qa-engineer` deben recalcularlos.

| Par | Claro | Oscuro | Umbral |
|---|---|---|---|
| `danger` / `surface` (borde de error) | 7.62 (igual que `onDanger`/`danger`, porque ambos fondos son `#FFFFFF`) | ≈ 8.0 | 3.0 |
| `danger` / `bg` (borde de error) | ≈ 7.0 | ≈ 9.0 | 3.0 |
| `focus` / `surface` (anillo en la barra y las tarjetas) | ≈ 8.0 | ≈ 7.8 | 3.0 |

Los estados presionados (`states.pressed`) no están calculados **[NO VERIFICADO]**. Son transitorios y conservan el texto.

---

## 16. Conflictos, cambios y decisiones abiertas

### 16.1 Resueltos aquí

| # | Conflicto | Resolución |
|---|---|---|
| 1 | Dirección §5.3 "sugerencia suave" contra contrato §8.1 | Se sigue el contrato: se rechaza |
| 2 | Contrato §10.1 y ADR-002 D7 (tope 1 h) contra D-02 | Prevalece D-02: tope de 15 min |
| 3 | Dirección §1.2: "Te quedan 2 intentos" en los intentos 3 y 4 | Corregido según el número real (sección 11.3) |
| 4 | Dirección: "Estás en un lugar seguro" | Se elimina: la app no puede prometerlo (principio 5 de la dirección). Se usa "Respira. Vamos paso a paso." |
| 5 | Dirección: "Empecé a anotar la hora", "guardar lo que pasó" | Se cambian porque en la Fase 1 no se guarda |
| 6 | Dirección: "Ver" dígitos del PIN, opcional | No se incluye (T-01) |
| 7 | Dirección §5.2: indicador de 4 a 6 puntos | Solo aparecen los escritos |
| 8 | Dirección: botones "Hecho", navegación inferior, Aprender, Más | Fuera de la Fase 1 |
| 9 | Dirección §1.2 (rojo solo para destruir) contra `states.error` (borde `danger`) | PIN: aviso de atención, sin rojo. Campos de fecha, hora, frase y casilla: `states.error`. Texto del error siempre en `color.text` |
| 10 | Dirección §1.2: "si te sientes lista" | Se reescribe sin marca de género |

### 16.2 Decisiones que no me corresponde cerrar

| # | Tema | Quién | Qué hace falta |
|---|---|---|---|
| A | Protocolo de historial de la sección 3 | `frontend-developer`, `security-engineer` | Revisarlo. Validar 3.7 en dispositivos reales. Es un cambio de enrutado |
| B | Teclado propio contra SEC-26 y T-01, que mencionan `type=password` e `inputmode=numeric` | `security-engineer` | Confirmar que el teclado propio cumple la intención. Si no, reabrir |
| C | Secuencia de regreso `÷ ÷ ÷ =`, fija y conocida | Responsable, `security-engineer` | Aprobar [PROPUESTA] o pedir código personal |
| D | Número de emergencias (911) en Amenazas | Responsable y revisor de D-18 | Decidir si se agrega. **Importante para quien esté en peligro inmediato** |
| E | Responsables de teléfonos y guías (D-18) | Responsable | Asignarlos. Sin revisión, AC-1.10 no se cumple y no se publica |
| F | AC-1.1 y RF-01: "registro iniciado" | Responsable | Aquí significa hora capturada en memoria y pantalla abierta. No persiste hasta la Fase 2. Confirmar que se acepta |
| G | "PIN obligatorio antes del primer registro" | Fase 2 | En la Fase 1 no hay registros: solo se llega al PIN por Expediente o Contactos |
| H | Olvidé mi PIN sin salida para crear uno nuevo | Responsable | Se acepta en la Fase 1 (sin datos) o se adelanta un restablecimiento mínimo |
| I | Mínimo de 14 caracteres y normalización de la frase | `security-engineer` | Confirmar. El contrato no lo fija |
| J | `tel:5555335533` sin +52 | Revisor de D-18 | Confirmar marcación. El 088 no admite prefijo internacional [NO VERIFICADO] |
| K | ADR-004 prohíbe "ayuda" y otras palabras visibles en versiones discretas, pero RF-01 nombra "Me están acosando" | D-05, Fase 2 | No afecta a esta fase |
| L | Palabra "expediente" | Pruebas con personas | Sigue pendiente (dirección §1.2) |
| M | Lista negra de SEC-16 (sección 2) | `security-engineer` | Aprobar |
| N | Sin cambio de PIN ni de frase en la Fase 1 (C-16; contrato §8.4) | Responsable | Quien elija PIN o frase no puede cambiarlos desde la app en esta fase. Confirmar que se acepta |

---

## 17. Criterios de verificación para `qa-engineer`

Nada de esto se ha ejecutado.

| AC | Comprobación derivada de esta especificación |
|---|---|
| AC-1.1 | Desde Inicio, 1 toque abre `/#/a1` con la hora visible. 2 toques llegan a `/#/a5`, con esa misma hora. Tras Salir y regresar, no hay hora conservada; sin escritura de la hora en IndexedDB, `localStorage` ni `sessionStorage` |
| AC-1.2 | Con red cortada, `/#/a4` se alcanza con 1 toque. Cada línea tiene `tel:` correcto. No existe "Escribir" en el DOM. Cada línea contiene "sin verificar". No hay fechas |
| AC-1.3 | Con red cortada, se abren las 4 guías y muestran su marca de borrador |
| AC-1.4 | Sección 3.8. Mas una revisión manual de bfcache en dispositivo real |
| AC-1.5 | Fuera del alcance de la UI. Además: la longitud del PIN no aparece en `crypto_meta` |
| AC-1.6 | Tabla de 11.3 con reloj simulado: mensaje y espera exactos en los fallos 1 a 10. Recargar conserva la pausa. Salir, Privacidad e Ir al inicio siguen activos |
| AC-1.7 | Con red cortada y con API en 5xx, cargan las rutas 1 a 9, 15 y 17 |
| AC-1.12 | axe-core en las 17 rutas, tema claro y oscuro. No sustituye una revisión WCAG |
| PIN | Sin autoenvío con 4, 5 ni 6 dígitos. 0000, 1234, 123456 se rechazan. Confirmación distinta regresa al Paso 2. Menos de 4 dígitos no cuenta como intento |
| Calculadora | Casos de 13.3. `÷ ÷ ÷ =` regresa. `÷ ÷ =` no regresa. Sin red funciona. Ningún almacenamiento cambia al usarla |
| SEC-16 | Lista negra de la sección 2 contra rutas y `<title>`: 0 coincidencias |
| Texto | A ×1.5 y ×2, a 360 px: sin desplazamiento horizontal; Salir visible y operable en todas las rutas con barra |

Sin verificar en este documento: lectores de pantalla (TalkBack, VoiceOver), renderizado real, dispositivos reales y pruebas con personas (RNF-9).
