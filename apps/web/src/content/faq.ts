/**
 * Preguntas frecuentes (RF-34): lenguaje sencillo, sin tecnicismos. Va dentro de la app, así que
 * funciona sin conexión (RF-36). Si cambia algo de la app, cambia aquí.
 */
export interface FaqItem {
  readonly id: string;
  readonly question: string;
  readonly answer: readonly string[];
}

export const FAQ: readonly FaqItem[] = [
  {
    id: 'cuenta',
    question: '¿Necesito cuenta para usar Contigo?',
    answer: [
      'No. La ayuda, las guías, el directorio, el registro de lo que te pasa y las lecciones funcionan sin cuenta.',
      'Una cuenta es opcional y sirve solo para respaldar tu progreso, tus monedas y tus formatos.',
    ],
  },
  {
    id: 'guardado',
    question: '¿Dónde se guarda lo que escribo?',
    answer: [
      'En tu teléfono. Lo que registras (incidentes, evidencias y contactos) se guarda cifrado con tu PIN.',
      'No se envía a ningún servidor.',
    ],
  },
  {
    id: 'pin',
    question: '¿Qué pasa si olvido mi PIN?',
    answer: [
      'Lo que está guardado no se puede abrir sin el PIN. La opción "Olvidé mi PIN" borra los datos guardados en este teléfono.',
    ],
  },
  {
    id: 'urgencia',
    question: '¿Qué hago si me están acosando ahora mismo?',
    answer: [
      'Toca "Me están acosando" en la pantalla de inicio. Te guiamos paso a paso.',
      'Si estás en peligro, llama al 911.',
    ],
  },
  {
    id: 'sinconexion',
    question: '¿Funciona sin internet?',
    answer: [
      'Sí: las guías, el directorio, los formatos gratuitos y las lecciones funcionan sin conexión.',
      'Revisar un enlace y la cuenta sí necesitan internet.',
    ],
  },
  {
    id: 'instalar',
    question: '¿Cómo instalo la app en mi teléfono?',
    answer: [
      'En Ajustes, en la sección "Instalar la app", encuentras los pasos para Android y para iPhone.',
      'En Android puede aparecer un botón para instalarla de inmediato.',
    ],
  },
  {
    id: 'calculadora',
    question: '¿Por qué se llama "Calculadora"?',
    answer: [
      'Es el modo predeterminado: la app se ve como una calculadora, por si alguien mira tu pantalla.',
      'Puedes cambiarlo en Ajustes, en "Cómo se ve la app". Tus datos son los mismos en los dos modos.',
    ],
  },
  {
    id: 'monedas',
    question: '¿Qué son las monedas?',
    answer: [
      'Las ganas al leer lecciones y al aprobar sus evaluaciones. Sirven para desbloquear formatos de presentación de la denuncia.',
      'No se compran y no se pagan con dinero.',
    ],
  },
  {
    id: 'borrar',
    question: '¿Cómo borro todo?',
    answer: ['En "Mis datos", toca "Borrar mis datos". Te pedimos confirmar dos veces, porque no se puede deshacer.'],
  },
];
