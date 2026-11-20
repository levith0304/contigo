/**
 * Aviso de privacidad (RF-19, AC-2.10). Texto como datos: la pantalla lo pinta tal cual y las
 * pruebas lo revisan (temas obligatorios, oraciones cortas y sin la marca, por el modo discreto).
 *
 * Cada afirmación corresponde a lo que el código hace HOY (Fase 2). Si cambia un flujo de datos,
 * este texto cambia en el mismo cambio. Fuentes verificadas el 2026-11-17:
 * - Almacenes: `core/storage/migrations.ts` (IndexedDB) y `appearance/appearance.ts` (localStorage).
 * - Cifrado: `encrypted-record-format.md` §3 a §9; autobloqueo en `core/crypto/credential.ts`.
 * - Red: sin `fetch` en el código de la app; CSP `connect-src 'self'` (`security-headers.ts`).
 * - Borrado: `core/storage/wipe.ts` (D-09, modo A).
 *
 * ESTADO: BORRADOR. Falta la revisión jurídica (C-24) y los datos del responsable. No publicar
 * a usuarias hasta completarlos.
 */

/**
 * Fase 3: contactos (RF-13), datos de la denuncia que no se guardan (C-29) y avisos por mensaje (RF-14).
 * Fase 4, paso 2: avance de Aprender en claro (RF-22) y respuestas del verificador de perfiles sin guardar (RF-23).
 * Fase 5: monedas y formatos desbloqueados en claro, con el día de cada movimiento (`fase-5-decisiones.md`).
 * Fase 4, paso 3 (AC-4.11): el enlace que se revisa pasa por el servidor y llega a Google (RF-24). Fuentes:
 * `services/link-check.ts` (POST al mismo origen, sin cookies) y `apps/api` (sin registrar el enlace ni la IP;
 * límite por huella `HMAC(sal diaria, IP)` solo en memoria, `links-check.md` §7 y §8).
 */
export const PRIVACY_VERSION = '2026-11-18.3';
export const PRIVACY_STATUS: 'draft' | 'reviewed' = 'draft';

export interface PrivacySection {
  readonly id: string;
  readonly title: string;
  readonly paragraphs?: readonly string[];
  readonly items?: readonly string[];
}

export const PRIVACY_SUMMARY: readonly string[] = [
  'Lo que anotas se guarda solo en este teléfono.',
  'Se guarda cifrado y se abre con tu PIN.',
  'No se envía a ningún servidor. No necesitas cuenta.',
  'Las guías y las líneas de ayuda no guardan nada tuyo.',
  'Puedes borrarlo todo cuando quieras.',
];

export const PRIVACY_SECTIONS: readonly PrivacySection[] = [
  {
    id: 'que-se-guarda',
    title: 'Qué se guarda',
    paragraphs: ['Solo se guarda lo que tú decides anotar en tu expediente:'],
    items: [
      'La fecha, la hora y lo que escribes sobre lo que pasó.',
      'Dónde pasó y los datos de quien lo hizo, si los escribes.',
      'Las fotos, capturas y enlaces que adjuntas.',
      'Las fotos se guardan tal como las elegiste, con sus datos internos. Esos datos pueden incluir el lugar donde se tomó la foto.',
      'El nombre y el teléfono de tus contactos de confianza, si los agregas. Se guardan cifrados, igual que tu expediente.',
    ],
  },
  {
    id: 'no-se-guarda',
    title: 'Qué no se guarda',
    items: [
      'Tu nombre, teléfono y correo al preparar una denuncia. Solo se usan para crear el documento y se olvidan.',
      'La hora en que tocas el botón de ayuda, hasta que guardas el registro.',
      'Tus respuestas al revisar un perfil sospechoso. Se olvidan al salir de esa pantalla.',
    ],
  },
  {
    id: 'que-mas',
    title: 'Qué más guarda la app',
    paragraphs: ['Para funcionar, la app guarda en este teléfono algunos datos que no son tu historia:'],
    items: [
      'Una llave cifrada que se abre con tu PIN. Tu PIN no se guarda.',
      'Cuántas veces se escribió mal el PIN, para hacer las pausas.',
      'El modo que elegiste: calculadora o nombre original.',
      'Si el navegador aceptó guardar tus datos de forma permanente.',
      'Qué lecciones de Aprender leíste y tu mejor resultado en cada evaluación. Sin fechas.',
      'Tus monedas, los formatos que desbloqueaste y el día de cada movimiento, sin la hora.',
      'Una copia de la app, las guías y los teléfonos de ayuda, para que funcionen sin internet.',
    ],
  },
  {
    id: 'donde',
    title: 'Dónde se guarda',
    paragraphs: [
      'Todo se guarda dentro del navegador de este teléfono. No se envía a ningún servidor ni a otras personas.',
      'Para abrir la app, el teléfono descarga sus archivos desde internet. Esa descarga no lleva nada de lo que anotas.',
      'La app no usa cookies. No mide lo que haces ni usa servicios de publicidad o estadísticas.',
    ],
  },
  {
    id: 'enlaces',
    title: 'Al revisar un enlace',
    paragraphs: ['Solo se envía algo si tocas Revisar enlace. Necesitas internet.'],
    items: [
      'El enlace pasa por nuestro servidor y se envía a Google Safe Browsing para revisarlo.',
      'Google recibe el enlace, pero no tu dirección de internet: le llega la de nuestro servidor.',
      'Nuestro servidor no guarda el enlace ni lo anota en sus registros.',
      'Para evitar abusos, el servidor cuenta tus revisiones con una huella de tu conexión. Esa huella no se guarda y cambia cada día.',
      'El enlace no se guarda en este teléfono. Se olvida al salir de esa pantalla.',
      'Google tiene sus propias reglas de privacidad.',
    ],
  },
  {
    id: 'como-se-protege',
    title: 'Cómo se protege',
    items: [
      'Lo que anotas se cifra antes de guardarse. Sin tu PIN no se puede leer.',
      'Tras 5 intentos fallidos de PIN, la app hace pausas cada vez más largas.',
      'La app se cierra sola tras 2 minutos sin uso, o 15 segundos en segundo plano.',
      'El botón Salir cierra todo al instante y muestra una pantalla neutra.',
      'Al elegir una foto, la app espera hasta 2 minutos a que vuelvas sin cerrarse.',
    ],
  },
  {
    id: 'limites',
    title: 'Lo que la protección no cubre',
    paragraphs: [
      'Queremos ser claros con lo que no podemos evitar:',
    ],
    items: [
      'Si alguien copia los datos del navegador, podría probar todos los PIN posibles en otra computadora. Una frase de paso larga lo hace mucho más difícil.',
      'Se puede saber cuántos registros hay y su tamaño aproximado, pero no lo que dicen.',
      'Tu avance en Aprender no se cifra. Quien abra los datos del navegador podría ver qué temas leíste.',
      'Tus monedas tampoco se cifran. Quien abra los datos del navegador podría verlas o cambiarlas. La app avisa si el historial fue cambiado.',
      'Si alguien tiene tu teléfono en la mano, puede borrar tus datos desde "Olvidé mi PIN".',
      'Si borras los datos del navegador o desinstalas la app, se borra lo que guardaste.',
    ],
  },
  {
    id: 'fuera',
    title: 'Lo que queda fuera de la app',
    paragraphs: ['La app no puede borrar ni proteger lo que sale de ella:'],
    items: [
      'Los PDF que exportes, también las denuncias. No están cifrados: cualquiera que los abra los puede leer.',
      'Las fotos y capturas que sigan en tu galería.',
      'Las llamadas que hagas desde la app. Quedan en el registro de llamadas.',
      'Los avisos que mandes a tus contactos. Quedan en WhatsApp o en tus mensajes, y en el teléfono de quien los recibe.',
      'Al tocar Abrir WhatsApp, la app de WhatsApp recibe el número y el texto del aviso. No pasan por el navegador.',
      'El historial del navegador y la dirección del sitio.',
    ],
  },
  {
    id: 'borrar',
    title: 'Cómo borrar tus datos',
    items: [
      'Para borrar un registro o una evidencia, ábrelo en Mi expediente.',
      'Para borrar todo, usa "Borrar mis datos". Se pide dos veces que lo confirmes.',
      'Se borran tus registros, tu PIN, tus preferencias, tu avance en Aprender y tus monedas. No se puede deshacer.',
      'Las guías y las líneas de ayuda siguen funcionando, también sin internet.',
    ],
  },
  {
    id: 'futuro',
    title: 'Cuenta opcional',
    paragraphs: [
      'No necesitas cuenta para usar la app. Si la creas, guardamos en el servidor tu correo y tu contraseña, esta última solo de forma irreversible: no se puede leer, nunca está en claro.',
      'Con cuenta, también guardamos tu respaldo: progreso de la Academia, monedas y formatos desbloqueados. No guardamos incidentes, evidencias, expedientes ni contactos: esos quedan solo en tu dispositivo.',
      'Puedes eliminar tu cuenta y sus datos del servidor en cualquier momento. Eliminarla no borra lo que hay en tu dispositivo. Si olvidas la contraseña, no podemos recuperar tu respaldo: no hay correo de recuperación.',
    ],
  },
  {
    id: 'responsable',
    title: 'Responsable y contacto',
    paragraphs: [
      'Pendiente: falta indicar quién es responsable de tus datos y cómo contactarle para ejercer tus derechos.',
    ],
  },
];

/** Todo el texto visible del aviso, en orden. Lo usan las pruebas. */
export function privacyPlainText(): string {
  return [
    ...PRIVACY_SUMMARY,
    ...PRIVACY_SECTIONS.flatMap((section) => [section.title, ...(section.paragraphs ?? []), ...(section.items ?? [])]),
  ].join('\n');
}
