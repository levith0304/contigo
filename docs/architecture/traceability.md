# Matriz de trazabilidad — Contigo

> Fuente: `docs/requerimientos.md` (38 RF + 9 RNF). Plan de fases: `docs/architecture/plan-por-fases.md`.
> Puntos abiertos: `C-xx` = conflicto/ambigüedad (`docs/architecture/requirements-analysis.md`), `D-xx` = decisión pendiente (mismo documento).
> Estado de esta matriz: **[PROPUESTA]** hasta que la apruebes. Nada está implementado ni verificado.

## Convenciones

- **Responsable** = agente que entrega el requisito. **Apoyo** = agentes que especifican, revisan o aportan.
- Abreviaturas: `TL` tech-lead · `UX` ui-ux-designer · `FE` frontend-developer · `BE` backend-developer · `DB` database-engineer · `QA` qa-engineer · `SEC` security-engineer · `TW` technical-writer.
- **QA participa en todas las fases** (pruebas contra los criterios de aceptación del plan) y **TW** documenta al cierre de cada fase; solo se listan abajo cuando tienen un papel específico en un requisito.
- Cuando el documento original no define quién redacta el **contenido** (guías, lecciones, formatos, directorio), el responsable es humano y está pendiente: **D-18**.
- Los agentes `FE`, `QA` y `TW` no se invocan en la Fase 0 (instrucción tuya); la matriz solo los asigna a fases posteriores.

## Requerimientos funcionales

| ID | Requisito | Nivel | Fase | Responsable | Apoyo | Puntos abiertos |
|---|---|---|---|---|---|---|
| RF-01 | Botón de ayuda "Me están acosando" | Alta | 1 | FE | UX, SEC, QA | C-01, C-05, D-01 |
| RF-02 | Directorio de líneas de ayuda | Alta | 1 | FE | UX, QA | C-22, D-18 |
| RF-03 | Guía "qué hacer ahora" | Alta | 1 | FE | UX | C-23, C-27, D-18 |
| RF-04 | Salida rápida | Media | 1 | FE | UX, SEC | C-06, C-33, D-04 |
| RF-05 | Formulario de registro de incidente | Alta | 2 | FE | UX, DB, SEC | C-27, C-28 |
| RF-06 | Adjuntar evidencias | Alta | 2 | FE | SEC, DB, UX | C-14, D-07 |
| RF-07 | Línea de tiempo del caso | Media | 2 | FE | UX | — |
| RF-08 | Almacenamiento cifrado local | Alta | 2 (núcleo cripto en 1) | FE | SEC (diseño y revisión), DB | C-02, C-15, D-03 |
| RF-09 | Exportar expediente en PDF | Alta | 2 | FE | SEC, UX | C-11, D-10 |
| RF-10 | Generador de denuncia | Alta | 3 | FE | UX, SEC | C-23, C-29, D-11, D-18 |
| RF-11 | Guía de cómo denunciar | Alta | 3 | FE | UX | C-23, C-27, D-18 |
| RF-12 | Formatos de denuncia gratuitos | Alta | 3 | FE | UX | C-30, D-11 |
| RF-13 | Gestión de contactos de confianza | Media | 3 | FE | SEC, DB | C-01, C-12 |
| RF-14 | Aviso con mensaje prediseñado | Media | 3 | FE | UX, SEC | C-04, D-06 |
| RF-15 | Modo discreto | Media | 2 | FE (build) | UX, SEC, TL (ADR-004) | C-03, C-34, D-05 |
| RF-16 | Bloqueo con PIN | Alta | 1 | FE | SEC (diseño KDF), UX | C-01, C-02, C-16, D-01, D-02, D-03 |
| RF-17 | Notificaciones neutras | Media | 2 (**bloqueado por D-08**) | BE + FE | SEC, UX | C-10, D-08 |
| RF-18 | Borrar mis datos | Alta | 2 | FE | SEC, DB, UX | C-13, D-09 |
| RF-19 | Aviso de privacidad | Alta | 2 | FE | UX, TW, SEC | C-08, C-24, D-18 |
| RF-20 | Módulos educativos | Alta | 4 | FE | UX | D-18 |
| RF-21 | Evaluación final por módulo | Media | 4 | FE | UX | C-21, D-13 |
| RF-22 | Progreso de lectura de la Academia | Media | 4 | FE | DB | C-20 |
| RF-23 | Verificador de perfiles sospechosos | Media | 4 | FE | UX | C-23 |
| RF-24 | Verificador de enlaces sospechosos | Alta | 4 | BE | FE, SEC, QA | C-08, D-12 |
| RF-25 | Monedas y reglas de recompensa | Media | 5 | FE | BE, SEC | C-07, C-21, D-13 |
| RF-26 | Tienda de formatos adicionales | Media | 5 | FE | UX | C-25 |
| RF-27 | Formatos desbloqueados e historial | Media | 5 | FE | DB | C-13 |
| RF-28 | Pago con dinero real | Baja | **Fuera de alcance** | — | — | C-26 |
| RF-29 | Registro de cuenta opcional | Media | 6 | BE | FE, SEC, DB | C-17, D-14 |
| RF-30 | Inicio y cierre de sesión | Media | 6 | BE | FE, SEC | C-17, C-21 |
| RF-31 | Respaldo y sincronización de progreso | Media | 6 | BE | FE, DB, SEC | C-07, C-20 |
| RF-32 | Eliminar cuenta y datos del servidor | Media | 6 | BE | FE, DB, SEC | C-13 |
| RF-33 | Ajustes de accesibilidad | Media | 7 (tokens desde 1) | FE | UX | C-31 |
| RF-34 | Ayuda y preguntas frecuentes | Media | 7 | FE | UX, TW | C-32 |
| RF-35 | Instalación guiada | Alta | 7 (**propuesta: versión mínima en 2**) | FE | UX | C-15, C-32 |
| RF-36 | Funcionamiento sin conexión | Media | 1 (se amplía en cada fase) | FE | TL, QA | C-19, D-16 |
| RF-37 | Gestión de contenido | Media | 7 | BE | FE (panel), SEC, UX, DB | C-09, C-18, D-15 |
| RF-38 | Estadísticas anónimas | Baja | **Fuera de alcance** | — | — | C-26 |

## Requerimientos no funcionales

| ID | Requisito | Nivel | Fase | Responsable | Apoyo | Puntos abiertos |
|---|---|---|---|---|---|---|
| RNF-1 | Seguridad de los datos | Alta | 1 (HTTPS, CSP) → 2 (cifrado local) → 4 (llave de API) | SEC | FE, BE | C-24, D-03, D-12 |
| RNF-2 | Privacidad en pagos | Media | **Fuera de alcance** (depende de RF-28) | — | — | C-25, C-26 |
| RNF-3 | Protección de menores en compras | Media | **Fuera de alcance** (depende de RF-28) | — | — | C-25, C-26 |
| RNF-4 | Integridad de las monedas | Media | 5 | BE | FE, SEC, QA | C-07, C-21, D-13 |
| RNF-5 | Autenticación segura y opcional | Media | 6 | SEC | BE | C-17, D-14 |
| RNF-6 | Rapidez de acceso a la ayuda | Alta | 1 (se mide en cada fase) | FE | QA, TL | C-21 |
| RNF-7 | Disponibilidad y uso sin conexión | Alta | 1 (cliente) → 4 (backend ≥95 %) | TL | FE, BE, QA | C-21 |
| RNF-8 | Compatibilidad | Media | 1 (línea base) → 7 (cierre) | QA | FE, TW | C-21, C-32 |
| RNF-9 | Facilidad de uso | Alta | Transversal; validación en 7 | UX | QA | C-21 |

## Control de cobertura

| Fase | Requisitos asignados (RF) | RNF |
|---|---|---|
| 1 | RF-01, 02, 03, 04, 16, 36 | RNF-6, RNF-7 (cliente), RNF-8 (base), RNF-1 (HTTPS/CSP) |
| 2 | RF-05, 06, 07, 08, 09, 15, 17*, 18, 19 | RNF-1 (cifrado) |
| 3 | RF-10, 11, 12, 13, 14 | — |
| 4 | RF-20, 21, 22, 23, 24 | RNF-7 (backend), RNF-1 (llave API) |
| 5 | RF-25, 26, 27 | RNF-4 |
| 6 | RF-29, 30, 31, 32 | RNF-5 |
| 7 | RF-33, 34, 35, 37 | RNF-8 (cierre), RNF-9 (validación) |
| Fuera de alcance | RF-28, RF-38 | RNF-2, RNF-3 |

Total: 6 + 9 + 5 + 5 + 3 + 4 + 4 + 2 = **38 RF** · 9 RNF (RNF-1, 6, 7, 8, 9 se cubren en varias fases; su fase principal es la de la tabla anterior). \* RF-17 bloqueado hasta resolver D-08.

## Supuestos de asignación (no definidos por el documento)

- **RF-34** (preguntas frecuentes) no aparece nombrado en tu plan; lo ubiqué en la Fase 7 ("pulido"). **[SUPOSICIÓN]**
- **RF-17** (notificaciones) cae en la Fase 2 por pertenecer al Bloque V; sus eventos no están definidos. **[PENDIENTE D-08]**
- **RF-15** (modo discreto) cae en la Fase 2 por el Bloque V, pero las decisiones de ADR-004 deben cerrarse antes de la Fase 1 porque el `id` y el `start_url` del manifiesto no deberían cambiar después de que haya instalaciones. **[PROPUESTA]**
- **RF-35**: propongo adelantar una invitación mínima a instalar en la Fase 2, cuando empiezan a guardarse datos (ver C-15). La guía completa queda en la Fase 7. **[PROPUESTA]**
- **RF-33**: los tokens de diseño ya soportan texto escalable y modo oscuro desde la Fase 1; la pantalla de ajustes queda en la Fase 7. **[PROPUESTA]**
