# Plan por fases — Contigo

> Estado: **[PROPUESTA]** para tu aprobación. Nada está implementado ni verificado.
> Requisitos: `docs/requerimientos.md` · Trazabilidad: `traceability.md` · Decisiones: `requirements-analysis.md` (§3).
> **Cómo leer los criterios:** los valores que vienen del PDF están marcados *(PDF)*; el resto son números que propongo para poder medir y están marcados **[PROPUESTA]** hasta que los apruebes (**D-19**). Las pruebas en dispositivo real son manuales y se registran en un acta; no se pueden automatizar en esta sesión.
> No incluyo estimaciones de tiempo: no tengo base para darlas antes de aprobar el stack (D-17).

## Reglas de todas las fases

1. **Puerta de entrada:** las decisiones que bloquean la fase están resueltas (columna "Bloquea" de `requirements-analysis.md` §3).
2. **Definición de terminado:** criterios de la fase cumplidos con evidencia (resultado de pruebas, acta o captura); revisión de `security-engineer`; documentación al día (`technical-writer`); tu aprobación.
3. **Nada se declara verificado sin evidencia.** Las pruebas se informan como: ejecutada y aprobada / ejecutada y fallida / no ejecutada / solo diseñada.
4. **Una falla del backend nunca impide pedir ayuda** (RNF-7): se prueba de nuevo al cierre de cada fase.
5. Regresión: lo de fases anteriores se vuelve a ejecutar al cerrar cada fase.

## Vista general del orden

```mermaid
flowchart LR
  F0[Fase 0\nanálisis y contratos] --> F1[Fase 1\nayuda, PIN, salida rápida, offline]
  F1 --> F2[Fase 2\nregistro, cifrado, privacidad]
  F2 --> F3[Fase 3\ndenuncia, contactos]
  F3 --> F4[Fase 4\nAcademia + Safe Browsing]
  F4 --> F5[Fase 5\nmonedas y tienda]
  F5 --> F6[Fase 6\ncuenta y respaldo]
  F6 --> F7[Fase 7\nadmin, accesibilidad, instalación]
  F1 -. base de datos local .-> F2
  F4 -. API y BD de servidor .-> F6
```

**Paralelismo entre fases [PROPUESTA]:** el backend (CI, migración `0001`, `/health`, `/content/manifest`) no depende del cliente y podría empezar durante las Fases 2–3 para adelantar la Fase 4. Lo mismo el diseño de UX de fases futuras. Es opcional y lo decides tú; el orden de entrega al usuario sigue siendo el de las fases.

---

## Fase 1 — Ayuda inmediata, PIN, salida rápida y sin conexión

**Requisitos:** RF-01, RF-02, RF-03, RF-04, RF-16, RF-36 (infraestructura); RNF-6, RNF-7 (cliente), RNF-8 (línea base), RNF-1 (HTTPS y CSP).
**Puerta de entrada:** D-01, D-02, D-03, D-04, D-16, D-17, D-18 (contenido y teléfonos de RF-02/03), D-19.

**Entregables**
- Monorepo, CI y *shell* con barra global (salida rápida; enlace de privacidad como marcador hasta la Fase 2).
- Botón "Me están acosando", guía por tipo de acoso, directorio con llamar/escribir, inicio de borrador con fecha y hora (RF-01).
- Núcleo criptográfico: PIN, derivación de llave, `crypto_meta`, bloqueo (RF-16). El cifrado de registros (RF-08) se usa a partir de la Fase 2.
- Service worker, paquetes de contenido con verificación de integridad (ADR-003).
- Spike de RF-15 en un Android y un iPhone reales (ADR-004), para fijar `id` y `start_url` antes de publicar.

**Orden de ejecución**
1. **Secuencial:** `tech-lead` crea el monorepo, la CI y el esquema de contenido. Todo lo demás depende de esto.
2. **Paralelo (después de 1):**
   - `ui-ux-designer`: pantallas de alta fidelidad del Bloque I.
   - `frontend-developer`: *shell*, botón, guías, directorio, cargador de contenido.
   - `security-engineer` + `frontend-developer` (módulo `core/crypto` y `core/lock`): PIN y llaves. Directorios distintos, sin choque de archivos.
3. **Secuencial:** service worker y modo sin conexión (necesita el contenido y el *shell*).
4. **Paralelo:** `qa-engineer` (pruebas), `security-engineer` (revisión), spike de RF-15, `technical-writer` (documentación y limitaciones de iPhone para RNF-8).

**Criterios de aceptación**

| ID | Criterio | Requisito | Cómo se mide |
|---|---|---|---|
| AC-1.1 | Desde la pantalla principal, la guía abre con **1 toque**; el inicio del registro con fecha y hora ocurre en **≤3 toques** en total *(PDF: ≤3 toques)* | RF-01, RNF-6 | Prueba e2e (Playwright) que cuenta las interacciones |
| AC-1.2 | El directorio se alcanza en ≤2 toques y cada línea abre `tel:` o el canal de mensaje; todo sin conexión y sin sesión | RF-02 | e2e con red desactivada |
| AC-1.3 | Las 4 guías (mensajes ofensivos, perfil falso, contenido íntimo, amenazas) están disponibles sin conexión | RF-03, RF-36 | e2e con red desactivada |
| AC-1.4 | El botón de salida rápida está en **100 %** de las rutas, incluida la de PIN; al tocarlo, "atrás" no regresa a una pantalla de la app; la pantalla neutra aparece en **≤100 ms** | RF-04 | Prueba automática que recorre la lista de rutas; marca de rendimiento **[PROPUESTA]** |
| AC-1.5 | El PIN no se guarda en texto plano: la base local no contiene el PIN ni un resumen simple del PIN; la verificación usa el KDF de ADR-002 | RF-16 | Inspección automática de IndexedDB + pruebas unitarias |
| AC-1.6 | Tras N intentos fallidos hay bloqueo temporal, con N y tiempos según D-02 (propuesta de UX: 5 intentos, 30 s→15 min) | RF-16 | Prueba unitaria con reloj simulado |
| AC-1.7 | Con la red cortada tras la primera carga, todas las rutas del Bloque I cargan; con el API simulado en error 5xx o agotado, también | RF-36, RNF-7 | e2e |
| AC-1.8 | Carga de las pantallas principales **<3 s** *(PDF)* en perfil "4G lento + CPU 4× más lenta" **[PROPUESTA]** (define "conexión común"); JS inicial **≤150 KB gzip** **[PROPUESTA]** | RNF-6 | Lighthouse móvil y tamaño de *build* |
| AC-1.9 | Cero solicitudes a otros orígenes; CSP sin `unsafe-inline`; solo HTTPS | RNF-1 | Registro de red de Playwright y revisión de cabeceras |
| AC-1.10 | Cada teléfono del directorio tiene fuente y fecha de verificación; un paquete con hash o firma inválidos se rechaza y se conserva el anterior | RF-02, ADR-003 | Prueba negativa + revisión del contenido (**D-18**) |
| AC-1.11 | Funciona en Chrome Android (versión actual y anterior) y Safari iOS ≥16.4 **[PROPUESTA]**; acta del spike de RF-15 con las 5 comprobaciones de ADR-004 | RNF-8, RF-15 | Lista manual firmada |
| AC-1.12 | 0 infracciones críticas de accesibilidad en las rutas del Bloque I | RNF-9 | axe-core **[PROPUESTA]**; no sustituye una revisión WCAG completa |

---

## Fase 2 — Registro, evidencias, cifrado, línea de tiempo, PDF, borrar datos y privacidad

**Requisitos:** RF-05, 06, 07, 08, 09, 15, 18, 19 (y RF-17 solo si se resuelve **D-08**); RNF-1 (cifrado local).
**Propuesta adicional:** invitación mínima a instalar en iPhone/Android (**C-15**).
**Puerta de entrada:** D-05, D-07, D-09, D-10; Fase 1 aprobada.

**Orden de ejecución**
1. **Secuencial:** `database-engineer` + `frontend-developer` implementan el esquema de IndexedDB v1 y el almacén de sobres cifrados (todo lo demás depende de esto). `security-engineer` revisa.
2. **Paralelo (después de 1):**
   - Registro: formulario (RF-05), evidencias (RF-06), línea de tiempo (RF-07).
   - PDF (RF-09), empezando con datos de prueba.
   - Modo discreto (RF-15): manifiestos, íconos, temas.
   - Borrar datos (RF-18).
3. **Secuencial al final:** aviso de privacidad (RF-19), porque su texto depende de los flujos de datos reales; revisión jurídica (**C-24**).
4. **Paralelo:** QA, revisión de seguridad, documentación.

**Criterios de aceptación**

| ID | Criterio | Requisito | Cómo se mide |
|---|---|---|---|
| AC-2.1 | Fecha y descripción obligatorias: sin ellas no se guarda; al guardar hay confirmación | RF-05 | e2e |
| AC-2.2 | Tras guardar un incidente con textos y una imagen de prueba, **0 coincidencias** de esos textos o bytes en el contenido almacenado; el descifrado recupera el original; un sobre alterado se rechaza | RF-08, RNF-1 | Pruebas automáticas sobre IndexedDB |
| AC-2.3 | Los flujos de registro hacen **0 solicitudes** con datos del incidente | RF-08 | Registro de red con datos sembrados |
| AC-2.4 | Se aceptan los formatos de imagen y el tamaño definidos en D-07; el resto se rechaza con mensaje comprensible | RF-06 | e2e |
| AC-2.5 | La línea de tiempo ordena por fecha en un conjunto de 50 incidentes | RF-07 | Prueba unitaria |
| AC-2.6 | Guardar un incidente sin evidencia: **≤100 ms** p95; con una imagen de 5 MB: **≤1 s** en el dispositivo de referencia *(PDF: "sin retrasos perceptibles")* | RNF-6 | Medición **[PROPUESTA]** |
| AC-2.7 | El PDF se genera **sin conexión**, incluye fecha de generación y solo los incidentes seleccionados; abre en un lector estándar; con 20 imágenes de 3 MB no falla en el dispositivo de referencia | RF-09 | Prueba automática + manual |
| AC-2.8 | Cada versión del modo discreto cumple los criterios de ADR-004 (manifiestos válidos, sin palabras prohibidas) | RF-15 | Validación automática + acta manual |
| AC-2.9 | "Borrar mis datos" exige doble confirmación y después IndexedDB, Cache Storage, service worker y almacenamiento local quedan vacíos (alcance según D-09) | RF-18 | Prueba automática que enumera los almacenes |
| AC-2.10 | El aviso de privacidad es accesible desde el 100 % de las rutas, en lenguaje sencillo, y explica qué se guarda, dónde y cómo se protege; las partes de Google y de cuenta se completan al entregar las Fases 4 y 6 | RF-19 | Prueba de rutas + revisión jurídica |
| AC-2.11 | Se solicita almacenamiento persistente y se avisa que limpiar los datos del navegador borra el registro | RF-08, C-15 | e2e |

---

## Fase 3 — Denuncia, formatos gratuitos y contactos de confianza

**Requisitos:** RF-10, 11, 12, 13, 14.
**Puerta de entrada:** D-06, D-11, D-18 (revisión legal de los formatos).

**Orden de ejecución**
1. **Paralelo:** generador y formatos (RF-10, RF-12) · guía de cómo denunciar (RF-11) · contactos (RF-13).
2. **Secuencial:** aviso por mensaje (RF-14), que depende de los contactos.
3. **Paralelo:** QA, seguridad (fuga por el mensaje, cifrado de contactos), documentación.

| ID | Criterio | Requisito | Cómo se mide |
|---|---|---|---|
| AC-3.1 | La denuncia se genera **sin conexión y sin cuenta** a partir del expediente | RF-10 | e2e |
| AC-3.2 | Con el mismo expediente, el texto extraído del PDF tiene **la misma estructura y contenido** en todos los formatos gratuitos; solo cambia la presentación | RF-10, RF-12 | Comparación automática del texto |
| AC-3.3 | Hay al menos 3 formatos gratuitos **[PROPUESTA, D-11]**, disponibles sin completar lecciones; el neutro tiene **0** apariciones de "Contigo" en texto y metadatos | RF-12 | Prueba automática |
| AC-3.4 | La guía cubre las redes de la lista aprobada, está disponible sin conexión y cada guía muestra fecha de verificación ≤6 meses al publicar **[PROPUESTA]** | RF-11 | Revisión + prueba sin red |
| AC-3.5 | Se pueden agregar, editar y eliminar contactos; el cuarto se rechaza; los datos se guardan cifrados (0 coincidencias en claro) | RF-13 | e2e + inspección |
| AC-3.6 | El contacto elegido abre WhatsApp o SMS con el mensaje editable; la PWA no hace ninguna solicitud de envío. Probado en 1 Android y 1 iPhone, con acta (incluye el formato del número y de `body=`) | RF-14 | Manual con acta |
| AC-3.7 | Los formatos de denuncia tienen revisión legal firmada por una persona identificada | RF-10 | **Puerta humana (D-18)** |

---

## Fase 4 — Academia, verificadores y backend de Safe Browsing

**Requisitos:** RF-20, 21, 22, 23, 24; RNF-7 (backend), RNF-1 (llave de API).
**Puerta de entrada:** D-12, D-16, D-18; propuestas de D-13 para el puntaje mínimo de RF-21.

**Orden de ejecución**
1. **Secuencial:** `database-engineer` aplica la migración `0001` de PostgreSQL → `backend-developer` implementa `/health`, `/links/check` y `/content/*` → pruebas de contrato contra el OpenAPI.
2. **Paralelo (con 1):** `frontend-developer` construye la Academia (RF-20 a 23) sobre paquetes de contenido, sin backend.
3. **Secuencial:** integración de RF-24 en la interfaz (depende de 1).
4. **Paralelo:** QA, seguridad de la API (límites de tasa, abuso del *proxy*, registros), documentación.

| ID | Criterio | Requisito | Cómo se mide |
|---|---|---|---|
| AC-4.1 | Los 5 temas del PDF (ciberacoso, perfiles falsos, privacidad, evidencias, denuncia) tienen módulo, en español y sin cuenta; cada lección ≤600 palabras **[PROPUESTA]** | RF-20 | Revisión de contenido + prueba sin sesión |
| AC-4.2 | Cada módulo termina en un quiz con puntaje y retroalimentación; el puntaje mínimo sigue D-13 | RF-21 | e2e |
| AC-4.3 | Una lección solo se marca leída si se vieron **todas** sus secciones; el progreso persiste tras recargar | RF-22 | e2e (omitir una sección → no se marca) |
| AC-4.4 | El verificador de perfiles entrega resultado orientativo y **no guarda** datos del perfil (0 coincidencias en el almacenamiento) | RF-23 | Inspección automática |
| AC-4.5 | `/links/check` acepta solo http/https; rechaza otros esquemas con error comprensible; devuelve exactamente 3 estados (sin amenazas conocidas, amenaza detectada, error); el texto "no encontrar amenazas no garantiza seguridad" aparece siempre en el primero | RF-24 | Pruebas de contrato y e2e |
| AC-4.6 | La llave de Google **no aparece** en el *bundle* del cliente ni en el repositorio (búsqueda automática con una llave de prueba) | RF-24, RNF-1 | Escaneo de *build* y del repo |
| AC-4.7 | Si Google falla o agota el tiempo, la respuesta es "error", nunca "sin amenazas" | RF-24 | Prueba con simulador de Google |
| AC-4.8 | Los registros del servidor no contienen la URL verificada ni la IP en claro; el límite de tasa devuelve 429 al superar el umbral de D-12/`links-check.md` | RF-24, RF-19 | Captura de registros en prueba |
| AC-4.9 | Verificación contra URLs de prueba públicas de Google (p. ej. las de pruebas de Safe Browsing) | RF-24 | **[NO VERIFICADO]** hasta ejecutarla con una llave real |
| AC-4.10 | Disponibilidad del backend **≥95 %** *(PDF)* durante el periodo de evaluación (**D-19**), con monitor de disponibilidad; una caída no afecta el Bloque I | RNF-7 | Monitor + prueba de caída |
| AC-4.11 | El aviso de privacidad (RF-19) ya dice que los enlaces se envían a Google **y** pasan por el servidor | RF-19 | Revisión |

---

## Fase 5 — Monedas, tienda de formatos y progreso

**Requisitos:** RF-25, 26, 27; RNF-4. **Puerta de entrada:** D-13 (parámetros).

**Orden:** secuencial. Libro de monedas (RF-25) → tienda (RF-26) → historial y formatos (RF-27). `security-engineer` revisa el libro antes de construir la tienda.

| ID | Criterio | Requisito | Cómo se mide |
|---|---|---|---|
| AC-5.1 | Las monedas solo se acreditan por lectura completa de una lección y por el resultado del quiz; mejor puntaje ≥ más monedas | RF-25, RNF-4 | Prueba de propiedades |
| AC-5.2 | La recompensa completa se da solo la primera vez; las repeticiones dan menos *(PDF)*; el tope diario se respeta con reloj simulado | RNF-4 | Pruebas unitarias |
| AC-5.3 | Cada ingreso y gasto queda en el historial; **saldo = suma del historial** siempre; alterar una entrada se detecta (cadena de hashes) | RNF-4, RF-27 | Prueba de invariantes. Detecta, no impide (**C-07**) |
| AC-5.4 | Con monedas insuficientes no se desbloquea; los formatos gratuitos siguen disponibles; el contenido de un formato adicional es idéntico al gratuito (misma comparación de AC-3.2) | RF-26 | e2e |
| AC-5.5 | No existen mecánicas aleatorias ni se venden monedas | RF-25, RF-26, RNF-3 | Lista de revisión firmada |
| AC-5.6 | Se muestran formatos desbloqueados, saldo e historial, y esos formatos aparecen al generar la denuncia | RF-27 | e2e |

---

## Fase 6 — Cuenta opcional, respaldo y eliminar cuenta

**Requisitos:** RF-29, 30, 31, 32; RNF-5. **Puerta de entrada:** D-14.

**Orden:** secuencial en el servidor (registro/sesión → respaldo → eliminación); la interfaz de cuenta en paralelo cuando existan los endpoints. Revisión de `security-engineer` antes del cierre.

| ID | Criterio | Requisito | Cómo se mide |
|---|---|---|---|
| AC-6.1 | El registro pide solo correo y contraseña; con el backend apagado y sin sesión, todo lo de las Fases 1–3 sigue funcionando | RF-29, RNF-5 | e2e |
| AC-6.2 | No hay contraseñas en claro; el almacenamiento usa el algoritmo de hash decidido en `backend-skeleton.md` | RF-29 | Inspección de la BD de prueba |
| AC-6.3 | Los errores de inicio de sesión son **idénticos** para correo inexistente y contraseña incorrecta; hay límite de intentos | RF-30 | Prueba que compara respuestas |
| AC-6.4 | Con datos sembrados (incidentes, evidencias, contactos), **0 solicitudes** al servidor los contienen y la BD no tiene tablas para ellos | RF-31, RF-08 | Registro de red + revisión del esquema |
| AC-6.5 | El respaldo restaura progreso, monedas y formatos en otro dispositivo; la fusión sigue la política de C-20 | RF-31 | Prueba de dos dispositivos simulados |
| AC-6.6 | Eliminar cuenta exige doble confirmación; después, **0 filas** del usuario en todas las tablas; los datos locales solo se borran si la usuaria lo decide | RF-32 | Consulta SQL de comprobación |
| AC-6.7 | Comunicación solo por HTTPS; el aviso de privacidad incluye los datos de cuenta | RF-30, RF-19 | Revisión |

---

## Fase 7 — Administración, accesibilidad, instalación guiada y pulido

**Requisitos:** RF-33, 34, 35, 37; cierre de RNF-8 y RNF-9. **Puerta de entrada:** D-15.

**Orden:** panel de administración (backend → interfaz) en paralelo con accesibilidad, FAQ e instalación. Cierre secuencial: regresión completa → prueba de usabilidad → documentación final.

| ID | Criterio | Requisito | Cómo se mide |
|---|---|---|---|
| AC-7.1 | Solo administradores autorizados acceden al panel (los demás reciben 403); cada cambio genera registro de auditoría | RF-37 | Pruebas de autorización |
| AC-7.2 | Un cambio en lecciones, preguntas, directorio o formatos se publica y llega al cliente sin cambiar el cliente (mismo esquema, ADR-003) | RF-37 | e2e |
| AC-7.3 | Tamaño de texto (×1, ×1.25, ×1.5 **[PROPUESTA]**) y modo oscuro persisten tras recargar; sin pérdida de contenido al 200 % de zoom | RF-33 | e2e |
| AC-7.4 | 0 infracciones críticas o serias de axe; contrastes según los tokens; revisión manual con lector de pantalla en el flujo de ayuda | RNF-9 | axe-core + acta manual (WCAG 2.2 AA como objetivo, **D-19**) |
| AC-7.5 | El FAQ funciona sin conexión | RF-34 | e2e |
| AC-7.6 | Android: se invita a instalar cuando el navegador lo permite; iPhone: guía paso a paso (Compartir → Agregar a pantalla de inicio); el selector de versión de RF-15 está integrado | RF-35, RF-15 | e2e en Android + acta manual en iPhone |
| AC-7.7 | Matriz de compatibilidad final probada y limitaciones de iPhone documentadas | RNF-8 | Acta + documento |
| AC-7.8 | Al menos **80 %** de las personas de prueba completan el flujo de ayuda sin asistencia *(PDF, "valor propuesto")*; tamaño de muestra ≥10 **[PROPUESTA]** | RNF-9 | Prueba de usabilidad moderada |
| AC-7.9 | Regresión completa de las Fases 1–6 aprobada | Todos | Suite automática + actas |

---

## Fuera de alcance por ahora

- **RF-28** (pago con dinero real) y **RF-38** (estadísticas anónimas). **RNF-2** y **RNF-3** dependen de RF-28 y quedan diferidos con él.
- Si RF-28 volviera: Safe Browsing no es para uso comercial (**C-08**); habría que migrar a Web Risk o revisar el modelo.
- Los esquemas no crean tablas para RF-28 ni RF-38.

## Qué agentes participan en cada fase

| Fase | tech-lead | ui-ux | frontend | backend | database | security | qa | tech-writer |
|---|---|---|---|---|---|---|---|---|
| 1 | ● | ● | ● | — | — | ● | ● | ● |
| 2 | ● | ● | ● | — | ● | ● | ● | ● |
| 3 | ○ | ● | ● | — | — | ● | ● | ● |
| 4 | ○ | ○ | ● | ● | ● | ● | ● | ● |
| 5 | ○ | ○ | ● | ○ | ○ | ● | ● | ○ |
| 6 | ○ | ○ | ● | ● | ● | ● | ● | ● |
| 7 | ● | ● | ● | ● | ○ | ● | ● | ● |

● participa de forma activa · ○ consulta o revisión puntual · — no interviene.
