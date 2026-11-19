# ADR-002 — Cifrado local de datos y gestión del PIN

- **Estado:** Propuesto
- **Fecha:** 2026-11-06 · **Autor/rol:** security-engineer · **Fase:** 0 (solo documentos)
- **Relacionados:** `docs/security/threat-model.md`, `docs/architecture/contracts/encrypted-record-format.md`; RF-01, RF-05, RF-06, RF-08, RF-09, RF-13, RF-14, RF-16, RF-18, RF-19, RNF-1, RNF-4, RNF-6.
- Etiquetas: [CONFIRMADO] · [SUPOSICIÓN] · [PROPUESTA] · [PENDIENTE] · [NO VERIFICADO].
- **Nota del coordinador:** los `D-xx` de este ADR son locales. La numeración oficial está en `requirements-analysis.md` §3. Equivalencias: D-01→D-01 · D-02→D-03 · D-03→D-10 (el respaldo cifrado con importación sería un requisito **nuevo**) · D-05→D-03 · D-06→D-09 · D-07/D-10→D-07 · D-09→D-02 · D-11→D-08 · D-12→D-18/C-24 · D-04 y D-08 (toques con PIN; PIN señuelo/autoborrado) no tienen equivalente y quedan como puntos abiertos de este ADR.

- **Nota de la Fase 1 (2026-11-06):** decisiones cerradas en `docs/architecture/fase-1-decisiones.md`, que prevalecen sobre este ADR. **Hueco abierto:** el borrador sellado (D5, opción C) no se implementa en la Fase 1 y se decide en la Fase 2 con el formulario de registro. `sealed_drafts` no se crea y `crypto_meta.seal = null`, pero el diseño debe permitir agregarlo después. El interruptor `lock_scope` queda descartado (D-01: siempre `'data'`). La secuencia de D7 termina en 15 min, no en 1 h (D-02).

## 1. Contexto

Contigo guarda en el navegador incidentes, evidencias y contactos de personas que pueden ser vigiladas por quien tiene acceso a su teléfono. Requisitos: datos cifrados en el dispositivo sin cuenta (RF-05/06/08/13, RNF-1); PIN de 4–6 dígitos, sin guardarlo en claro, con bloqueo temporal (RF-16); borrado total con doble confirmación (RF-18); ayuda en ≤ 3 toques sin sesión (RF-01, RNF-6).

Tensiones detectadas:
1. RF-16 ("PIN protege el expediente **y las funciones de ayuda**") contra RF-01/RNF-6.
2. Un PIN de 4–6 dígitos tiene 10^4–10^6 combinaciones: ante copia de los datos, el bloqueo del cliente no sirve (fuerza bruta offline).
3. Perder el PIN = perder los datos (RF-08).
4. El PDF de RF-09 sale del cifrado y "sirve como respaldo" sin que exista importación.

Cifras de costo de ataque son **ESTIMACIONES** con supuestos declarados (threat-model §4; `cost.py`).

## 2. Decisión

**D1. Jerarquía de llaves.** DEK aleatoria de 256 bits cifra los registros con AES‑256‑GCM; una KEK derivada del PIN (PBKDF2‑HMAC‑SHA256 → HKDF) envuelve la DEK; capa opcional de llave ligada al dispositivo (DK, CryptoKey no extraíble). Cambiar PIN re‑envuelve, no recifra. Detalle cerrado en el contrato de formato v1.

**D2. Solo WebCrypto, sin dependencias criptográficas** en v1. Verificador del PIN = autenticación AES‑GCM de la envoltura (no se guarda PIN, hash ni longitud).

**D3. KDF: PBKDF2‑HMAC‑SHA256, mínimo 600 000 iteraciones, calibrado a ~500 ms por dispositivo, parámetros guardados en `crypto_meta`.** No se adopta Argon2id/WASM en v1 (ver alternativas). `kdf.alg` permite migrar re‑envolviendo.

**D4. Sobre `records` v1:** `{id, kind, v, kid, iv(12), ct}` con AAD `id|kind|v|kid`, sin campos en claro ni índices salvo `kind`; relleno a 256/4096 B; una evidencia = un registro (máx. 16 MiB); IV aleatorio, rotación de DEK a 2^22 cifrados.

**D5. Conflicto RF-16 vs RF-01/RNF-6 — Recomendación: opción A + interruptor + C acotado.**
- La **guía y los directorios de ayuda son públicos** (sin PIN y sin backend). El PIN protege expediente, evidencias y contactos.
- Interruptor `policy.lock_scope`: `'data'` (por defecto propuesto) o `'all'` (pantalla de PIN antes de todo, para quien su amenaza principal es que la pareja abra la app).
- **Borrador sellado** (ECDH P‑256 + HKDF + AES‑GCM): con la app bloqueada, el botón de ayuda guarda solo `{t, src}` sellado (tope 20); se importa al desbloquear. Prioridad "Should": el resto del diseño no depende de ello.
- Salida rápida (RF-04) bloquea al instante.
- Contactos (RF-13/14) quedan **tras PIN**; en emergencia con la app bloqueada: desbloquear o llamar a líneas públicas (RF-02). Contacto de emergencia en claro: descartado.

**D6. Pérdida del PIN: sin recuperación por defecto.** `crypto_meta.recovery` queda reservado (`null`). RF-19 debe decirlo con claridad. Aviso de RF-08 antes del primer registro.

**D7. Bloqueo por intentos:** 5 libres; luego 30 s, 60 s, 5 min, 15 min, 1 h y 1 h en adelante; persistido con escritura previa; **sin autoborrado** por defecto. Autobloqueo: 2 min de inactividad, 15 s en segundo plano, suspensión ≤ 120 s para selector/cámara/mensajería.

**D8. Academia, monedas, formatos y preferencias: sin cifrar** (almacenes `academy` y `settings`), con claves genéricas; RNF-4 es mejor esfuerzo sin cuenta y se valida en servidor con cuenta.

**D9. PDF (RF-09):** sin contraseña por defecto con advertencias, metadatos mínimos y EXIF de ubicación fuera; contraseña opcional; el respaldo restaurable es decisión del usuario (D-03).

**D10. Borrado (RF-18):** criptográfico primero (eliminar `crypto_meta`), luego registros y base; sin prometer borrado forense.

## 3. Alternativas consideradas

### 3.1 Conflicto RF-16 / RF-01
| Opción | A favor | En contra | Veredicto |
|---|---|---|---|
| A: ayuda pública, PIN solo datos | Cumple RF-01/RNF-6; no depende de memoria en crisis | La pareja ve el botón de ayuda al abrir la app; contradice parcialmente RF-16 | Base |
| B: todo tras PIN | Cumple RF-16 literal; mayor discreción | Rompe "≤ 3 toques" si cuentan los dígitos; la víctima puede quedarse sin ayuda | Disponible como `lock_scope='all'` |
| C: borrador sellado | Conserva fecha/hora sin PIN y sin texto en claro | Complejidad (ECDH), almacén extra, filtra el número de pulsaciones, permite borradores falsos | Acotado, "Should" |
| A pura (sin sello) | Máxima simplicidad | Se pierde la fecha/hora si no desbloquea | Alternativa si se prefiere cero rastro |

### 3.2 KDF
| Opción | A favor | En contra | Veredicto |
|---|---|---|---|
| PBKDF2‑SHA256 nativo, ≥ 600 000 | Cero dependencias; auditoría trivial; nativo y asíncrono | Débil frente a GPU (≈ 1 min para 10^6 PIN, ESTIMACIÓN) | **Elegido** |
| Argon2id en WASM | Resistente a GPU por memoria (≈ 3–33 min para 10^6 PIN, ESTIMACIÓN) | Dependencia de terceros, WASM requiere `wasm-unsafe-eval` en CSP, tamaño y auditoría de la implementación, ralentiza móviles y consume memoria; [NO VERIFICADO] disponibilidad nativa en WebCrypto | Rechazado en v1; no cambia la conclusión para PIN corto |
| scrypt (JS/WASM) | Memoria‑dura | Mismas objeciones; sin API nativa | Rechazado |
| Sin KDF (hash simple) | Rápido | 10^6 combos en milisegundos | Descartado |

Conclusión: la **frase de paso larga** es la única mejora que cambia la categoría de seguridad (5 palabras ≈ 2^64.6, inviable con cualquier KDF razonable).

### 3.3 Llave ligada al dispositivo (DK)
Protege contra exfiltración por JavaScript (XSS lee los blobs pero no puede exportar la llave); **no** protege contra copia de perfil [NO VERIFICADO por navegador]. Costo bajo y con degradación elegante (`layers=1`). **Incluida**, sin prometer más.

### 3.4 Pérdida del PIN
| Opción | A favor | En contra | Veredicto |
|---|---|---|---|
| Sin recuperación | Sin papel que delate ni dé acceso; coherente con RF-08 | Pérdida total al olvidar PIN | **Por defecto** |
| Clave de recuperación impresa (128 bits) | Rescata olvido | Papel hallado por la pareja = acceso total y delata uso; el papel del usuario no cumple "discreción" | Opcional si el usuario lo aprueba (D-02) |
| Recuperación en servidor | — | Contradice RF-08/RF-31 (nada de incidentes en servidor) | Descartada |

Efecto en RF-18: ninguno (borrar `crypto_meta` destruye todas las envolturas, incluida la de recuperación). Efecto en RF-19: debe declarar la política elegida y que borrar datos del navegador también elimina el registro (RF-08 [CONFIRMADO]).

### 3.5 Otras
- **Cifrar con la DEK en claro envuelta solo por DK (sin PIN):** descartado; no cumple RF-16.
- **ChaCha20‑Poly1305 / XChaCha:** no disponible en WebCrypto estable [NO VERIFICADO]; AES‑GCM basta con IV aleatorio y rotación.
- **Fragmentación de evidencias en v1:** descartada (WebCrypto sin flujo; límite de tamaño razonable).
- **Autoborrado por intentos:** descartado por defecto (permite a la pareja destruir evidencia).
- **PDF con respaldo restaurable cifrado (`.contigo`):** requeriría un requisito nuevo (D-03).

## 4. Consecuencias

**Positivas**
- Cambiar PIN es instantáneo (re‑envoltura); rotación de llaves posible; formato versionado (`v`, `kid`, `schema`, `kdf.alg`).
- Sin dependencias criptográficas: menor superficie de cadena de suministro; CSP sin `wasm-unsafe-eval`.
- La ayuda funciona sin PIN, sin red y sin backend (RNF-6/7).
- Vectores de prueba reproducibles, verificados con dos implementaciones.

**Negativas / riesgos residuales**
- **PIN de 4–6 dígitos no resiste fuerza bruta offline** (≈ minutos con una GPU, ESTIMACIÓN) si copian los datos; solo frase de paso larga lo evita.
- El PDF exportado sale del cifrado (T-05).
- Fuga de metadatos: número y tipo de registros, tamaño aproximado.
- Sin recuperación: pérdida del PIN o limpieza de datos = pérdida total.
- Monedas locales falsificables (RNF-4 no garantizable sin cuenta; bajo impacto).
- App switcher, teclado predictivo, historial, coerción y malware: no protegidos (threat-model §8).
- Con `lock_scope='data'`, quien abra la app ve la ayuda; RF-16 se cumple solo parcialmente.
- Si el navegador no clona CryptoKey en IndexedDB, se pierde la capa DK (degradación a `layers=1`).
- Desempeño de PBKDF2 en móviles gama baja [NO VERIFICADO]: puede forzar un desbloqueo de varios segundos por el piso de 600 000.

**Impacto en otros equipos** (cambios exactos en la sección 12 del contrato): nuevos almacenes `crypto_meta` y `sealed_drafts`; `records` solo con índice `kind`; ordenar la línea de tiempo tras descifrar; `academy` y `settings` fuera del cifrado.

## 5. Decisiones pendientes para el usuario

**BLOQUEANTES** (sin ellas no se cierra el diseño de seguridad y de UX de arranque):

| ID | Pregunta | Recomendación |
|---|---|---|
| **D-01** | RF-16 vs RF-01/RNF-6: ¿la guía y los directorios de ayuda (RF-01/02/03/04) son **públicos sin PIN** (opción A, con interruptor para pedir PIN antes de todo) o van **tras PIN** (opción B)? ¿Se incluye el **borrador sellado** (C)? | A + `lock_scope` (por defecto `'data'`) + C acotado |
| **D-02** | Pérdida del PIN: ¿**sin recuperación** o **clave de recuperación impresa** opcional? | Sin recuperación; aviso claro en RF-08/RF-19 |
| **D-03** | PDF (RF-09): ¿se protege con contraseña (obligatoria/opcional/nunca)? RF-09 dice que sirve de respaldo pero **no define importación**: ¿se acepta un requisito nuevo de **respaldo cifrado con importación**, o el PDF no es respaldo restaurable? | PDF sin contraseña con opción de contraseña; decidir el respaldo cifrado |

**No bloqueantes (se asumirá la recomendación si no hay respuesta):**

| ID | Pregunta | Recomendación |
|---|---|---|
| D-04 | ¿Cuentan los dígitos del PIN como "toques" para RF-01/RNF-6 (si se elige B o `lock_scope='all'`)? | Aclararlo en requisitos |
| D-05 | ¿Se agrega la **frase de paso opcional** (capacidad que RF-16 no pide)? | Sí, como opción avanzada |
| D-06 | ¿RF-18 borra también Academia/monedas/preferencias? ¿Se acepta no cifrarlas? | Opción separada con casilla; sí aceptar |
| D-07 | Evidencias: ¿recomprimir/quitar EXIF? Puede afectar el valor probatorio; requiere consulta legal | Conservar original cifrado; quitar ubicación solo en el PDF por defecto |
| D-08 | ¿PIN señuelo/borrado de pánico (coerción) o autoborrado por intentos, opt‑in? | No en v1 |
| D-09 | PIN obligatorio antes del primer registro (la ayuda nunca lo exige) o configurable al inicio | Obligatorio antes de guardar el primer registro |
| D-10 | Límite de tamaño por archivo de RF-06; formatos permitidos | ≤ 10 MiB; JPEG/PNG/WebP/HEIC [HEIC: NO VERIFICADO soporte en navegadores] |
| D-11 | Eventos que generan notificaciones y si requiere push (RF-17) | No implementar push hasta definirlos |
| D-12 | Revisión legal (LFPDPPP, aviso de privacidad, conservación de logs) | Antes de producción |

## 6. Verificación y trazabilidad
- Vectores y flujos criptográficos: `gen_vectors.py` (Python 3, `cryptography` 50.0.1) y `verify.mjs` (Web Crypto de Node 22.23.4): 11 comprobaciones OK. Scripts en el contrato (apéndices A–C).
- No verificado: rendimiento y comportamiento en Safari/Chrome móviles, contenido de respaldos del SO, velocidades de ataque reales, disponibilidad de Argon2 en WebCrypto, términos vigentes de Safe Browsing.
- Requisitos SEC‑01…SEC‑32 con criterios verificables: `threat-model.md` §9.
