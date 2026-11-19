# Fase 4: decisiones cerradas

> **Fuente:** aprobación del responsable del proyecto, 2026-11-17.
> **Prioridad:** si un ADR o contrato en estado "Propuesto" contradice este documento, **prevalece este documento**.

## Cierre de la Fase 3

- **Cerrada** por el responsable.
- **Pruebas en teléfonos:** el responsable informó que fueron **positivas**.
- **Acta de AC-3.6 pendiente de recibir:** modelos, sistemas, SMS en iPhone, chat de WhatsApp e historial del navegador. Mientras no llegue, AC-3.6 se registra como **aprobado por el responsable, sin acta**.
- **Bloquean la publicación, no el desarrollo:**
  - AC-3.7: revisión legal firmada de los formatos de denuncia.
  - AC-3.4: verificación de las guías de cómo denunciar.
  - Los bloqueos anteriores: AC-2.10 y D-18.

## Decisiones de entrada

| ID | Decisión | Efecto en la Fase 4 |
|---|---|---|
| **D-17** | **Por ahora, servidor y base de datos locales** (en la computadora de desarrollo). Hospedaje y **dominio neutro** se eligen **antes de publicar** | Nada se publica en esta fase sin aprobación. El dominio actual de pruebas, con "contigo" en el nombre, delata la app (riesgo aceptado solo para pruebas) |
| **D-12** | **Google Safe Browsing v4**, uso **no comercial** | Encaja mientras RF-28 (pagos) siga fuera de alcance. Si algún día hay ingresos, hay que migrar a Web Risk (C-08) |
| **Llave de Google** | **La crea el responsable** en Google Cloud. Solo va en el servidor, como variable de entorno | Se desarrolla con un **simulador de Google**. AC-4.9 (prueba con la llave real) queda **pendiente** hasta tenerla. La llave nunca está en el código, en el repositorio ni en el bundle del cliente (AC-4.6) |
| **D-16** | **Toda la Academia funciona sin conexión** | Se empaqueta con la app, igual que las guías. Hay que comprobar el presupuesto de caché |
| **D-13** (solo el puntaje) | **70 %** para aprobar un módulo; **reintentos ilimitados** | Las monedas (RF-25) siguen en la Fase 5 |
| **D-18** (Academia) | El coordinador redacta **borradores "sin verificar"** de los 5 temas, con lecciones de **≤600 palabras** | La persona que revise el contenido está **por asignar**, y eso bloquea la publicación |

## Forma de trabajo

- Sin agentes ni Git, por instrucción del responsable.
- No se instala software del sistema (por ejemplo, PostgreSQL) sin preguntar antes.
