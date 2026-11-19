# Fase 2: decisiones cerradas

> **Fuente:** aprobación del responsable del proyecto, 2026-11-17.
> El mismo día se aprobó el **cierre de la Fase 1** y el alcance de `fase-2-alcance.md`.
> **Prioridad:** si un ADR o contrato en estado "Propuesto" contradice este documento, **prevalece este documento**.

## Decisiones de entrada

### D-05: modo discreto (RF-15)
**Decisión:**
- Se mantienen dos modos: **Calculadora** (por defecto) y **Contigo**.
- En Ajustes o Privacidad habrá una pantalla para cambiar de modo y explicar cómo instalar cada versión.

**Efecto en la Fase 2:**
- No se agregan versiones nuevas, como "notas".
- La preferencia sigue en `localStorage` (`p.a`), porque la pantalla de salida necesita leerla de forma síncrona.

### D-07: evidencias (RF-06)
**Se aceptan solo:**
- imágenes **JPEG, PNG y WebP** de hasta **5 MB por archivo**;
- enlaces URL.

**Se rechazan, con un mensaje claro:** HEIC sin convertir, audio, video y cualquier otro formato.

**Efecto en la Fase 2:**
- El formato se detecta por la **firma de los bytes**, no por la extensión ni por el tipo que declara el navegador.
- 5 MB = **5 242 880 bytes** (5 MiB).
- Los enlaces solo pueden ser `http` o `https`, de hasta 2048 caracteres.
- La imagen se guarda **sin recomprimir**, para conservar su valor como prueba. Va cifrada con su SHA-256.

### D-09: borrar datos (RF-18)
**Decisión:** se aprueba el **modo A**, con doble confirmación.
- **Se borran** el expediente completo y las preferencias locales.
- **Se conservan** el service worker y la caché sin conexión, para que la ayuda siga funcionando sin internet.

**Efecto en la Fase 2:**
- Se borra la base `pwa-data` completa (contrato §8.6: primero `crypto_meta`), además de `localStorage` y `sessionStorage`.
- No se borra el precaché del shell ni el contenido base.

### D-10: PDF (RF-09)
**Decisión:**
- **Sin contraseña** y **sin reimportación**.
- Antes de descargar se avisa de forma explícita que el archivo **no está cifrado**.

**Efecto en la Fase 2:** el PDF es una salida de una sola vía. RF-19 debe decirlo.

## Propuestas del alcance

| Propuesta | Decisión | Efecto |
|---|---|---|
| Descifrar bajo demanda en la línea de tiempo (RF-07) | **Aprobada** | La lista descifra solo los incidentes, que son registros pequeños. Cada evidencia se descifra al abrirla |
| Borrado individual de incidentes y evidencias | **Aprobado** | Borrar un incidente borra también sus evidencias, en la misma transacción |
| Editar incidentes | **No por ahora** | No hay interfaz de edición. Internamente, el incidente se vuelve a cifrar al agregar o quitar una evidencia; sus campos no cambian |

## Decisión adicional (2026-11-17, al implementar RF-18)

**Se puede borrar todo sin el PIN, desde "Olvidé mi PIN".**

**Por qué:** D-03 no tiene recuperación. Sin esta salida, quien olvide el PIN no podría volver a usar el expediente nunca.

**Cómo funciona:**
- Con la sesión abierta, se borra desde Mi expediente.
- Sin PIN, se llega por Ingresar PIN → Olvidé mi PIN → Borrar todo y empezar de nuevo.
- En los dos casos hay doble confirmación: un paso de explicación y otro en el que hay que escribir **BORRAR**.

**Riesgo aceptado por el responsable:** quien tenga el teléfono en la mano, incluido el agresor, puede destruir la evidencia con esas dos confirmaciones. La mitigación es el aviso explícito y recomendar exportar el PDF (RF-09) como respaldo, cuando exista. RF-19 debe explicarlo.

## Siguen abiertas

- **D-08:** RF-17 sigue fuera de la fase.
- **Opción C, borrador sellado:** no se decidió en esta aprobación. La hora de RF-01 sigue solo en memoria, y el almacén `sealed_drafts` no se crea.
- **Revisión jurídica del aviso de privacidad (C-24):** sigue pendiente.
