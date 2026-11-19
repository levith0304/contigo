/**
 * Guía de cómo denunciar (RF-11, C-27; `fase-3-decisiones.md`). Contenido empaquetado: funciona sin
 * conexión (RNF-7). Mismo esquema `Guide` que las guías de RF-03.
 *
 * BORRADOR SIN VERIFICAR (D-18):
 * - Los menús de cada red cambian con frecuencia: los pasos son generales a propósito y cada guía
 *   lo dice. No se inventan nombres exactos de botones ni procedimientos oficiales.
 * - La vía oficial y la mención de la Ley Olimpia necesitan revisión legal antes de publicar.
 * - `reviewStatus: 'pending'` y `reviewedAt: null` hasta la revisión humana (AC-3.4).
 * Claves opacas (`r1`…): la ruta no revela el tema (SEC-16).
 */
import type { Guide } from '../core/storage';

const PROTECT_FIRST = {
  verb: 'Guarda pruebas antes de reportar o bloquear.',
  detail: 'Toma capturas con la fecha visible y copia los enlaces. Al bloquear, a veces ya no puedes ver los mensajes o el perfil.',
};

export const REPORT_GUIDES: readonly Guide[] = [
  {
    key: 'r1',
    title: 'Ante una autoridad',
    description: 'Policía Cibernética, Fiscalía o Ministerio Público.',
    intro: 'Puedes denunciar aunque no tengas todas las pruebas. Llevar tu expediente ayuda a explicar lo que pasó.',
    steps: [
      {
        verb: 'Prepara tu expediente.',
        detail: 'Exporta el PDF de tu expediente o prepara la denuncia en la app. Llévalo impreso o en tu teléfono.',
      },
      {
        verb: 'Reporta a la Policía Cibernética.',
        detail: 'Puedes llamar al 088 o buscar la Policía Cibernética de tu estado. Te orientan sobre qué hacer y a dónde ir.',
      },
      {
        verb: 'Presenta una denuncia ante el Ministerio Público.',
        detail: 'Acude a la Fiscalía de tu estado. Ahí se abre una investigación. Pide una copia de tu denuncia.',
      },
      {
        verb: 'Si difundieron contenido íntimo sin tu permiso, es un delito.',
        detail: 'En México se conoce como Ley Olimpia. Puedes denunciarlo y pedir que se retire el contenido.',
      },
      {
        verb: 'No vayas sin apoyo si no quieres.',
        detail: 'Puedes ir con una persona de confianza o llamar antes a una línea de ayuda.',
      },
    ],
    note: 'Información general, no es asesoría legal. Los nombres de las oficinas y los trámites cambian según el estado.',
    reviewStatus: 'pending',
    reviewedAt: null,
    position: 1,
  },
  {
    key: 'r2',
    title: 'WhatsApp',
    description: 'Reportar y bloquear un chat.',
    steps: [
      PROTECT_FIRST,
      {
        verb: 'Reporta el chat.',
        detail: 'Abre el chat, toca el nombre de la persona y busca la opción para reportar. WhatsApp recibe los últimos mensajes de ese chat.',
      },
      { verb: 'Bloquea a la persona.', detail: 'En la misma pantalla está la opción para bloquear.' },
      {
        verb: 'Revisa quién puede agregarte a grupos.',
        detail: 'En los ajustes de privacidad puedes elegir quién te agrega a grupos.',
      },
    ],
    note: 'Los menús cambian con las actualizaciones. Si no encuentras una opción, busca en la ayuda de WhatsApp.',
    reviewStatus: 'pending',
    reviewedAt: null,
    position: 2,
  },
  {
    key: 'r3',
    title: 'Facebook',
    description: 'Reportar un perfil, una publicación o un mensaje.',
    steps: [
      PROTECT_FIRST,
      {
        verb: 'Reporta el perfil.',
        detail: 'En el perfil, toca el botón de más opciones (los tres puntos) y busca la opción para reportar.',
      },
      {
        verb: 'Reporta publicaciones o mensajes.',
        detail: 'En cada publicación o mensaje también hay un menú de tres puntos con la opción para reportar.',
      },
      { verb: 'Bloquea a la persona.', detail: 'En el mismo menú del perfil está la opción para bloquear.' },
    ],
    note: 'Los menús cambian con las actualizaciones. Si no encuentras una opción, busca en el servicio de ayuda de Facebook.',
    reviewStatus: 'pending',
    reviewedAt: null,
    position: 3,
  },
  {
    key: 'r4',
    title: 'Instagram',
    description: 'Reportar una cuenta, un mensaje o un comentario.',
    steps: [
      PROTECT_FIRST,
      {
        verb: 'Reporta la cuenta.',
        detail: 'En el perfil, toca el menú de tres puntos y busca la opción para reportar.',
      },
      {
        verb: 'Reporta mensajes y comentarios.',
        detail: 'Mantén presionado el mensaje o el comentario y busca la opción para reportar.',
      },
      {
        verb: 'Bloquea o restringe.',
        detail: 'Desde el mismo menú puedes bloquear la cuenta. Restringir oculta sus comentarios sin avisarle.',
      },
    ],
    note: 'Los menús cambian con las actualizaciones. Si no encuentras una opción, busca en el servicio de ayuda de Instagram.',
    reviewStatus: 'pending',
    reviewedAt: null,
    position: 4,
  },
  {
    key: 'r5',
    title: 'TikTok',
    description: 'Reportar una cuenta, un video o un comentario.',
    steps: [
      PROTECT_FIRST,
      {
        verb: 'Reporta la cuenta.',
        detail: 'En el perfil, toca el menú de opciones o el botón de compartir y busca la opción para reportar.',
      },
      {
        verb: 'Reporta videos y comentarios.',
        detail: 'Mantén presionado el video o el comentario y busca la opción para reportar.',
      },
      { verb: 'Bloquea la cuenta.', detail: 'En el mismo menú del perfil está la opción para bloquear.' },
    ],
    note: 'Los menús cambian con las actualizaciones. Si no encuentras una opción, busca en el centro de ayuda de TikTok.',
    reviewStatus: 'pending',
    reviewedAt: null,
    position: 5,
  },
  {
    key: 'r6',
    title: 'X',
    description: 'Reportar una cuenta o una publicación.',
    steps: [
      PROTECT_FIRST,
      {
        verb: 'Reporta la cuenta o la publicación.',
        detail: 'En el perfil o en la publicación, toca el menú de tres puntos y busca la opción para reportar.',
      },
      { verb: 'Bloquea o silencia.', detail: 'En el mismo menú puedes bloquear la cuenta o silenciarla.' },
    ],
    note: 'Los menús cambian con las actualizaciones. Si no encuentras una opción, busca en el centro de ayuda de X.',
    reviewStatus: 'pending',
    reviewedAt: null,
    position: 6,
  },
];

/** Ruta de cada guía por posición: `/#/a6/N`. */
export function reportGuideAt(position: number): Guide | undefined {
  return REPORT_GUIDES.find((guide) => guide.position === position);
}
