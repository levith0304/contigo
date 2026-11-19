# AC-1.12: auditoría automatizada con axe-core

> Fecha de ejecución: 2026-11-17. Resultado: **cumplido en la parte automatizada**.
> No sustituye la revisión manual con TalkBack y VoiceOver ni las pruebas con personas (RNF-9).

## Cómo se ejecutó

| Elemento | Valor |
|---|---|
| Herramienta | axe-core 4.x mediante `@axe-core/playwright` 4.14.0 y `@playwright/test` 1.65.1 |
| Navegador | Microsoft Edge instalado en el sistema (`channel: 'msedge'`), emulación móvil Pixel 7 (412×839, táctil) |
| Temas | Claro y oscuro (`prefers-color-scheme`) |
| Build | `vite build` + `vite preview`: el mismo build y la misma CSP que se publican |
| Reglas | WCAG 2.0, 2.1 y 2.2, niveles A y AA (incluye 2.5.8, tamaño del objetivo) y buenas prácticas de axe |
| Criterio de fallo | Cualquier infracción `critical` o `serious`. Las `moderate` y `minor` se reportan, pero no hacen fallar la suite |
| Comando | `pnpm --filter @contigo/web test:a11y` (en este equipo: `corepack pnpm run test:a11y` dentro de `apps/web`) |
| Archivos | `apps/web/e2e/screens.a11y.ts`, `apps/web/playwright.config.ts` |
| Reporte crudo | `apps/web/test-results/a11y-report.json`, que se regenera en cada corrida |

No se usó jsdom (`vitest-axe`): sin renderizado real, axe no puede medir el contraste.

## Resultado

**18 pruebas pasaron. Se auditaron 26 pantallas y estados por tema, 52 en total.**

| Impacto | Infracciones |
|---|---|
| Críticas | **0** |
| Graves (`serious`), incluido el contraste | **0** |
| Moderadas | 1 regla en 4 casos (ver abajo) |
| Menores | 0 |

### Pantallas y estados auditados (cada uno en claro y oscuro)

- **Inicio:** normal, con "Cómo funciona Salir" abierto y sin conexión (banda).
- **Guías:** guía inmediata (`/a1`), selector (`/a2`) y las 4 guías por tipo (`/a2/1` a `/a2/4`).
- **Anotar lo que pasó:** `/a5`.
- **Directorio:** `/a4`.
- **Privacidad:** `/i1`, y la ruta no encontrada.
- **Crear PIN (`/p1`):**
  - aviso;
  - aviso con error de casilla;
  - frase de paso;
  - teclado;
  - PIN débil rechazado;
  - confirmar;
  - listo.
- **Sección protegida:** "Mi expediente" desbloqueado (`/d1`).
- **Ingresar PIN (`/p2`):** normal, PIN incorrecto y pausa por intentos (cuenta atrás).
- **Pantalla de salida (`/s/`):** camuflada y transparente.

### Cobertura de reglas clave (casos en que la regla se evaluó y pasó)

| Regla | Casos | Nota |
|---|---|---|
| `color-contrast` | 50/52 | Los 2 restantes son la salida camuflada: no tiene texto |
| `target-size` (2.5.8) | 48/52 | Los 4 restantes son la salida: no tiene controles |
| `button-name`, `link-name`, `aria-*` | 48/52 | Ídem |
| `landmark-one-main`, `region`, `document-title`, `html-has-lang` | 52/52 | |

### Hallazgo moderado (no corregido; intencional)

- **`page-has-heading-one` en la pantalla de salida (`/s/`).**
  - **Camuflada:** no tiene texto por diseño (RF-04: "app congelada", sin nada que delate el tema).
  - **Transparente:** muestra un párrafo, "Sesión cerrada por seguridad".
  - Es una buena práctica, no un criterio WCAG. Se puede convertir ese párrafo en `h1` solo en modo transparente, si el responsable lo aprueba.

### Revisión manual de un resultado "por revisar"

- **Qué pasó:** con "Cómo funciona Salir" abierto, axe no pudo resolver el fondo de "Me están acosando".
- **Causa:** el pulso animado (`.help-btn::after`, detrás del texto y del mismo color `--primary`) ya había empezado. En la auditoría anterior a la animación, el mismo botón pasó.
- **Contraste calculado con los tokens:**

| Tema | Etiqueta | Pista (opacidad 0.92) | Mínimo AA |
|---|---|---|---|
| Claro | 7.45:1 | 6.61:1 | 4.5:1 |
| Oscuro | 9.56:1 | 8.22:1 | 4.5:1 |

## Correcciones al código de la app

**Ninguna.** No hubo infracciones críticas ni graves, así que no se modificó el código de la app. El build generó los mismos hashes de los archivos antes y después.

## Límites

- axe detecta alrededor de un tercio de los problemas WCAG. No evalúa el orden de lectura real, la calidad de los textos alternativos ni la experiencia con lector de pantalla.
- Solo se probó Edge (Chromium) con emulación móvil, no Safari iOS ni Chrome Android reales.
- La pausa por intentos se auditó con el primer escalón (30 s), no con todos.
