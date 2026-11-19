# Fase 1: decisiones cerradas y puntos abiertos

> Fuente: respuestas del responsable del proyecto al iniciar la Fase 1 (2026-11-06). Si contradicen a un ADR o contrato en estado "Propuesto", **prevalece este documento**.

## Decisiones cerradas

| ID | Decisión | Efecto en la Fase 1 |
|---|---|---|
| D-01 | **Sí, sin interruptor.** La ayuda (RF-01 a RF-04) es pública sin PIN. El PIN protege expediente y contactos. | `policy.lock_scope` vale siempre `'data'`. No hay interfaz para cambiarlo. El texto de RF-16 queda pendiente de reformular. |
| Opción C (borrador sellado) | **Se decide en la Fase 2**, con el formulario de registro. | No se implementa. El almacén `sealed_drafts` no se crea, y el diseño no debe impedir agregarlo (ver "Hueco reservado"). |
| D-02 | PIN **obligatorio antes del primer registro**. 5 intentos libres; luego pausas de **30 s a 15 min**. | Secuencia: 30 s, 60 s, 5 min, 15 min y 15 min en adelante. Sustituye el tope de 1 h de `encrypted-record-format.md` §10.1. La ayuda nunca pide PIN. |
| D-03 | **Sin recuperación**, con aviso claro. **Frase de paso opcional.** | `crypto_meta.recovery = null`. `auth.mode` admite `pin` y `passphrase`. |
| D-04 | **Calculadora interna** como pantalla neutra. | Calculadora funcional en el mismo origen, sin conexión. |
| D-17 | **Stack aprobado** según ADR-001. Hospedaje y dominio se deciden **antes de la Fase 4**. | La Fase 1 se prueba en localhost con las cabeceras de seguridad. |

## Efecto de la decisión D-02 sobre el riesgo

El tope de 15 min reduce el costo de adivinar el PIN desde la propia app. Las cifras son estimaciones calculadas sobre la política, no mediciones:

| Espacio del PIN | Tope de 1 h (contrato anterior) | Tope de 15 min (D-02) |
|---|---|---|
| 4 dígitos, recorrido completo | ≈ 1.1 años | ≈ 104 días |
| 6 dígitos, recorrido completo | ≈ 114 años | ≈ 28.5 años |

El bloqueo no frena a quien copió los datos del navegador (`threat-model.md` §4).

## Hueco reservado: borrador sellado

- En la Fase 1, la hora del borrador de RF-01 vive **solo en memoria** y se pierde si no se guarda.
- El almacén `sealed_drafts` se podrá agregar en la Fase 2 sin migrar datos: es un almacén nuevo, sin dependencias de los demás.
- `crypto_meta.seal` existe y vale `null` en la Fase 1. El alta no genera el par ECDH. Si se aprueba la opción C, el par se genera en el siguiente desbloqueo.
- Mientras no haya primera publicación, la versión de IndexedDB puede seguir en 1. Después, agregar el almacén sube la versión con un paso `if (oldVersion < k)`.

## D-18: pendiente (bloquea la publicación, no el desarrollo)

Reglas vigentes:

- Se usan los teléfonos del PDF marcados como **no verificados**, y las guías se marcan como **borrador**.
- **No se inventan fechas ni fuentes.**
- La interfaz muestra la fecha de última verificación de cada línea, o **"sin verificar"** mientras no exista.
- "Escribir" solo aparece si hay un canal con fuente documentada.
- AC-1.10 queda **no cumplido** en la parte de verificación. La publicación queda bloqueada hasta una revisión humana.
- Se pueden buscar fuentes oficiales para apoyar la revisión, pero nada se marca como verificado sin esa revisión.

| Campo | Valor |
|---|---|
| Responsable de teléfonos | *por asignar (lo asigna el responsable del proyecto)* |
| Responsable de guías | *por asignar (lo asigna el responsable del proyecto)* |
| Frecuencia de revisión | *por asignar (lo asigna el responsable del proyecto)* |

## Valores de trabajo sin decisión explícita

- **D-16 (lecciones básicas):** no afecta a la Fase 1, porque la Academia llega en la Fase 4.
- **D-19:** se miden los valores **[PROPUESTA]** de `plan-por-fases.md` como valores de trabajo. Siguen pendientes de aprobación.

## Decisiones técnicas del coordinador (2026-11-06)

Se pueden revisar: no cambian ninguna decisión del responsable del proyecto.

| Tema | Decisión | Motivo |
|---|---|---|
| Canal de contenido | Paquete estático firmado en el mismo origen. Se consulta como máximo una vez por sesión. Si falla la red, el hash o la firma, se conserva lo instalado. | AC-1.10 y ADR-003 piden integridad, y un canal estático no necesita backend. |
| Versión de la línea base | Contador común de versiones; se usa siempre la mayor. | Con "versión 0" fija, un teléfono corregido en un despliegue quedaría oculto por un `active` anterior. |
| Versión de IndexedDB | Cualquier cambio de estructura sube la versión, también antes de publicar. Los pasos ya ejecutados no se editan. | Un paso editado no corre donde la base ya existe. |
| Textos de `/#/a1` y `/#/a5` | Viven en el paquete de contenido base, con su marca de borrador. | Son contenido pendiente de revisión (D-18), no texto de interfaz. |

## Etapa 3, bloque 1: apariencia y salida (decisión del responsable, 2026-11-11)

Sustituye a D-04 ("calculadora interna") y a fase-1-pantallas.md §13. Cuando haya contradicción, prevalece este bloque sobre ADR-004.

- **Modo de apariencia:** `camouflaged` (calculadora, por defecto) o `transparent` (Contigo). Se guarda en `localStorage` (`p.a` = `c`/`t`), sin cifrar. No va en IndexedDB `settings` porque la pantalla de salida lo lee de forma síncrona antes de pintar. Si no se puede leer o el valor no es válido, se usa `camouflaged`. RF-18 debe borrarlo.
- **Pantalla de salida única en `/s/`:** no hay calculadora funcional ni secuencia de regreso.
  - En modo camuflado muestra solo el fondo y el ícono de calculadora.
  - En modo transparente muestra el logotipo y "Sesión cerrada por seguridad".
  - No tiene controles; para volver hay que cerrar la app y abrirla otra vez.
- **Regla de historial (aprobada):** Salir, Atrás desde otro sitio y la restauración desde bfcache llevan siempre a `/s/`.
- **Siempre se abre directo en Inicio.** La ayuda no exige PIN. `ProtectedGate` protege solo `/d1` (expediente) y `/d2` (contactos de confianza).
- **Dos manifiestos estáticos:**

| Manifiesto | `id` | `start_url` | Identidad |
|---|---|---|---|
| `/m/calc.webmanifest` | `/calc` | `/` | Calculadora |
| `/m/contigo.webmanifest` | `/` | `/` | Contigo |

  La app enlaza el manifiesto que corresponde al modo; ADR-004 consideraba frágil esta opción. Instalar cada versión en un dispositivo real queda sin verificar, junto con el spike de ADR-004.
- **Pendiente:** no hay interfaz para cambiar de modo (existe `setAppearance`). Falta decidir dónde y cuándo se elige.

## Etapa 3, bloque 3: 911 y contenido de ayuda (decisión del responsable, 2026-11-11)

- **911:** botón "Llamar al 911" con `tel:911`. La llamada la hace el marcador del sistema; la app nunca marca sola.
  - Aparece en Inicio, en la guía inmediata, en la guía de Amenazas y al inicio del directorio.
  - El botón principal "Me están acosando" sigue abriendo la guía, sin llamar (RF-01, AC-1.1).
- **Excepción a D-18:** el 911 es una constante del sistema (número nacional de emergencias). Va en el código, no en el paquete de contenido, y no muestra etiqueta de verificación. Todas las demás líneas siguen D-18: "sin verificar" hasta una revisión humana con fuente y fecha.
- **Contenido base:** las 4 guías de RF-03, los pasos de la guía inmediata y el directorio de RF-02 se empaquetan en el build con el esquema `ContentManifest` (`indexeddb-schema.md` §9.4). Funcionan sin conexión desde la primera carga. Todo está marcado como borrador (`reviewStatus: 'pending'`).

## Cierre de la Fase 1: diseño (decisión del responsable, 2026-11-11)

Prevalece sobre `direccion-visual.md` §1.2 y §2.6 (antes: "sin pulso" y "rojo solo para acciones destructivas").

- **Fondo de contención:** degradado lento, de 14 s, animado solo con `transform` (GPU).
- **Botón "Me están acosando":** elemento central de Inicio, con texto grande y centrado y pulso suave (`transform` y `opacity`). El pulso hace **3 ciclos y se detiene**, porque WCAG 2.2.2 pide poder pausar el movimiento que dura más de 5 s.
- **Movimiento reducido:** las dos animaciones se apagan con `prefers-reduced-motion`.
- **911:** acento de emergencia (`danger` / `onDanger`, contraste 7.62 en claro y 9.10 en oscuro).
- **`/#/a5`:** orientación sin formulario (cómo conservar evidencia). Su acceso está al final de la guía inmediata.

## Entorno de pruebas HTTPS (aprobado por el responsable, 2026-11-12)

- **Dónde:** Cloudflare Pages, proyecto `contigo`, en https://contigo-3up.pages.dev, publicado desde la cuenta de Cloudflare que autorizó el responsable.
- **Qué contiene:** solo el build; no hay datos reales.
- **Nombre:** "Contigo" por decisión del responsable. Riesgo aceptado para pruebas: la URL delata la app aunque se instale como "Calculadora". El dominio de producción sigue pendiente (D-17).
- **Logo:** `imagenes/contigo.svg`, sin metadatos C2PA, solo para la identidad transparente.

## Compromisos antes de cerrar la Fase 1

- **AC-1.9 (HTTPS real) y AC-1.11 (dispositivos reales)** se reportan como **sin verificar**, no como cumplidos.
- El coordinador debe **proponer un entorno de pruebas con HTTPS** (hosting estático gratuito, sin datos reales) para cerrar esos dos criterios y el spike de manifiestos de RF-15. **No se publica nada sin aprobación.**

## Cambios de organización frente a `plan-por-fases.md`

- `tech-lead` no participa, porque no está en el orden aprobado. `frontend-developer` crea el monorepo y la CI.
- `database-engineer` participa en la Fase 1 para los almacenes que esta fase necesita.
- El proyecto vive en `C:\Users\levit\Documents\PWA`, fuera de OneDrive, por decisión del responsable (2026-11-06).
- `pnpm` se ejecuta con `npx`, sin instalarlo en el sistema.
- La carpeta no es un repositorio Git: el flujo de CI se escribe, pero no se puede ejecutar.
