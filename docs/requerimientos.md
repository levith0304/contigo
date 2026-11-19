# Contigo — Requerimientos (fuente de verdad)

> Transcripción fiel de `Contigo - RF y RNF.pdf` (38 RF + 9 RNF). No se agregó ni se quitó ningún requisito.
> Los comentarios de análisis NO van aquí: están en `docs/architecture/requirements-analysis.md`.
> Nota: "Fase 2" en RF-28 y RF-38 es la fase de **producto** del PDF, no la Fase 2 del plan de desarrollo.

## Requerimientos funcionales

### BLOQUE I: Ayuda inmediata

**RF-01 — Botón de ayuda "Me están acosando"** · Usuarios: Todos · Nivel: Alta · Elaboró: Juan Carlos Juárez Escalona
- Descripción: mostrar en la pantalla principal un botón de ayuda que, con un solo toque, abra una guía de qué hacer y permita iniciar el registro del incidente con fecha y hora.
- Entradas: toque del botón.
- Salidas: guía de acción inmediata; registro de incidente iniciado con fecha y hora.
- Restricciones: disponible sin iniciar sesión; alcanzable en máximo tres toques; siempre gratuito.

**RF-02 — Directorio de líneas de ayuda** · Todos · Alta · Melany Yulitzi Meza Pérez
- Descripción: mostrar el directorio de líneas oficiales (Consejo Ciudadano 55 5533 5533 y Policía Cibernética 088) con opciones para llamar o escribir.
- Entradas: selección de la línea de ayuda.
- Salidas: llamada o mensaje iniciado hacia la línea elegida.
- Restricciones: datos de contacto verificados y actualizables; disponible sin conexión y sin iniciar sesión; siempre gratuito.

**RF-03 — Guía "qué hacer ahora"** · Todos · Alta · David Calleja Durán
- Descripción: pasos breves y claros según el tipo de acoso: mensajes ofensivos, perfil falso, difusión de contenido íntimo o amenazas.
- Entradas: tipo de acoso. Salidas: guía de pasos a seguir.
- Restricciones: lenguaje sencillo; disponible sin conexión.

**RF-04 — Salida rápida** · Todos · Media · Kevin Gael Rojas Aguilar
- Descripción: botón que cambie al instante a una pantalla neutra para proteger a la usuaria si alguien se acerca.
- Entradas: toque del botón de salida rápida. Salidas: redirección a una pantalla neutra.
- Restricciones: debe ejecutarse de inmediato; visible en todas las pantallas.

### BLOQUE II: Registro de incidentes y expediente

**RF-05 — Formulario de registro de incidente** · Todos · Alta · Levithnoe Martínez Díaz
- Descripción: registrar un incidente de acoso con fecha, hora, plataforma, descripción y datos del agresor, como base del expediente.
- Entradas: fecha y hora; plataforma; descripción; datos del agresor (usuario, enlace).
- Salidas: incidente guardado; mensaje de confirmación.
- Restricciones: datos cifrados en el dispositivo; no requiere cuenta; fecha y descripción obligatorias.

**RF-06 — Adjuntar evidencias** · Todos · Alta · Juan Carlos Juárez Escalona
- Descripción: adjuntar capturas y fotos desde la galería o la cámara, y agregar enlaces como evidencia de un incidente.
- Entradas: imágenes; enlaces. Salidas: evidencias asociadas al incidente.
- Restricciones: formatos de imagen permitidos; límite de tamaño por archivo; almacenamiento cifrado local.

**RF-07 — Línea de tiempo del caso** · Todos · Media · Melany Yulitzi Meza Pérez
- Descripción: mostrar de forma cronológica todos los incidentes registrados.
- Entradas: incidentes registrados. Salidas: vista cronológica del caso.
- Restricciones: orden por fecha; solo datos locales.

**RF-08 — Almacenamiento cifrado local** · Sistema · Alta · David Calleja Durán
- Descripción: guardar los datos del registro cifrados en el dispositivo mediante el navegador, sin requerir una cuenta.
- Entradas: datos del incidente; evidencias. Salidas: datos guardados de forma cifrada.
- Restricciones: no enviar estos datos a servidores ni con cuenta; avisar que limpiar los datos del navegador borra el registro.

**RF-09 — Exportar expediente en PDF** · Todos · Alta · Kevin Gael Rojas Aguilar
- Descripción: generar un PDF ordenado con los incidentes y las evidencias seleccionadas, que además sirva como respaldo.
- Entradas: incidentes seleccionados. Salidas: archivo PDF del expediente.
- Restricciones: generación en el dispositivo; incluye fecha de generación.

### BLOQUE III: Denuncia

**RF-10 — Generador de denuncia** · Todos · Alta · Levithnoe Martínez Díaz
- Descripción: convertir el expediente en un documento listo para presentar ante la Policía Cibernética o para solicitar a una plataforma la eliminación de contenido.
- Entradas: expediente; formato elegido; datos de la persona (opcionales). Salidas: documento de denuncia en PDF.
- Restricciones: la estructura y el contenido son iguales en todos los formatos; siempre gratuito con los formatos gratuitos; no requiere cuenta.

**RF-11 — Guía de cómo denunciar** · Todos · Alta · Juan Carlos Juárez Escalona
- Descripción: pasos para denunciar por vía oficial y para reportar y bloquear en cada red social.
- Entradas: tipo de caso o plataforma. Salidas: guía paso a paso.
- Restricciones: información actualizada; disponible sin conexión.

**RF-12 — Formatos de denuncia gratuitos** · Todos · Alta · Melany Yulitzi Meza Pérez
- Descripción: varios formatos de denuncia gratuitos, incluido uno neutro, que la usuaria pueda elegir sin necesidad de usar la Academia.
- Entradas: formato elegido. Salidas: vista previa y documento con el formato elegido.
- Restricciones: siempre gratuitos y sin requisito de completar lecciones; mismo contenido y estructura en todos; el formato neutro no muestra la marca Contigo.

### BLOQUE IV: Contactos de confianza

**RF-13 — Gestión de contactos de confianza** · Todos · Media · David Calleja Durán
- Descripción: agregar, editar y eliminar entre dos y tres personas de confianza elegidas por la usuaria.
- Entradas: nombre; teléfono. Salidas: lista de contactos guardada.
- Restricciones: máximo tres contactos; datos cifrados en el dispositivo.

**RF-14 — Aviso con mensaje prediseñado** · Todos · Media · Kevin Gael Rojas Aguilar
- Descripción: abrir WhatsApp o SMS con un mensaje de ayuda ya escrito para el contacto elegido; la persona confirma el envío.
- Entradas: contacto elegido. Salidas: aplicación de mensajería abierta con el mensaje.
- Restricciones: la PWA no envía mensajes por sí sola; el mensaje puede editarse.

### BLOQUE V: Privacidad y discreción

**RF-15 — Modo discreto** · Todos · Media · Levithnoe Martínez Díaz
- Descripción: varias versiones de instalación con nombre e ícono alternativos (por ejemplo, calculadora o notas).
- Entradas: versión elegida al instalar. Salidas: PWA instalada con nombre e ícono alternativos.
- Restricciones: el nombre y el ícono no deben mencionar acoso; depende de las capacidades del navegador.

**RF-16 — Bloqueo con PIN** · Todos · Alta · Juan Carlos Juárez Escalona
- Descripción: proteger el acceso al expediente y a las funciones de ayuda mediante un PIN.
- Entradas: PIN de 4 a 6 dígitos. Salidas: acceso permitido o rechazado.
- Restricciones: el PIN no se guarda en texto plano; bloqueo temporal tras varios intentos fallidos.

**RF-17 — Notificaciones neutras** · Sistema · Media · Melany Yulitzi Meza Pérez
- Descripción: enviar avisos cuyo texto no mencione acoso ni violencia.
- Entradas: evento que genera el aviso; permiso de notificaciones. Salidas: notificación con texto neutro.
- Restricciones: requiere el permiso de notificaciones; en iPhone solo funciona con la PWA instalada.

**RF-18 — Borrar mis datos** · Todos · Alta · David Calleja Durán
- Descripción: eliminar todos los registros guardados en el dispositivo.
- Entradas: confirmación de la usuaria. Salidas: datos eliminados; mensaje de confirmación.
- Restricciones: requiere doble confirmación; la acción es irreversible.

**RF-19 — Aviso de privacidad** · Todos · Alta · Kevin Gael Rojas Aguilar
- Descripción: explicar qué datos se guardan, dónde se guardan y cómo se protegen.
- Entradas: solicitud de consulta. Salidas: aviso de privacidad.
- Restricciones: lenguaje sencillo; debe indicar que los enlaces verificados se envían a Google y qué datos se guardan si se crea una cuenta; accesible desde cualquier pantalla.

### BLOQUE VI: Academia

**RF-20 — Módulos educativos** · Todos · Alta · Levithnoe Martínez Díaz
- Descripción: lecciones cortas sobre qué es el ciberacoso, perfiles falsos, privacidad, evidencias y denuncia.
- Entradas: módulo elegido. Salidas: lección mostrada.
- Restricciones: lecciones cortas; contenido en español con ejemplos mexicanos; gratuitas; no requieren cuenta.

**RF-21 — Evaluación final por módulo** · Todos · Media · Juan Carlos Juárez Escalona
- Descripción: quiz de evaluación al final de cada módulo y mostrar el resultado con retroalimentación.
- Entradas: respuestas de la usuaria. Salidas: puntaje; retroalimentación.
- Restricciones: el puntaje determina las monedas ganadas; puntaje mínimo para aprobar.

**RF-22 — Progreso de lectura de la Academia** · Sistema · Media · Melany Yulitzi Meza Pérez
- Descripción: registrar si la usuaria leyó toda la información de una lección y su avance por módulo.
- Entradas: secciones leídas; evaluaciones realizadas. Salidas: progreso actualizado; lección marcada como leída.
- Restricciones: una lección cuenta como leída solo si se vieron todas sus secciones; progreso guardado en el dispositivo.

**RF-23 — Verificador de perfiles sospechosos** · Todos · Media · David Calleja Durán
- Descripción: lista guiada de señales para detectar cuentas falsas.
- Entradas: señales observadas (respuestas sí/no). Salidas: resultado orientativo con recomendaciones.
- Restricciones: el resultado es solo orientativo; no almacena datos del perfil.

**RF-24 — Verificador de enlaces sospechosos** · Todos · Alta · Kevin Gael Rojas Aguilar
- Descripción: pegar un enlace y verificarlo con la API de Google Safe Browsing mediante un backend.
- Entradas: enlace. Salidas: resultado: sin amenazas conocidas, amenaza detectada o error.
- Restricciones: solo enlaces http o https; la llave de la API solo existe en el backend; debe aclarar que no encontrar amenazas no garantiza seguridad; uso no comercial.

### BLOQUE VII: Monedas y formatos adicionales

**RF-25 — Monedas y reglas de recompensa** · Sistema · Media · Levithnoe Martínez Díaz
- Descripción: otorgar monedas por leer toda la información de una lección y según el desempeño en la evaluación final del quiz, con reglas para evitar abusos.
- Entradas: lección leída completa; puntaje de la evaluación final. Salidas: monedas acreditadas; saldo actualizado.
- Restricciones: más monedas con mejor puntaje; recompensa completa solo la primera vez; tope diario; no se venden paquetes de monedas.

**RF-26 — Tienda de formatos de denuncia adicionales** · Todos · Media · Juan Carlos Juárez Escalona
- Descripción: formatos de denuncia adicionales que se desbloquean con las monedas ganadas en la Academia.
- Entradas: formato elegido; monedas de la usuaria. Salidas: formato desbloqueado.
- Restricciones: solo cambia la presentación, no el contenido; los formatos gratuitos siempre siguen disponibles; sin cajas sorpresa.

**RF-27 — Formatos desbloqueados e historial de monedas** · Todos · Media · Melany Yulitzi Meza Pérez
- Descripción: mostrar los formatos desbloqueados, el saldo de monedas y el historial de movimientos.
- Entradas: consulta. Salidas: formatos desbloqueados; saldo y movimientos.
- Restricciones: datos guardados en el dispositivo (y respaldables con cuenta); los formatos desbloqueados quedan disponibles al generar la denuncia.

**RF-28 — Pago con dinero real** · Todos · Baja · David Calleja Durán · **FUERA DE ALCANCE por ahora**
- Descripción: desbloquear formatos de denuncia con dinero real mediante una pasarela de pago externa.
- Entradas: formato elegido; datos de pago (capturados por la pasarela). Salidas: confirmación de compra; formato desbloqueado.
- Restricciones: no se guardan datos de tarjeta; aviso y autorización para menores de edad; precios claros en pesos; planeado para Fase 2 (de producto).

### BLOQUE VIII: Cuenta de usuario (opcional)

**RF-29 — Registro de cuenta opcional** · Todos · Media · Kevin Gael Rojas Aguilar
- Descripción: crear una cuenta de forma opcional para respaldar el progreso, las monedas y los formatos desbloqueados.
- Entradas: correo electrónico; contraseña. Salidas: cuenta creada; mensaje de confirmación.
- Restricciones: ninguna función de ayuda ni el registro de incidentes requiere cuenta; solo se piden los datos mínimos; contraseña protegida con hash.

**RF-30 — Inicio y cierre de sesión** · Todos · Media · Levithnoe Martínez Díaz
- Descripción: iniciar y cerrar sesión con la cuenta creada.
- Entradas: correo; contraseña. Salidas: sesión iniciada o cerrada; mensaje de error si los datos son incorrectos.
- Restricciones: comunicación por HTTPS; mensajes de error que no revelen si el correo existe; límite de intentos fallidos.

**RF-31 — Respaldo y sincronización de progreso** · Todos con cuenta · Media · Juan Carlos Juárez Escalona
- Descripción: guardar en la cuenta el progreso de la Academia, las monedas y los formatos desbloqueados, y recuperarlos al iniciar sesión en otro dispositivo.
- Entradas: progreso; monedas; formatos desbloqueados. Salidas: datos respaldados; datos restaurados al iniciar sesión.
- Restricciones: no incluye incidentes, evidencias ni expedientes, que permanecen solo en el dispositivo; requiere conexión.

**RF-32 — Eliminar cuenta y datos del servidor** · Todos con cuenta · Media · Melany Yulitzi Meza Pérez
- Descripción: eliminar la cuenta y todos los datos guardados en el servidor.
- Entradas: confirmación de la usuaria. Salidas: cuenta y datos del servidor eliminados; mensaje de confirmación.
- Restricciones: requiere doble confirmación; acción irreversible; los datos locales del dispositivo solo se borran si la usuaria lo decide.

### BLOQUE IX: Configuración y funcionamiento de la PWA

**RF-33 — Ajustes de accesibilidad** · Todos · Media · David Calleja Durán
- Descripción: cambiar el tamaño del texto y activar el modo oscuro.
- Entradas: preferencias de la usuaria. Salidas: interfaz adaptada.
- Restricciones: preferencias guardadas en el dispositivo.

**RF-34 — Ayuda y preguntas frecuentes** · Todos · Media · Kevin Gael Rojas Aguilar
- Descripción: explicar cómo funciona Contigo mediante preguntas frecuentes.
- Entradas: consulta. Salidas: respuestas.
- Restricciones: lenguaje sencillo; disponible sin conexión.

**RF-35 — Instalación guiada** · Todos · Alta · Levithnoe Martínez Díaz
- Descripción: invitar a instalar la PWA en Android y mostrar una guía paso a paso para iPhone.
- Entradas: aceptación de la instalación. Salidas: PWA instalada.
- Restricciones: en iPhone la instalación es manual (Compartir y luego Agregar a pantalla de inicio).

**RF-36 — Funcionamiento sin conexión** · Sistema · Media · Juan Carlos Juárez Escalona
- Descripción: mantener disponibles sin internet las guías, el directorio de ayuda, los formatos gratuitos y las lecciones básicas.
- Entradas: solicitud de contenido sin conexión. Salidas: contenido disponible desde el dispositivo.
- Restricciones: contenido en caché mediante service worker; el verificador de enlaces, la cuenta y los pagos requieren conexión.

### BLOQUE X: Administración

**RF-37 — Gestión de contenido** · Administrador · Media · Melany Yulitzi Meza Pérez
- Descripción: permitir al equipo actualizar las lecciones, las preguntas de las evaluaciones, el directorio de ayuda y los formatos de denuncia desde un panel web.
- Entradas: lecciones; preguntas de evaluación; directorio de ayuda; formatos de denuncia. Salidas: contenido actualizado.
- Restricciones: acceso restringido al equipo autorizado.

**RF-38 — Estadísticas anónimas** · Administrador · Baja · David Calleja Durán · **FUERA DE ALCANCE por ahora**
- Descripción: reportes generales de uso sin datos personales ni de incidentes.
- Entradas: eventos de uso agregados. Salidas: reportes generales.
- Restricciones: sin datos personales ni de incidentes; planeado para Fase 2 (de producto).

## Requerimientos no funcionales

### BLOQUE I: Seguridad y privacidad

**RNF-1 — Seguridad de los datos** · Seguridad · Alta · Juan Carlos Juárez Escalona
- Descripción: proteger la información de la usuaria cifrándola en el dispositivo y cifrando las comunicaciones.
- Criterios de aceptación: datos del registro cifrados en el dispositivo; toda la comunicación usa HTTPS; las llaves de API solo existen en el backend, nunca en el código del cliente; se cumple la Ley Federal de Protección de Datos Personales en Posesión de los Particulares.

**RNF-2 — Privacidad en pagos** · Seguridad · Media · Melany Yulitzi Meza Pérez · *depende de RF-28 (fuera de alcance)*
- Descripción: proteger los datos de pago de las usuarias.
- Criterios: Contigo no guarda datos de tarjeta; el pago lo procesa una pasarela externa; las compras no se relacionan con los incidentes de la usuaria.

**RNF-3 — Protección de menores en compras** · Cumplimiento · Media · David Calleja Durán · *depende de RF-28 (fuera de alcance)*
- Descripción: cuidar que las compras con dinero real sean claras y seguras para personas menores de edad.
- Criterios: aviso claro antes de cada compra con dinero real; autorización de madre, padre o tutor cuando corresponda; sin cajas sorpresa ni objetos aleatorios.

**RNF-4 — Integridad de las monedas** · Integridad de datos · Media · Kevin Gael Rojas Aguilar
- Descripción: garantizar que las monedas se otorguen y gasten únicamente según las reglas definidas.
- Criterios: monedas solo se acreditan por leer una lección completa y por el resultado de la evaluación final; existe un tope diario y una recompensa menor al repetir; cada ingreso y gasto queda en el historial.

**RNF-5 — Autenticación segura y opcional** · Seguridad · Media · Levithnoe Martínez Díaz
- Descripción: permitir el uso con cuenta de forma opcional y proteger las credenciales de las usuarias.
- Criterios: ninguna función de ayuda ni el registro de incidentes requiere iniciar sesión; contraseñas con hash, nunca en texto plano; solo se piden los datos mínimos (correo y contraseña); se puede eliminar la cuenta y sus datos del servidor.

### BLOQUE II: Rendimiento, disponibilidad y compatibilidad

**RNF-6 — Rapidez de acceso a la ayuda** · Rendimiento · Alta · Juan Carlos Juárez Escalona
- Descripción: llegar a la ayuda de forma rápida y responder con fluidez.
- Criterios: botón de ayuda alcanzable en máximo tres toques; pantallas principales cargan en menos de 3 segundos con una conexión móvil común; el guardado de datos no presenta retrasos perceptibles.

**RNF-7 — Disponibilidad y uso sin conexión** · Disponibilidad · Alta · Melany Yulitzi Meza Pérez
- Descripción: pedir ayuda y consultar contenido básico aun con fallas de red o del servidor.
- Criterios: guías, directorio de ayuda, formatos gratuitos y lecciones básicas funcionan sin internet; backend disponible al menos el 95 % del tiempo durante el periodo de evaluación; una falla del backend o de la cuenta no impide pedir ayuda.

**RNF-8 — Compatibilidad** · Compatibilidad · Media · David Calleja Durán
- Descripción: funcionar en los dispositivos y navegadores más usados.
- Criterios: funciona en Android (Chrome) y en iPhone (Safari); se puede instalar como PWA; el diseño se adapta a distintos tamaños de pantalla; las limitaciones en iPhone están documentadas.

### BLOQUE III: Usabilidad

**RNF-9 — Facilidad de uso** · Usabilidad · Alta · Kevin Gael Rojas Aguilar
- Descripción: fácil de entender para personas con distintos niveles de experiencia tecnológica, incluso en una situación de estrés.
- Criterios: lenguaje sencillo, sin tecnicismos; navegación clara y consistente; al menos 80 % de las personas de prueba completa el flujo de ayuda sin asistencia (valor propuesto); mensajes de error comprensibles.
