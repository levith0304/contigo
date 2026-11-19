# Fase 5: decisiones cerradas

> **Fuente:** aprobación del responsable del proyecto, 2026-11-18 ("Sí, apruebo" a la propuesta D-13).
> **Prioridad:** si un ADR o contrato en estado "Propuesto" contradice este documento, **prevalece este documento**.

## Cierre de la Fase 4

- El responsable pidió avanzar ("avancemos", 2026-11-18). Los 4 pasos están hechos y AC-4.9 está cumplido.
- **Bloquean la publicación, no el desarrollo:** revisión del contenido de Aprender y del verificador de perfiles (D-18), hospedaje definitivo con monitor (AC-4.10, D-17) y el tope diario en Google Cloud (S4-7). Siguen los bloqueos anteriores (AC-2.10, AC-3.4, AC-3.7).

## D-13: monedas

| Acción | Primera vez | Repetición |
|---|---|---|
| Leer completa una lección | **10** (`earn_lesson_first`) | **2** (`earn_lesson_repeat`), si se vuelven a ver todas sus partes en una misma visita |
| Aprobar la evaluación de un tema (≥ 70 %) | **4 por acierto** (`earn_quiz_first`): 16 con 4/5, 20 con 5/5 | **2** (`earn_quiz_repeat`) por volver a aprobar |
| Reprobar | 0 | 0 |

- Total posible la primera vez: **200** (10 lecciones × 10 + 5 temas × 20).
- La recompensa completa se paga **una sola vez**. Mejorar después de 4/5 a 5/5 no paga la diferencia.
- **Tope diario: 10 monedas por repeticiones.** Las de primera vez no tienen tope. Día en hora de `America/Mexico_City`.

## D-13: tienda (RF-26)

- **3 formatos adicionales, 50 monedas cada uno:** "Con franja de color", "Con marco" y "Compacto". Solo cambian la presentación, nunca el contenido (AC-5.4).
- Formal, Sencillo y Neutro siguen **siempre gratis**. La letra grande (accesibilidad) y el formato neutro nunca son de pago.
- Sin dinero real, sin compra de monedas y sin nada aleatorio (AC-5.5, RNF-3).

## Historial e integridad (RF-27, RNF-4, AC-5.3)

- Libro de **solo agregar**; saldo = suma del historial.
- **Cadena de hashes:** cada movimiento lleva la huella del anterior. Alterar el historial se **detecta**, no se impide (C-07). Con el historial alterado, la tienda no permite gastar y lo avisa.
- **Fecha:** solo el **día** (sin hora), en claro. Excepción aprobada a la regla de "sin fechas" de la Fase 4: el tope diario y el historial la necesitan. El aviso de privacidad lo dice.

## Pantallas

- "Mis monedas": saldo, historial y tienda, **sin PIN**.
- "Preparar denuncia" (con PIN) muestra los formatos desbloqueados junto a los gratuitos.

## Queda para la Fase 6

- Dos teléfonos sin conexión que cobran la misma "primera vez": el segundo cobro se convierte en repetición al sincronizar.

## Forma de trabajo

- Sin agentes. Con Git local desde el 2026-11-18 (commits solo con aprobación del responsable).
- Orden: libro de monedas → revisión de seguridad del libro → tienda y formatos → historial, denuncia, pruebas y documentación.
