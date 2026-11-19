# ADR-001 — Arquitectura general y stack

- **Estado:** Propuesto (pendiente de tu aprobación, **D-17**)
- **Fecha:** 2026-11-06
- **Autor:** tech-lead (coordinación)
- **Requisitos relacionados:** RF-01, RF-08, RF-24, RF-31, RF-35, RF-36, RF-37, RNF-1, RNF-6, RNF-7, RNF-8

## Contexto

Lo que el documento fija y condiciona la arquitectura:

- Es una **PWA** instalable en Android (Chrome) y iPhone (Safari) (RF-35, RNF-8).
- Pedir ayuda y consultar contenido básico **no depende de internet, del servidor ni de una cuenta** (RF-01, RF-02, RF-36, RNF-5, RNF-7).
- El expediente (incidentes, evidencias, contactos) vive **solo en el dispositivo y cifrado** (RF-08, RF-13, RF-31).
- Hay un **backend** (RF-24 verificador de enlaces con la llave de Google solo en servidor; RF-29–32 cuentas; RF-31 respaldo de progreso; RF-37 administración) y una base **PostgreSQL** (tú lo pediste).
- Las pantallas principales cargan en menos de 3 s con una conexión móvil común (RNF-6; "conexión común" sin definir, **D-19**).
- Contenido en español, con ejemplos mexicanos (RF-20). Uso no comercial (RF-24).

## Decisión (propuesta)

### Principios

1. **La ayuda no tiene dependencias de red.** Todo lo del Bloque I y los formatos gratuitos funciona desde la caché del dispositivo (ADR-003).
2. **Datos del caso solo en el dispositivo.** El servidor nunca recibe incidentes, evidencias, expedientes ni contactos. Debe ser imposible por diseño: el esquema de PostgreSQL no tiene tablas para eso (RF-31).
3. **Dos zonas.** *Zona pública* (ayuda, guías, directorio, salida rápida, privacidad) y *zona protegida* (expediente y contactos, detrás del PIN). La frontera exacta depende de **D-01**.
4. **Contrato primero.** El OpenAPI y los esquemas de IndexedDB/PostgreSQL se cierran antes de implementar.
5. **Sin terceros en tiempo de ejecución.** Sin CDN de fuentes, scripts o analíticas externas: cada recurso externo es una fuga y rompe la caché offline.

### Stack

| Capa | Elección propuesta | Notas |
|---|---|---|
| Cliente | TypeScript + Vite + React, `vite-plugin-pwa` (Workbox) | Presupuesto de peso inicial para la ruta de ayuda: **≤150 KB gzip de JS** **[PROPUESTA]**, medido en la Fase 1 |
| Datos locales | IndexedDB (envoltorio `idb`) | Esquema: `contracts/indexeddb-schema.md` |
| Cifrado | Web Crypto API (AES-256-GCM) y KDF según ADR-002 | Sin implementar cripto propia |
| PDF (RF-09, RF-10) | Generación en el dispositivo; candidata `pdf-lib` | Evaluar peso y manejo de imágenes en la Fase 2 **[NO VERIFICADO]** |
| Backend | Node.js (LTS vigente) + TypeScript + Fastify | Contrato: `contracts/openapi.yaml` |
| Base de datos | PostgreSQL 16 | Esquema: `contracts/postgres-schema.sql` |
| Contratos | OpenAPI 3.1; tipos generados para cliente y servidor | Pruebas de contrato en CI |
| Monorepo | pnpm workspaces: `apps/web`, `apps/api`, `packages/contracts`, `packages/content`, `docs/` | |
| Pruebas | Vitest (unidad), Playwright (e2e y modo sin conexión), Lighthouse (RNF-6) | Pruebas en iPhone real **no automatizables** aquí: manuales |

### Hospedaje (pendiente, D-17)

Criterios fijos: HTTPS obligatorio (RNF-1); la PWA estática debe poder servirse **aunque el API esté caído** (RNF-7). Por eso propongo hospedar por separado la parte estática y el API (**[PROPUESTA]**). La elección de proveedor, región, costo y dominio no está en los documentos y **no la asumí**. El dominio mismo puede delatar la app (relación con RF-15): decisión tuya.

### Estructura lógica del cliente

```
apps/web/src
  core/        crypto · storage (IndexedDB) · lock (PIN) · content (manifiesto) · sw
  shell/       barra global (salida rápida + privacidad), enrutado, tokens de diseño
  features/    help (RF-01..04, 11, 34) · record (RF-05..09) · report (RF-10..12)
               trusted (RF-13..14) · privacy (RF-15..19) · academy (RF-20..24)
               coins (RF-25..27) · account (RF-29..32) · settings (RF-33, 35)
```

`features/help` no importa nada de `account` ni de red. Esta regla se comprueba en CI (**[PROPUESTA]**).

## Alternativas consideradas

| Alternativa | Por qué no |
|---|---|
| App nativa o Flutter | RF-35/RNF-8 piden PWA |
| Renderizado en servidor | Rompe el modo sin conexión (RF-36) |
| BaaS (Firebase, Supabase) | Menos control sobre registros y llaves; RF-24 exige backend propio de todos modos. No se descarta del todo: **D-17** |
| Framework más ligero (Preact, Svelte) | Válido si React no cabe en el presupuesto de RNF-6; se decide con medición en la Fase 1 |

## Consecuencias

- (+) La ayuda funciona sin servidor ni cuenta; el backend se puede construir después (Fase 4 en adelante) sin riesgo para lo esencial.
- (+) Superficie de datos personales en el servidor mínima (correo y progreso).
- (−) El expediente no se puede recuperar ni sincronizar: es consecuencia directa de RF-08/RF-31.
- (−) Soporte de iPhone limitado (sin `beforeinstallprompt`, Web Push solo instalada: firt.dev, **[CONFIRMADO]** fuente secundaria). Documentado en RNF-8.
- (−) El cifrado en el cliente no protege contra un dispositivo comprometido (ver `docs/security/threat-model.md`).

## Riesgos

- Peso del bundle contra RNF-6 en teléfonos modestos. Mitigación: presupuesto medido en la Fase 1.
- Comportamientos de iOS/Safari cambian entre versiones. Mitigación: matriz de pruebas en dispositivos reales (D-19).

## Decisiones pendientes

D-17 (stack y hospedaje), D-19 (valores de RNF-6/7/8/9).
