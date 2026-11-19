# Contigo: estado de la Fase 5

**Corte:** 2026-11-18.

**Qué registra:** solo pruebas **realmente ejecutadas**. Decisiones: [architecture/fase-5-decisiones.md](architecture/fase-5-decisiones.md). Seguridad: [security/revision-fase-5.md](security/revision-fase-5.md).

**Forma de trabajo:** sin agentes; Git local (commits con aprobación del responsable).

## 1. Qué se implementó

| Pieza | Requisitos | Dónde |
|---|---|---|
| Reglas D-13: lección 10 / repaso 2; evaluación 4 por acierto / repaso 2; reprobar 0; tope diario de 10 en repasos (día de Ciudad de México); gasto que nunca deja saldo negativo | RF-25, RNF-4 | `apps/web/src/core/coins/index.ts` |
| Libro de solo agregar con cadena de huellas, escritura segura entre pestañas, gasto + desbloqueo en una transacción | RNF-4, RF-27, AC-5.3 | `core/storage/coin-ledger.ts`, IndexedDB versión 4 |
| Monedas al leer lecciones y aprobar evaluaciones, con aviso "Ganaste N monedas" | RF-25 | `features/academy/Academy.tsx`, `services/coins.ts` |
| "Mis monedas" (`/#/e2`): saldo, cómo se gana, tienda con confirmación, historial; aviso y bloqueo si el historial fue alterado | RF-26, RF-27 | `features/academy/Coins.tsx` |
| 3 formatos de pago (50 cada uno): Con franja de color, Con marco, Compacto. Solo adornos y espacios | RF-26, AC-5.4 | `content/formats.ts`, `core/export/complaint.ts`, `blocks.ts`, `pdf-writer.ts` |
| "Preparar denuncia" muestra los gratuitos y los desbloqueados | RF-27, AC-5.6 | `features/record/Complaint.tsx` |
| Aviso de privacidad y "Borrar mis datos" mencionan las monedas | RF-19, RF-18 | `privacy-text.ts`, `WipeData.tsx` |

## 2. Criterios de aceptación

| Criterio | Estado | Evidencia |
|---|---|---|
| AC-5.1: solo se gana por lección completa y por aprobar; mejor puntaje, más monedas | ✅ | Unitarias (4/5 = 16, 5/5 = 20, reprobar = 0) y e2e |
| AC-5.2: primera vez completa, repetición menor, tope diario con reloj simulado | ✅ | Unitarias: repaso 2, sin repaso sin primera vez, tope de 10 con días simulados, el día de Ciudad de México. e2e: 10 y luego 2 al repasar; 16 y luego 2 al volver a aprobar |
| AC-5.3: saldo = suma del historial; alterar se detecta | ✅ (detecta, no impide: S5-1) | Unitarias: 7 tipos de alteración detectados. e2e: un monto cambiado a mano muestra el aviso y desactiva la tienda; **verificado que la prueba falla** si se quita la detección |
| AC-5.4: sin saldo no se desbloquea; gratuitos siempre; contenido idéntico | ✅ | e2e: con 40 el botón está desactivado ("Te faltan 10"); con 50 se desbloquea; PDF Formal y "Con franja de color" con el mismo texto. Unitarias: los 6 formatos con el mismo texto |
| AC-5.5: sin azar ni venta de monedas | ✅ (falta firma) | Revisión de código (S5); la "lista de revisión firmada" del plan queda para el responsable |
| AC-5.6: saldo, historial y formatos visibles; aparecen al preparar la denuncia | ✅ | e2e: historial y saldo tras recargar; en "Preparar denuncia" aparece solo el formato desbloqueado |

## 3. Pruebas ejecutadas (2026-11-18)

| Prueba | Resultado |
|---|---|
| Tipos (app y API) | Sin errores |
| Unitarias de la app | 656 de 656, en 42 archivos (19 del libro y las reglas, 3 de formatos, migración 3 → 4) |
| API | 98 de 98 |
| Navegador (Edge, claro y oscuro) | 94 de 94, con 8 nuevas de la Fase 5 y regresión de las Fases 1 a 4 |
| Build | JS inicial 125,1 KB comprimido (límite 150); precaché 519,7 KiB |

**Fallo encontrado por las pruebas y corregido:** solo de la prueba (ir a la misma dirección con `#` no recarga la lección; ahora entra desde el tema).

## 4. Riesgos y pendientes

- **S5-1 y S5-2:** el libro en el teléfono se puede falsificar con conocimientos técnicos y el tope diario depende del reloj del teléfono. Aceptado; la validación fuerte llega con la cuenta (Fase 6).
- **AC-5.5:** firma de la lista de revisión por el responsable.
- **Publicado en el sitio de pruebas** (2026-11-18, despliegue `74774eee`, a pedido del responsable): escaneo de llaves limpio antes de subir; el sitio sirve la versión con "Mis monedas" (comprobado en el navegador) y el verificador de enlaces sigue respondiendo con Google real. **No probado en teléfonos reales.**
- **Siguen los bloqueos de publicación** de fases anteriores (D-18, AC-2.10, AC-3.4, AC-3.7, AC-4.10).
