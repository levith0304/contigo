# Fase 2: alcance corregido

> **Estado: borrador, pendiente de aprobación del responsable.** Redactado el 2026-11-17.
> Este documento corrige una lista de RF y RNF que no coincidía con la documentación.
> No agrega requisitos: lo marcado como **[PROPUESTA]** solo se aplica si el responsable lo aprueba.

**Fuentes:**
- `requerimientos.md`: textos de los RF y RNF.
- `plan-por-fases.md` §Fase 2: alcance, orden y criterios.
- `requirements-analysis.md`: conflictos C-xx y decisiones D-xx.
- `ADR-002`: cifrado.

---

## 1. Puerta de entrada

La Fase 2 no empieza hasta que se cumpla lo siguiente:

| Requisito previo | Estado | Bloquea |
|---|---|---|
| Fase 1 aprobada | Pendiente: pruebas físicas y aprobación final | Toda la fase |
| **D-05**: alcance del modo discreto (¿solo nombre e ícono, o también la interfaz? ¿qué versiones?) | Abierta | RF-15 |
| **D-07**: formatos y tamaño de las evidencias. Propuesta: JPEG, PNG y WebP; los topes se fijan con pruebas de cuota. Ojo: las fotos de iPhone pueden ser HEIC | Abierta | RF-06 |
| **D-09**: qué borra "Borrar mis datos". Propuesta: "Borrar mi expediente" y "Borrar todo". El service worker se conserva (modo A) para no romper el uso sin conexión | Abierta | RF-18 |
| **D-10**: si el PDF lleva contraseña y si se puede volver a importar. Propuesta: sin importación; aviso al exportar | Abierta | RF-09 |
| D-08: eventos de las notificaciones | Abierta | Solo RF-17, que queda **fuera** mientras no se resuelva |

---

## 2. Requisitos funcionales

### RF-05: formulario de registro de incidente
- **Qué hace:** registra un incidente de acoso como base del expediente.
- **Entradas:**
  - fecha y hora;
  - plataforma;
  - descripción;
  - datos del agresor (usuario, enlace).
- **Salidas:** incidente guardado y mensaje de confirmación.
- **Restricciones:**
  - cifrado en el dispositivo;
  - no requiere cuenta;
  - **fecha y descripción obligatorias**.
- **Contexto del proyecto:**
  - Usa la ruta `/a5`, que hoy solo orienta.
  - Queda detrás del PIN (D-01, D-02). Se cuenta como "registro" la hora capturada al tocar "Me están acosando" (RF-01).

### RF-06: adjuntar evidencias
- **Qué hace:** adjunta **capturas y fotos** desde la galería o la cámara, y **enlaces**. No incluye audio ni video.
- **Salidas:** evidencias asociadas al incidente.
- **Restricciones:**
  - formatos y tope por archivo según **D-07**;
  - almacenamiento cifrado local.
- **Contexto del proyecto:** el autobloqueo se suspende hasta 120 s mientras está abierto el selector de archivos o la cámara (`core/lock/auto-lock.ts`).

### RF-07: línea de tiempo del caso
- **Qué hace:** muestra en orden cronológico todos los incidentes registrados.
- **Restricciones:**
  - ordena por fecha;
  - usa solo datos locales.

### RF-08: almacenamiento cifrado local
- **Qué hace:** guarda en el navegador, cifrados, los datos del incidente y las evidencias, sin cuenta.
- **Restricciones:**
  - **no se envían a ningún servidor**, ni siquiera con cuenta;
  - **se avisa que limpiar los datos del navegador borra el registro**.
- **Cómo se cifra (ADR-002 y `encrypted-record-format.md`):**
  - Una llave de datos aleatoria (DEK) cifra los registros con AES-256-GCM.
  - La llave derivada del PIN (PBKDF2-HMAC-SHA256, al menos 600 000 iteraciones, luego HKDF) **solo envuelve** esa llave.
  - Cambiar el PIN vuelve a envolver la llave; no hay que recifrar los datos.

### RF-09: exportar el expediente en PDF
- **Qué hace:** genera un PDF ordenado con los **incidentes y evidencias que la usuaria seleccione**. También sirve como respaldo.
- **Restricciones:**
  - se genera en el dispositivo;
  - incluye la fecha de generación.
- **Riesgo (C-11):** el PDF sale del cifrado, con los datos legibles. La contraseña y la importación dependen de **D-10**.

### RF-15: modo discreto
- **Qué hace:** ofrece varias versiones de instalación con nombre e ícono alternativos, como calculadora o notas.
- **Restricciones:**
  - el nombre y el ícono no mencionan acoso;
  - depende de lo que permita el navegador.
- **Contexto del proyecto:**
  - La Fase 1 ya entregó dos manifiestos (calculadora y Contigo). Falta el *spike* en teléfonos reales (AC-1.11).
  - Se deben cumplir los criterios de ADR-004.

### RF-18: borrar mis datos
- **Qué hace:** elimina todos los registros guardados en el dispositivo.
- **Restricciones:**
  - exige **doble confirmación**;
  - es irreversible;
  - termina con un mensaje de confirmación;
  - su alcance depende de **D-09**.

### RF-19: aviso de privacidad
- **Qué hace:** explica qué datos se guardan, dónde y cómo se protegen.
- **Restricciones:**
  - lenguaje sencillo;
  - accesible desde cualquier pantalla. Hoy el enlace "Privacidad" de la barra lleva a un marcador.
- **Cuándo se hace:**
  - Va **al final de la fase**, porque su texto depende de los flujos de datos reales.
  - Las partes de Google y de la cuenta se completan en las Fases 4 y 6.
  - Requiere **revisión jurídica** (C-24): en 2025 entró en vigor una nueva Ley Federal de Protección de Datos Personales en Posesión de los Particulares.

### Fuera de la Fase 2
- **RF-17, notificaciones neutras:** solo entra si se resuelve D-08.
- **RF-10 a RF-14, denuncia y contactos de confianza:** Fase 3.

### Propuesta adicional del plan
- **C-15:** invitación mínima a instalar la app en iPhone y Android, y solicitud de almacenamiento persistente.
- **Motivo:** Safari puede borrar los datos de los sitios no instalados tras 7 días sin uso. Esto era la política de 2020 y no está verificado para el iOS actual.

---

## 3. Requisitos no funcionales

| RNF | Qué exige en esta fase |
|---|---|
| **RNF-1: seguridad de los datos** | Datos del registro cifrados en el dispositivo; toda la comunicación por HTTPS; ninguna llave de API en el cliente; cumplimiento de la ley de datos personales (revisión jurídica, C-24) |
| **RNF-6: rapidez** | "El guardado de datos no presenta retrasos perceptibles": se mide con AC-2.6 |
| RNF-7: sin conexión | Regresión: registro, línea de tiempo y PDF funcionan sin red, y la ayuda sigue sin depender de nada |
| RNF-9: facilidad de uso | Regresión de accesibilidad: axe-core sin infracciones críticas ni graves en las pantallas nuevas |

---

## 4. Criterios de aceptación (de `plan-por-fases.md`)

| ID | Criterio | Requisito | Cómo se mide |
|---|---|---|---|
| AC-2.1 | Fecha y descripción obligatorias: sin ellas no se guarda; al guardar hay confirmación | RF-05 | e2e |
| AC-2.2 | Tras guardar un incidente con textos y una imagen de prueba, **0 coincidencias** de esos textos o bytes en lo almacenado; el descifrado recupera el original; un sobre alterado se rechaza | RF-08, RNF-1 | Pruebas automáticas sobre IndexedDB |
| AC-2.3 | Los flujos de registro hacen **0 solicitudes** de red con datos del incidente | RF-08 | Registro de red con datos sembrados |
| AC-2.4 | Se aceptan los formatos y el tamaño de D-07; el resto se rechaza con un mensaje comprensible | RF-06 | e2e |
| AC-2.5 | La línea de tiempo ordena por fecha un conjunto de 50 incidentes | RF-07 | Prueba unitaria |
| AC-2.6 | Guardar sin evidencia: **≤100 ms** p95; con una imagen de 5 MB: **≤1 s** en el dispositivo de referencia | RNF-6 | Medición **[PROPUESTA]** |
| AC-2.7 | El PDF se genera **sin conexión**, con fecha de generación y solo los incidentes seleccionados; abre en un lector estándar; con 20 imágenes de 3 MB no falla | RF-09 | Prueba automática y manual |
| AC-2.8 | Cada versión del modo discreto cumple ADR-004 (manifiestos válidos, sin palabras prohibidas) | RF-15 | Validación automática y acta manual |
| AC-2.9 | "Borrar mis datos" exige doble confirmación; después, IndexedDB, Cache Storage, service worker y almacenamiento local quedan vacíos, según el alcance de D-09 | RF-18 | Prueba automática que enumera los almacenes |
| AC-2.10 | El aviso de privacidad es accesible desde el 100 % de las rutas, en lenguaje sencillo, y explica qué se guarda, dónde y cómo se protege | RF-19 | Prueba de rutas y revisión jurídica |
| AC-2.11 | Se pide almacenamiento persistente y se avisa que limpiar los datos del navegador borra el registro | RF-08, C-15 | e2e |

**Definición de terminado** (reglas de todas las fases):
- criterios cumplidos con evidencia;
- revisión de `security-engineer`;
- documentación al día;
- regresión de la Fase 1, incluido RNF-7: la ayuda nunca depende del backend;
- aprobación del responsable.

---

## 5. Propuestas tomadas de la lista anterior **[PROPUESTA]**

No están en los requisitos. Se adoptan solo con aprobación.

| Propuesta | Valoración |
|---|---|
| **Línea de tiempo:** descifrar solo lo necesario | Recomendable. Se descifra lo visible (fecha, título corto) y las evidencias bajo demanda. También ayuda al rendimiento |
| **Borrado individual** de un incidente o una evidencia | Recomendable. RF-18 solo cubre el borrado total |
| **Editar un incidente** después de guardarlo | Razonable, pero hay que decidir si conserva la hora original del registro y si se guarda un historial de cambios. Eso afecta su valor como evidencia |
| **Al salir, borrar de la memoria los datos descifrados** | Ya está en el diseño: Salir y el autobloqueo bloquean y descartan la llave. Debe probarse con los datos de la Fase 2 |
| **Mandar a `/s/` al vencer la inactividad** | **Cambia el comportamiento actual.** Hoy, por inactividad, la app se bloquea y pide el PIN, sin pasar por la pantalla de salida. Requiere una decisión nueva. Redirigir al cerrar la pestaña no es posible |
| **Audio como evidencia** | Fuera de RF-06. Implicaría permisos de micrófono, más cuota y otro formato. Requiere ampliar D-07 |
| **"Sin fragmentos recuperables"** | No se puede garantizar desde el navegador, porque el borrado físico del disco no depende de la app. Se verifica lo comprobable (AC-2.9) |

---

## 6. Orden de ejecución (del plan)

1. **En secuencia:**
   - `database-engineer` y `frontend-developer` implementan el esquema de IndexedDB v1 y el almacén de sobres cifrados.
   - `security-engineer` lo revisa.
2. **En paralelo, después del paso 1:**
   - registro (RF-05, RF-06, RF-07);
   - PDF (RF-09), con datos de prueba;
   - modo discreto (RF-15);
   - borrar datos (RF-18).
3. **Al final:** aviso de privacidad (RF-19) y revisión jurídica.
4. **En paralelo:** QA, revisión de seguridad y documentación.
