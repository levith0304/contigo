/**
 * Verificador de perfiles sospechosos (RF-23, C-23). Serie guiada de señales con respuesta
 * sí / no / no sé, y un resultado ORIENTATIVO con recomendaciones.
 *
 * Privacidad (AC-4.4): las respuestas viven solo en la memoria de la pantalla. Este módulo no
 * importa nada de almacenamiento, y la prueba e2e revisa que no quede rastro.
 *
 * BORRADOR SIN VERIFICAR (D-18): las señales, sus pesos y los cortes los propuso el coordinador.
 * No es un detector: no sabe nada del perfil real. Necesita la misma revisión que la Academia.
 */

export type Answer = 'yes' | 'no' | 'unknown';

export interface Signal {
  /** Clave opaca. */
  readonly key: string;
  readonly text: string;
  /** 1: leve. 2: moderada. 3: grave (por sí misma sube el resultado a "muchas señales"). */
  readonly weight: 1 | 2 | 3;
  /** Qué hacer si la respuesta es "sí". */
  readonly advice?: string;
}

export const PROFILE_SIGNALS: readonly Signal[] = [
  { key: 'k1', text: 'La cuenta es nueva o tiene muy pocas publicaciones.', weight: 1 },
  {
    key: 'k2',
    text: 'Su foto parece de otra persona, de un catálogo o de alguien famoso.',
    weight: 2,
    advice: 'Busca su foto de perfil con el buscador de imágenes. Si aparece con otro nombre, desconfía.',
  },
  { key: 'k3', text: 'Sigue a muchas cuentas, pero casi nadie comenta lo que publica.', weight: 1 },
  { key: 'k4', text: 'Su nombre de usuario tiene números al azar o imita a alguien que conoces.', weight: 1 },
  {
    key: 'k5',
    text: 'Te escribió sin conocerte y muy pronto te habló con mucho cariño o halagos.',
    weight: 2,
  },
  {
    key: 'k6',
    text: 'Te pide dinero, recargas, regalos o datos de tu banco.',
    weight: 3,
    advice: 'No envíes dinero ni datos bancarios. Si ya lo hiciste, avisa a tu banco.',
  },
  {
    key: 'k7',
    text: 'Te pide fotos íntimas o te presiona para enviarlas.',
    weight: 3,
    advice: 'No envíes fotos íntimas. Si ya las enviaste y te amenaza, no es tu culpa: guarda pruebas y pide ayuda.',
  },
  { key: 'k8', text: 'Quiere pasar la conversación a otra app o a un chat privado muy pronto.', weight: 1 },
  { key: 'k9', text: 'Evita las videollamadas o pone pretextos para no mostrarse.', weight: 2 },
  {
    key: 'k10',
    text: 'Te amenaza, te apura o te pide que guardes el secreto.',
    weight: 3,
    advice: 'Una amenaza es grave. Guarda capturas y considera denunciar. Si estás en peligro, llama al 911.',
  },
  {
    key: 'k11',
    text: 'Dice ser de una empresa, un banco o una autoridad y te pide códigos o contraseñas.',
    weight: 3,
    advice: 'Nunca compartas códigos ni contraseñas. Contacta a la empresa por su número oficial.',
  },
];

export type Level = 'few' | 'some' | 'many';

export interface ProfileResult {
  readonly level: Level;
  readonly title: string;
  readonly summary: string;
  /** Señales respondidas con "sí". */
  readonly yesCount: number;
  readonly recommendations: readonly string[];
}

export const PROFILE_DISCLAIMER =
  'Es una orientación, no una certeza. Una cuenta real puede tener algunas de estas señales y una falsa puede no tener ninguna.';

const GENERAL = {
  few: [
    'Mantente alerta. Si algo cambia, vuelve a revisar.',
    'No compartas datos, fotos ni dinero con alguien que no conoces en persona.',
  ],
  some: [
    'Ve con cuidado. No compartas datos personales, fotos ni dinero.',
    'Guarda capturas del perfil y de la conversación, por si después las necesitas.',
    'Cuéntale a una persona de confianza.',
  ],
  many: [
    'Es muy probable que no sea quien dice ser. No compartas nada más.',
    'Guarda capturas del perfil, su enlace y la conversación antes de bloquear.',
    'Reporta la cuenta en la red social.',
    'Si te amenaza o te pide algo a cambio, puedes denunciar y pedir ayuda.',
  ],
} as const;

/** Resultado. Las preguntas sin responder cuentan como "no sé" (no suman). */
export function evaluateProfile(answers: Readonly<Record<string, Answer>>): ProfileResult {
  const yes = PROFILE_SIGNALS.filter((signal) => answers[signal.key] === 'yes');
  const points = yes.reduce((sum, signal) => sum + signal.weight, 0);
  const severe = yes.some((signal) => signal.weight === 3);
  const level: Level = severe || points >= 6 ? 'many' : points >= 3 ? 'some' : 'few';
  const specific = yes.flatMap((signal) => (signal.advice === undefined ? [] : [signal.advice]));
  const texts = {
    few: { title: 'Pocas señales de alerta', summary: 'Con lo que respondiste, hay pocas señales de una cuenta falsa.' },
    some: { title: 'Algunas señales de alerta', summary: 'Con lo que respondiste, hay algunas señales de una cuenta falsa.' },
    many: { title: 'Muchas señales de alerta', summary: 'Con lo que respondiste, hay señales importantes de una cuenta falsa o de engaño.' },
  }[level];
  return { level, ...texts, yesCount: yes.length, recommendations: [...specific, ...GENERAL[level]] };
}
