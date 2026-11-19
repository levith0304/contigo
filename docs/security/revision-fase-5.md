# Revisión de seguridad: Fase 5 (libro de monedas y tienda)

> **Fecha:** 2026-11-18.
> **Quién la hizo:** el coordinador, sin agentes. No es una auditoría externa. El plan pide revisar el libro antes de construir la tienda: se hizo así.
> **Base:** `threat-model.md`, `indexeddb-schema.md` §3.4, §3.5 y §12, `fase-5-decisiones.md`, C-07.

## Alcance

`core/storage/coin-ledger.ts`, `core/coins/index.ts`, `services/coins.ts`, `features/academy/Coins.tsx`, los cambios en `Academy.tsx` y `Complaint.tsx`, y los formatos de pago (`core/export/complaint.ts`, `blocks.ts`, `pdf-writer.ts`).

## Hallazgos

| # | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S5-1 | Media (aceptada) | La cadena de huellas usa SHA-256 **sin clave secreta** y el código es público. Detecta cambios hechos a mano (un monto, un borrado, un asiento inventado), pero alguien que sepa programar puede **rehacer la cadena entera** con montos falsos. Una clave guardada en el navegador tampoco lo impediría; cifrar con el PIN obligaría a pedirlo para estudiar | **Aceptado (C-07, "detecta, no impide")**: las monedas no valen dinero y solo desbloquean presentaciones del mismo texto. La validación fuerte llega con la cuenta (Fase 6, el servidor revisa cada asiento) |
| S5-2 | Baja (aceptada) | El día de cada asiento sale del reloj del teléfono. Cambiar la fecha del teléfono permite saltarse el **tope diario de repeticiones** | **Aceptado**: solo afecta a los repasos (2 monedas cada uno). En la Fase 6 el servidor usará su propia hora |
| S5-3 | Baja | Con el historial alterado, la app podía mostrar el saldo falso **y dejar gastarlo** | **Corregido en el diseño**: si la cadena no cuadra, la tienda avisa y desactiva el desbloqueo. Prueba e2e que falla si se quita esa comprobación (se verificó) |
| S5-4 | Informativa | Dos pestañas que gastan a la vez podrían dejar saldo negativo o pagar dos veces el mismo formato | **Prevenido**: gasto y desbloqueo en una transacción que comprueba que el libro no cambió; índices únicos de `seq` y `uniq`. Prueba con tres compras simultáneas: una sola se guarda y la cadena sigue válida |
| S5-5 | Informativa | Monedas y día de cada movimiento en claro | **Aceptado por el responsable** (`fase-5-decisiones.md`); lo dice el aviso de privacidad |

## Lo que se revisó y está bien

- **Solo agregar:** el repositorio no expone ninguna forma de cambiar ni borrar asientos (prueba).
- **Reglas en un solo lugar:** montos, tope y precios están en `core/coins` y en el catálogo de formatos; la interfaz no calcula montos.
- **Sin dinero real, sin comprar monedas, sin nada aleatorio (AC-5.5, RNF-3):** no hay ningún flujo de pago ni azar en el código (búsqueda de `Math.random` en las piezas nuevas: solo el `crypto.randomUUID` de los ids).
- **Formatos de pago:** los adornos solo dibujan (rectángulos y líneas de color), nunca texto. El contenido es idéntico en los 6 formatos (prueba unitaria y e2e con PDF real).
- **Los gratuitos siguen gratis:** Formal, Sencillo (letra grande) y Neutro no se registran ni se cobran.
- **Patrones peligrosos:** sin `innerHTML`, `eval` ni red en el código nuevo.
