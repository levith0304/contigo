/**
 * Contenido base empaquetado en el build (ADR-003 §1: "línea base incluida en el propio build").
 * Funciona sin conexión desde la primera carga. Mismo esquema que los paquetes firmados futuros
 * (`ContentManifest`, indexeddb-schema.md §9.4); claves opacas (SEC-16).
 *
 * D-18: todo es BORRADOR (`reviewStatus: 'pending'`, `reviewedAt: null`) y ninguna línea tiene
 * fuente ni fecha de verificación. No se inventan. Texto de fase-1-pantallas.md §6.3 y §8.3.
 * El 911 NO está aquí: es una constante del sistema (src/content/emergency.ts).
 */
import type { ContentManifest, Guide } from '../core/storage';
import { ACADEMY_MODULES } from './academy';

const draft = { reviewStatus: 'pending', reviewedAt: null } as const;

const CAPTURES_NOTE = 'Tus capturas se quedan en la galería. Si alguien más revisa tu teléfono, podría verlas.';

/** Pasos de la guía inmediata (`/#/a1`). No aparece en el selector de tipo. */
export const IMMEDIATE_GUIDE_KEY = 'g0';
/** Orientación de "Anotar lo que pasó" (`/#/a5`). Tampoco aparece en el selector. */
export const RECORD_GUIDE_KEY = 'g5';

const guides: Guide[] = [
  {
    key: IMMEDIATE_GUIDE_KEY,
    title: 'Qué hacer ahora',
    description: 'Pasos inmediatos.',
    steps: [
      { verb: 'No respondas.', detail: 'Contestar puede hacer que siga.' },
      { verb: 'No borres nada.', detail: 'Los mensajes te pueden servir después.' },
      { verb: 'Toma capturas de pantalla.', detail: 'Que se vean el mensaje, la fecha y el usuario.' },
    ],
    ...draft,
    position: 0,
  },
  {
    key: 'g1',
    title: 'Mensajes ofensivos',
    description: 'Insultos, burlas o mensajes que te lastiman.',
    intro: 'Lo que estás viviendo importa. No es tu culpa.',
    steps: [
      { verb: 'No respondas.', detail: 'Contestar puede hacer que siga.' },
      { verb: 'No borres nada.', detail: 'Los mensajes te pueden servir después.' },
      { verb: 'Toma capturas de pantalla.', detail: 'Que se vean el mensaje, la fecha y el usuario.' },
      { verb: 'Reporta la cuenta.', detail: 'Hazlo desde la app o red social donde pasó.' },
      { verb: 'Bloquea cuando ya tengas tus capturas.', detail: 'Hazlo si te da tranquilidad.' },
      { verb: 'Cuéntale a alguien de confianza.', detail: 'También puedes llamar a una línea de ayuda.' },
    ],
    note: CAPTURES_NOTE,
    ...draft,
    position: 1,
  },
  {
    key: 'g2',
    title: 'Perfil falso',
    description: 'Alguien se hace pasar por ti.',
    intro: 'Alguien usa tu nombre o tus fotos. Esto se puede reportar.',
    steps: [
      { verb: 'No le escribas a ese perfil.', detail: 'Evita darle más información.' },
      { verb: 'Toma capturas del perfil.', detail: 'Que se vean la foto, el nombre, el usuario y lo que publica.' },
      { verb: 'Guarda el enlace del perfil.', detail: 'Te lo pueden pedir al reportarlo.' },
      { verb: 'Repórtalo en la red social.', detail: 'Busca "reportar" y elige que se hace pasar por ti.' },
      { verb: 'Avisa a tu gente de confianza.', detail: 'Diles que ese perfil no eres tú.' },
      {
        verb: 'Si crees que entraron a tu cuenta, cambia tu contraseña.',
        detail: 'Hazlo desde un teléfono o computadora de confianza.',
      },
    ],
    note: CAPTURES_NOTE,
    ...draft,
    position: 2,
  },
  {
    key: 'g3',
    title: 'Contenido íntimo',
    description: 'Comparten fotos o videos tuyos, o dicen que lo harán.',
    intro: 'No es tu culpa. Nadie tiene derecho a compartir esto sin tu permiso.',
    steps: [
      { verb: 'No pagues ni cedas si te amenazan.', detail: 'Hacerlo no garantiza que se detenga.' },
      { verb: 'No borres los mensajes.', detail: 'Guarda el usuario, los enlaces y las fechas.' },
      { verb: 'No reenvíes las fotos o videos.', detail: 'Guarda el enlace en lugar de copiarlos.' },
      { verb: 'Repórtalo en la plataforma.', detail: 'Busca "reportar" y elige contenido íntimo sin permiso.' },
      { verb: 'Busca apoyo.', detail: 'Habla con alguien de confianza o llama a una línea de ayuda.' },
    ],
    note: 'Si guardas capturas, quedan en la galería. Si alguien más revisa tu teléfono, podría verlas.',
    ...draft,
    position: 3,
  },
  {
    key: 'g4',
    title: 'Amenazas',
    description: 'Te dicen que te van a hacer daño a ti o a alguien más.',
    intro: 'Si crees que te pueden hacer daño ahora, tu seguridad va primero.',
    steps: [
      { verb: 'Si estás en peligro ahora, busca un lugar con más gente.', detail: 'Llama para pedir apoyo.' },
      { verb: 'Avisa a alguien de confianza.', detail: 'Dile dónde estás y qué está pasando.' },
      { verb: 'No respondas ni enfrentes a esa persona.', detail: 'Puede empeorar las cosas.' },
      { verb: 'No borres nada.', detail: 'Toma capturas con la fecha y el usuario.' },
      { verb: 'Anota lo que sabes.', detail: 'Qué dijo, cuándo, y si sabe dónde vives, trabajas o estudias.' },
    ],
    note: CAPTURES_NOTE,
    ...draft,
    position: 4,
  },
  {
    // fase-1-pantallas §7 y decisión del responsable: orientación pura, sin formulario.
    key: RECORD_GUIDE_KEY,
    title: 'Cómo conservar lo que pasó',
    description: 'Qué guardar para después.',
    intro: 'Lo que pasó importa, y guardarlo te puede ayudar más adelante. Ve a tu ritmo.',
    steps: [
      { verb: 'Toma capturas de pantalla.', detail: 'Que se vean el mensaje, la fecha, la hora y el usuario.' },
      { verb: 'Copia los enlaces.', detail: 'La dirección (URL) del perfil o la publicación. Guárdala donde solo tú la veas.' },
      { verb: 'No borres nada.', detail: 'Aunque duela verlo, los mensajes originales pueden servir como prueba.' },
      { verb: 'Anota la fecha y la hora.', detail: 'También la app o red social donde pasó, y lo que recuerdes con tus palabras.' },
      { verb: 'Pide apoyo si lo necesitas.', detail: 'Puedes llamar a una línea de ayuda o hablar con alguien de confianza. No tienes que hacerlo todo hoy.' },
    ],
    note: CAPTURES_NOTE,
    ...draft,
    position: 5,
  },
];

export const BASELINE_CONTENT: ContentManifest = {
  schemaVersion: 1,
  version: 1,
  generatedAt: '2026-11-11T00:00:00.000Z',
  // Fase 4 (RF-20, D-16): la Academia completa va empaquetada.
  modules: [...ACADEMY_MODULES],
  guides,
  helpDirectory: [
    {
      key: 'h1',
      name: 'Consejo Ciudadano',
      phone: '55 5533 5533',
      source: null,
      lastVerifiedAt: null,
      position: 1,
    },
    {
      key: 'h2',
      name: 'Policía Cibernética',
      phone: '088',
      source: null,
      lastVerifiedAt: null,
      position: 2,
    },
  ],
  reportFormats: [],
};

/** Guías del selector de tipo (RF-03), en orden. Excluye la guía inmediata y la de anotar. */
export function typeGuides(content: ContentManifest = BASELINE_CONTENT): Guide[] {
  return content.guides
    .filter((guide) => guide.key !== IMMEDIATE_GUIDE_KEY && guide.key !== RECORD_GUIDE_KEY)
    .sort((a, b) => a.position - b.position);
}

export function findGuide(key: string, content: ContentManifest = BASELINE_CONTENT): Guide | undefined {
  return content.guides.find((guide) => guide.key === key);
}
