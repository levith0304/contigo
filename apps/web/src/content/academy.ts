/**
 * Academia (RF-20, RF-21; `fase-4-decisiones.md`). Contenido empaquetado: toda la Academia funciona
 * sin conexión (D-16). Mismo esquema `ContentModule` del manifiesto (`indexeddb-schema.md` §3.6).
 *
 * BORRADOR SIN VERIFICAR (D-18): lo redactó el coordinador. La persona que lo revise está por
 * asignar y esa revisión BLOQUEA LA PUBLICACIÓN. Mientras tanto la interfaz lo dice en cada pantalla.
 * - Lecciones de ≤600 palabras (AC-4.1; lo comprueba `academy.test.ts`).
 * - Sin nombres exactos de botones de cada red ni procedimientos oficiales: cambian seguido.
 * - Las menciones legales son generales y no son asesoría.
 *
 * Formato de `bodyMd`: párrafos separados por una línea en blanco; una línea que empieza con
 * "- " es un punto de lista. Nada más (se pinta como texto, nunca como HTML).
 * Claves opacas (`m1`, `m1-l2`): lo que se guarda del progreso no revela el tema (§3, riesgo 1).
 */
import type { ContentModule } from '../core/storage';

/** D-13: 70 % para aprobar; reintentos ilimitados. */
export const PASS_THRESHOLD_PCT = 70;

export const ACADEMY_REVIEW = { status: 'pending', reviewedAt: null } as const;

type Option = [text: string, isCorrect?: true];

function question(key: string, position: number, prompt: string, options: Option[], explanation: string) {
  return {
    key,
    position,
    prompt,
    explanation,
    options: options.map(([text, isCorrect], index) => ({
      key: String.fromCharCode(97 + index),
      text,
      isCorrect: isCorrect === true,
      position: index + 1,
    })),
  };
}

function sections(...bodies: Array<[title: string, bodyMd: string]>) {
  return bodies.map(([title, bodyMd], index) => ({ key: `s${index + 1}`, title, bodyMd, position: index + 1 }));
}

export const ACADEMY_MODULES: readonly ContentModule[] = [
  {
    key: 'm1',
    title: 'Qué es el ciberacoso',
    summary: 'Cómo reconocerlo y por qué no es tu culpa.',
    position: 1,
    passThresholdPct: PASS_THRESHOLD_PCT,
    lessons: [
      {
        key: 'm1-l1',
        title: 'Reconocer el ciberacoso',
        position: 1,
        isBasic: true,
        sections: sections(
          [
            'Qué es',
            'El ciberacoso es cuando una persona o un grupo usa internet o el teléfono para molestar, humillar, amenazar o controlar a alguien, una y otra vez.\n\nPuede pasar en WhatsApp, Instagram, TikTok, Facebook, en un videojuego o por mensajes de texto. Puede venir de alguien que conoces, como una expareja o un compañero de la escuela, o de una cuenta que no sabes de quién es.\n\nNo tiene que haber golpes para que sea violencia. Lo que pasa en internet también lastima.',
          ],
          [
            'Formas comunes',
            'Algunas formas en que se presenta:\n\n- Mensajes ofensivos, burlas o insultos, en privado o en público.\n- Publicar fotos, videos o datos tuyos sin tu permiso.\n- Crear un perfil falso con tu nombre o tus fotos.\n- Amenazarte con hacerte daño o con publicar algo tuyo.\n- Vigilarte: revisar con quién hablas, pedirte tus contraseñas o tu ubicación.\n- Excluirte a propósito de grupos y conversaciones.\n\nPor ejemplo: en el grupo del salón alguien sube un meme con tu foto para burlarse, y otros lo reenvían. Eso es ciberacoso.',
          ],
          [
            'Señales en ti',
            'A veces lo notas primero en cómo te sientes: miedo al ver una notificación, ganas de no ir a la escuela o al trabajo, problemas para dormir o sentir que no puedes contarlo.\n\nSi te pasa, no estás exagerando. Lo que sientes es una reacción normal ante algo que no está bien.',
          ],
        ),
      },
      {
        key: 'm1-l2',
        title: 'No es tu culpa',
        position: 2,
        isBasic: true,
        sections: sections(
          [
            'La responsabilidad es de quien acosa',
            'Nada de lo que hiciste, publicaste o enviaste justifica que alguien te acose. Ni tu ropa, ni tus fotos, ni haber confiado en alguien.\n\nSi compartiste una foto íntima con una pareja y luego la difundió, quien cometió la falta es quien la difundió. En México, difundir contenido íntimo sin permiso puede ser un delito.',
          ],
          [
            'Qué puedes hacer hoy',
            'No tienes que resolverlo todo de una vez. Algunos primeros pasos:\n\n- Guarda pruebas: capturas con fecha y el enlace del perfil o la publicación.\n- No respondas a las provocaciones. Contestar suele empeorar las cosas.\n- Cuéntale a alguien de confianza.\n- Si sientes que estás en peligro, llama al 911.\n\nEn esta app puedes anotar lo que pasó y guardarlo cifrado en tu teléfono.',
          ],
        ),
      },
    ],
    questions: [
      question('q1', 1, '¿Cuál de estas situaciones es ciberacoso?', [
        ['Un amigo no contesta tu mensaje en todo el día.'],
        ['Alguien sube a un grupo una foto tuya para burlarse y otros la reenvían.', true],
        ['Una tienda te manda una promoción por correo.'],
      ], 'Burlarse de alguien en público, una y otra vez, usando internet, es ciberacoso. Que alguien tarde en contestar no lo es.'),
      question('q2', 2, 'Si compartiste una foto íntima con tu pareja y después la difundió, ¿de quién es la culpa?', [
        ['Tuya, por haberla enviado.'],
        ['De quien la difundió sin tu permiso.', true],
        ['De las dos personas por igual.'],
      ], 'La responsabilidad es de quien la difundió. Confiar en alguien no es una falta.'),
      question('q3', 3, '¿Qué conviene hacer antes de bloquear a quien te acosa?', [
        ['Borrar la conversación para no verla.'],
        ['Contestarle para que se detenga.'],
        ['Guardar capturas con la fecha y el enlace del perfil.', true],
      ], 'Al bloquear, a veces ya no puedes ver los mensajes. Guarda pruebas primero.'),
      question('q4', 4, '¿El ciberacoso solo cuenta si viene de una persona desconocida?', [
        ['Sí, si la conoces no es acoso.'],
        ['No. También puede venir de una expareja, un compañero o un familiar.', true],
      ], 'Muchas veces viene de alguien cercano. Eso no lo hace menos grave.'),
      question('q5', 5, 'Si sientes que estás en peligro inmediato, ¿qué haces?', [
        ['Llamar al 911.', true],
        ['Esperar a ver si se calma.'],
        ['Publicarlo en redes para que todos sepan.'],
      ], 'Ante un peligro inmediato, llama al 911. Después puedes buscar apoyo y denunciar.'),
    ],
  },
  {
    key: 'm2',
    title: 'Perfiles falsos',
    summary: 'Señales para detectar cuentas falsas y cómo actuar.',
    position: 2,
    passThresholdPct: PASS_THRESHOLD_PCT,
    lessons: [
      {
        key: 'm2-l1',
        title: 'Señales de una cuenta falsa',
        position: 1,
        isBasic: true,
        sections: sections(
          [
            'Para qué se usan',
            'Un perfil falso es una cuenta que finge ser otra persona. Se usa para engañar, pedir dinero, conseguir fotos íntimas, espiar o acosar sin dar la cara.\n\nTambién pueden usar tu nombre y tus fotos para hacerse pasar por ti.',
          ],
          [
            'Señales del perfil',
            'Revisa el perfil con calma:\n\n- La cuenta es nueva o tiene muy pocas publicaciones.\n- Las fotos parecen de modelo, de catálogo o de otra persona.\n- Sigue a muchas cuentas, pero casi nadie comenta lo que publica.\n- El nombre de usuario tiene números al azar o imita a alguien que conoces.\n\nNinguna señal por sí misma lo confirma. Fíjate si se juntan varias.',
          ],
          [
            'Señales en la conversación',
            'Muchas veces la señal más clara es cómo te habla:\n\n- Te escribe sin conocerte y muy pronto te habla con mucho cariño o te halaga mucho.\n- Te pide dinero, recargas, regalos o datos de tu banco.\n- Te pide fotos íntimas o te presiona para mandarlas.\n- Pone pretextos para no hacer videollamada.\n- Te pide que no le cuentes a nadie.\n\nEjemplo: alguien con fotos de modelo te escribe por Instagram, en una semana dice que te ama y luego te pide una recarga "urgente". Son varias señales juntas.',
          ],
        ),
      },
      {
        key: 'm2-l2',
        title: 'Qué hacer ante un perfil falso',
        position: 2,
        isBasic: true,
        sections: sections(
          [
            'Antes de responder',
            'No envíes dinero, fotos, códigos ni contraseñas a una cuenta de la que dudas.\n\nPuedes buscar su foto de perfil con el buscador de imágenes de tu navegador. Si aparece con otro nombre, es muy probable que sea falsa.\n\nEn esta app puedes usar "Revisar un perfil sospechoso" para repasar las señales.',
          ],
          [
            'Si se hacen pasar por ti',
            '- Guarda capturas del perfil falso y copia su enlace.\n- Pide a personas de confianza que también lo reporten.\n- Reporta el perfil en la red social. Casi todas tienen una opción para reportar suplantación.\n- Avisa a tus contactos que esa cuenta no eres tú.\n\nSi el perfil se usa para amenazarte, extorsionarte o difundir contenido íntimo, puedes denunciar ante la Policía Cibernética o la Fiscalía de tu estado.',
          ],
        ),
      },
    ],
    questions: [
      question('q1', 1, '¿Cuál es una señal fuerte de que una cuenta puede ser falsa?', [
        ['Publica fotos de su comida.'],
        ['Te pide dinero o una recarga poco después de conocerte.', true],
        ['Tiene muchos amigos que comentan sus fotos.'],
      ], 'Pedir dinero, recargas o regalos al poco tiempo es una de las señales más comunes de engaño.'),
      question('q2', 2, 'Una única señal, como una cuenta nueva, ¿confirma que el perfil es falso?', [
        ['Sí, siempre.'],
        ['No. Hay que ver si se juntan varias señales.', true],
      ], 'Una cuenta nueva puede ser real. Lo que preocupa es que se junten varias señales.'),
      question('q3', 3, '¿Cómo puedes revisar si la foto de perfil es de otra persona?', [
        ['Buscando la imagen en el buscador de imágenes.', true],
        ['Preguntándole directamente si es su foto.'],
        ['No hay forma de saberlo.'],
      ], 'El buscador de imágenes puede mostrar si esa foto aparece en otros sitios con otro nombre.'),
      question('q4', 4, 'Alguien creó un perfil con tus fotos y tu nombre. ¿Qué haces primero?', [
        ['Escribirle para insultarlo.'],
        ['Guardar capturas y el enlace del perfil, y luego reportarlo.', true],
        ['Borrar todas tus redes sociales.'],
      ], 'Primero guarda pruebas. Después repórtalo y avisa a tus contactos.'),
      question('q5', 5, 'Una cuenta dice ser de tu banco y te pide el código que te llegó por SMS. ¿Qué haces?', [
        ['Se lo das para no perder tu cuenta.'],
        ['No lo compartes. Los bancos no piden códigos por mensaje.', true],
      ], 'Nunca compartas códigos ni contraseñas. Si dudas, llama al número oficial de tu banco.'),
    ],
  },
  {
    key: 'm3',
    title: 'Privacidad',
    summary: 'Cuida tus cuentas, tu ubicación y lo que compartes.',
    position: 3,
    passThresholdPct: PASS_THRESHOLD_PCT,
    lessons: [
      {
        key: 'm3-l1',
        title: 'Protege tus cuentas',
        position: 1,
        isBasic: true,
        sections: sections(
          [
            'Contraseñas',
            'Una contraseña fuerte es larga y difícil de adivinar. Una frase de varias palabras funciona bien, por ejemplo "mango azul baila en la lluvia".\n\n- No uses tu fecha de nacimiento ni el nombre de tu mascota.\n- Usa una contraseña distinta en cada cuenta.\n- No la compartas, tampoco con tu pareja. Compartirla no es prueba de amor.',
          ],
          [
            'Verificación en dos pasos',
            'Actívala en tus redes y en tu correo. Así, aunque alguien sepa tu contraseña, necesitará también un código que llega a tu teléfono.\n\nNunca compartas ese código. Nadie de una red social o de un banco te lo va a pedir.',
          ],
          [
            'Revisa quién entró',
            'Muchas apps muestran en su configuración las sesiones abiertas o los dispositivos conectados. Si ves uno que no reconoces, ciérralo y cambia tu contraseña.\n\nEn WhatsApp revisa "Dispositivos vinculados": alguien podría leer tus chats desde una computadora.',
          ],
        ),
      },
      {
        key: 'm3-l2',
        title: 'Lo que compartes',
        position: 2,
        isBasic: false,
        sections: sections(
          [
            'Ubicación',
            'Compartir tu ubicación en tiempo real le dice a otros dónde estás. Revisa en tu teléfono qué apps y qué personas la pueden ver, y quítala a quien no la necesite.\n\nEvita publicar fotos que muestren tu casa, tu escuela o el uniforme mientras estás ahí. Mejor publícalas después.',
          ],
          [
            'Quién ve tus publicaciones',
            '- Pon tus cuentas en privado si no necesitas que sean públicas.\n- Revisa quién te sigue y quita a quien no conoces.\n- Piensa antes de publicar: lo que subes puede guardarse y reenviarse aunque lo borres.\n\nNo es tu culpa si alguien usa mal lo que compartes. Estos pasos solo te dan más control.',
          ],
        ),
      },
    ],
    questions: [
      question('q1', 1, '¿Cuál es la contraseña más difícil de adivinar?', [
        ['tu fecha de nacimiento'],
        ['123456'],
        ['Una frase larga de varias palabras que no tenga que ver contigo.', true],
      ], 'Las frases largas son fáciles de recordar y difíciles de adivinar.'),
      question('q2', 2, '¿Para qué sirve la verificación en dos pasos?', [
        ['Para que la app cargue más rápido.'],
        ['Para que, aunque alguien sepa tu contraseña, no pueda entrar sin un código.', true],
        ['Para recuperar mensajes borrados.'],
      ], 'Agrega un segundo candado: un código que solo llega a tu teléfono.'),
      question('q3', 3, 'Tu pareja te pide tu contraseña "para demostrar confianza". ¿Qué es cierto?', [
        ['Compartirla es prueba de amor.'],
        ['Puedes decir que no. Tu contraseña es solo tuya.', true],
      ], 'Pedir contraseñas para vigilar es una forma de control. Tienes derecho a tu privacidad.'),
      question('q4', 4, 'En WhatsApp ves un dispositivo vinculado que no reconoces. ¿Qué haces?', [
        ['Lo cierras y revisas tu seguridad.', true],
        ['Lo dejas, seguro es normal.'],
      ], 'Un dispositivo desconocido puede estar leyendo tus chats. Ciérralo.'),
      question('q5', 5, '¿Cuándo es mejor publicar una foto del lugar donde estás?', [
        ['En ese mismo momento, con la ubicación activada.'],
        ['Después de irte del lugar.', true],
      ], 'Publicar después evita que alguien sepa dónde estás en ese momento.'),
    ],
  },
  {
    key: 'm4',
    title: 'Evidencias',
    summary: 'Cómo guardar pruebas que sirvan después.',
    position: 4,
    passThresholdPct: PASS_THRESHOLD_PCT,
    lessons: [
      {
        key: 'm4-l1',
        title: 'Qué guardar',
        position: 1,
        isBasic: true,
        sections: sections(
          [
            'Por qué importa',
            'Las pruebas ayudan a explicar lo que pasó cuando reportas una cuenta o presentas una denuncia. También te ayudan a ti a recordar fechas y detalles.\n\nNo necesitas tener todas las pruebas para pedir ayuda o denunciar.',
          ],
          [
            'Qué capturar',
            '- Capturas de pantalla donde se vean el mensaje, la fecha, la hora y el nombre de usuario.\n- El enlace (URL) del perfil o de la publicación. El nombre que se muestra puede cambiar; el enlace casi nunca.\n- Si es una conversación larga, varias capturas seguidas, sin saltarte partes.\n- Notas tuyas: qué pasó, cuándo, en qué app y quién estaba.',
          ],
          [
            'Lo que no conviene hacer',
            '- No borres los mensajes originales, aunque duela verlos.\n- No edites ni recortes las capturas: guárdalas completas.\n- No reenvíes contenido íntimo para "probar" algo. Guárdalo y menciónalo al denunciar.',
          ],
        ),
      },
      {
        key: 'm4-l2',
        title: 'Guardar con cuidado',
        position: 2,
        isBasic: false,
        sections: sections(
          [
            'Dónde guardarlas',
            'Si alguien revisa tu teléfono, tus pruebas también corren riesgo. En esta app puedes guardar tus registros y capturas cifrados con tu PIN.\n\nRecuerda que las capturas también se quedan en tu galería. Si nadie más debe verlas, considera borrarlas de ahí después de guardarlas en la app.',
          ],
          [
            'Respaldo',
            'Si borras los datos del navegador o cambias de teléfono, lo guardado en la app se pierde. Puedes exportar tu expediente en PDF y guardarlo en un lugar seguro.\n\nEl PDF no está cifrado: quien lo abra lo puede leer. Cuida dónde lo dejas.',
          ],
        ),
      },
    ],
    questions: [
      question('q1', 1, '¿Qué debe verse en una buena captura de pantalla?', [
        ['Solo el mensaje.'],
        ['El mensaje, la fecha, la hora y el nombre de usuario.', true],
        ['Tu foto de perfil.'],
      ], 'Fecha, hora y usuario ayudan a ubicar el mensaje en el tiempo y a quién lo envió.'),
      question('q2', 2, '¿Por qué conviene guardar el enlace (URL) del perfil?', [
        ['Porque el nombre que se muestra puede cambiar, pero el enlace casi nunca.', true],
        ['Porque así el perfil se borra solo.'],
      ], 'El enlace identifica la cuenta aunque cambie su nombre o su foto.'),
      question('q3', 3, '¿Conviene recortar o editar las capturas?', [
        ['Sí, para que se vean mejor.'],
        ['No. Es mejor guardarlas completas.', true],
      ], 'Una captura completa y sin cambios es más útil como prueba.'),
      question('q4', 4, '¿Necesitas tener todas las pruebas para denunciar?', [
        ['Sí, sin pruebas no te atienden.'],
        ['No. Puedes denunciar con lo que tengas.', true],
      ], 'Puedes pedir ayuda y denunciar aunque no tengas todo. Las autoridades también investigan.'),
      question('q5', 5, 'Exportaste tu expediente en PDF. ¿Qué es cierto?', [
        ['El PDF está cifrado con tu PIN.'],
        ['El PDF no está cifrado: cuida dónde lo guardas.', true],
      ], 'Solo lo que está dentro de la app está cifrado. El PDF lo puede leer quien lo abra.'),
    ],
  },
  {
    key: 'm5',
    title: 'Denuncia',
    summary: 'Dónde reportar y qué esperar.',
    position: 5,
    passThresholdPct: PASS_THRESHOLD_PCT,
    lessons: [
      {
        key: 'm5-l1',
        title: 'Reportar en la plataforma',
        position: 1,
        isBasic: true,
        sections: sections(
          [
            'Reportar y bloquear',
            'Casi todas las redes sociales permiten reportar un perfil, una publicación o un mensaje. El reporte suele ser anónimo: la otra persona no sabe quién lo hizo.\n\nPrimero guarda tus pruebas. Después reporta y, si quieres, bloquea. Al bloquear, a veces ya no puedes ver los mensajes.',
          ],
          [
            'Contenido íntimo',
            'Si publicaron fotos o videos íntimos tuyos sin permiso, repórtalo como contenido íntimo no consentido. Las plataformas suelen dar prioridad a estos reportes.\n\nEn la sección "Cómo denunciar" de esta app hay pasos generales para cada red social.',
          ],
        ),
      },
      {
        key: 'm5-l2',
        title: 'Denunciar ante una autoridad',
        position: 2,
        isBasic: false,
        sections: sections(
          [
            'A dónde acudir',
            '- La Policía Cibernética te orienta. Puedes llamar al 088.\n- La denuncia formal se presenta ante el Ministerio Público, en la Fiscalía de tu estado.\n- Pide una copia de tu denuncia o el número de tu caso.\n\nLos nombres de las oficinas y los trámites cambian según el estado.',
          ],
          [
            'Qué llevar',
            'Lleva tus pruebas: capturas, enlaces y tus notas con fechas. En esta app puedes preparar un documento de denuncia con lo que guardaste.\n\nTambién puedes llevar una identificación oficial si la tienes.',
          ],
          [
            'Tus derechos',
            'Tienes derecho a que te atiendan con respeto y sin culparte. Puedes ir con una persona de confianza.\n\nEn México, difundir contenido íntimo sin permiso puede ser un delito; esto se conoce como Ley Olimpia.\n\nEsto es información general, no asesoría legal. Una línea de ayuda te puede orientar sobre tu caso.',
          ],
        ),
      },
    ],
    questions: [
      question('q1', 1, 'Antes de reportar y bloquear una cuenta, ¿qué conviene hacer?', [
        ['Guardar capturas y enlaces.', true],
        ['Avisarle a la persona que la vas a reportar.'],
      ], 'Al bloquear podrías perder acceso a los mensajes. Guarda pruebas primero.'),
      question('q2', 2, '¿Ante quién se presenta una denuncia formal?', [
        ['Ante el Ministerio Público, en la Fiscalía de tu estado.', true],
        ['Ante la red social.'],
        ['Ante tus contactos.'],
      ], 'La red social puede quitar contenido, pero la denuncia formal se presenta ante el Ministerio Público.'),
      question('q3', 3, '¿A qué número puedes llamar para que la Policía Cibernética te oriente?', [
        ['088', true],
        ['066'],
        ['040'],
      ], 'El 088 es el número de orientación de la Guardia Nacional y la Policía Cibernética.'),
      question('q4', 4, 'Al reportar un perfil en una red social, ¿la otra persona sabe quién la reportó?', [
        ['Sí, siempre le avisan.'],
        ['Por lo general no: el reporte suele ser anónimo.', true],
      ], 'Los reportes en las plataformas suelen ser anónimos.'),
      question('q5', 5, '¿Qué es cierto sobre tus derechos al denunciar?', [
        ['Te pueden culpar por lo que pasó.'],
        ['Tienes derecho a un trato respetuoso y puedes ir con alguien de confianza.', true],
      ], 'Nadie debe culparte. Puedes ir con una persona de confianza.'),
    ],
  },
];

export function moduleAt(position: number): ContentModule | undefined {
  return ACADEMY_MODULES.find((module) => module.position === position);
}

/** Palabras de una lección (títulos de sección incluidos). AC-4.1: ≤600. */
export function lessonWordCount(lesson: ContentModule['lessons'][number]): number {
  const text = [lesson.title, ...lesson.sections.flatMap((section) => [section.title ?? '', section.bodyMd])].join(' ');
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}
