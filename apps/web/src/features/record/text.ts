/**
 * Textos del expediente (RF-05 a RF-08). Lenguaje sencillo, sin culpa y sin tecnicismos.
 * Ningún mensaje repite lo que escribió la usuaria, salvo el nombre del archivo que ella eligió.
 */
import { RecordError } from '../../core/records';

const pad = (value: number): string => String(value).padStart(2, '0');

/** `AAAA-MM-DD` en hora local, para `<input type="date">`. */
export const toDateInput = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** `HH:MM` en hora local, para `<input type="time">`. */
export const toTimeInput = (date: Date): string => `${pad(date.getHours())}:${pad(date.getMinutes())}`;

/** Une fecha y hora locales. `null` si falta alguna o no es válida. */
export function fromInputs(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const value = new Date(`${date}T${time}`);
  return Number.isNaN(value.getTime()) ? null : value;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function evidenceCount(count: number): string {
  if (count === 0) return 'Sin evidencias';
  return count === 1 ? '1 evidencia' : `${count} evidencias`;
}

export const MESSAGES = {
  needDate: 'Escribe la fecha y la hora.',
  futureDate: 'Elige una fecha y hora que ya pasaron.',
  needDescription: 'Escribe qué pasó.',
  badLink: 'Escribe el enlace completo. Debe empezar con https:// o http://.',
  tooMany: 'Puedes adjuntar hasta 20 evidencias por registro.',
  locked: 'Se cerró tu sesión para proteger tus datos. Ingresa tu PIN otra vez.',
  storage: 'No pudimos guardar. Puede que el teléfono no tenga espacio. Intenta otra vez.',
  corrupt: 'No pudimos abrir este registro. Puede estar dañado. No lo borramos.',
  newer: 'Este registro es de una versión más nueva de la app. Actualízala para verlo.',
  notFound: 'Este registro ya no existe.',
  contactName: 'Escribe el nombre, de hasta 60 caracteres.',
  contactPhone: 'Escribe un teléfono de 10 dígitos. Si es de otro país, empieza con + y la clave del país.',
  contactsFull: 'Puedes guardar hasta 3 contactos.',
} as const;

/** Rechazo de una imagen al elegirla (AC-2.4). Nombra el archivo para que sepa cuál fue. */
export function imageRejection(error: unknown, fileName: string): string {
  const name = `«${fileName}»`;
  if (error instanceof RecordError) {
    if (error.code === 'unsupported-format' && error.format === 'heic') {
      return `No se puede adjuntar ${name}: es una foto HEIC del iPhone. Solo se aceptan JPG, PNG y WebP. Puedes tomarle una captura de pantalla y adjuntar la captura.`;
    }
    if (error.code === 'unsupported-format') {
      return `No se puede adjuntar ${name}: solo se aceptan imágenes JPG, PNG y WebP. Audio y video no se pueden adjuntar.`;
    }
    if (error.code === 'too-large') {
      return `No se puede adjuntar ${name}: pesa más de 5 MB. Prueba con una captura de pantalla.`;
    }
  }
  return `No pudimos leer ${name}. Prueba con otra imagen.`;
}

/** Error de una operación del expediente. */
export function recordErrorMessage(error: unknown): string {
  if (!(error instanceof RecordError)) return MESSAGES.storage;
  switch (error.code) {
    case 'locked':
      return MESSAGES.locked;
    case 'invalid-input':
      if (error.field === 'occurredAt') return MESSAGES.needDate;
      if (error.field === 'description') return MESSAGES.needDescription;
      if (error.field === 'aggressor.link' || error.field === 'evidence.url') return MESSAGES.badLink;
      if (error.field === 'contact.name') return MESSAGES.contactName;
      if (error.field === 'contact.phone') return MESSAGES.contactPhone;
      return 'Revisa los datos: uno de los campos es demasiado largo o no es válido.';
    case 'too-large':
      if (error.field === 'evidence.count') return MESSAGES.tooMany;
      if (error.field === 'contact.count') return MESSAGES.contactsFull;
      if (error.field === 'incident.size') return 'El texto es demasiado largo. Acórtalo un poco.';
      return 'Una imagen pesa más de 5 MB.';
    case 'unsupported-format':
      return 'Solo se aceptan imágenes JPG, PNG y WebP.';
    case 'corrupt':
    case 'key-unavailable':
      return MESSAGES.corrupt;
    case 'unsupported-version':
      return MESSAGES.newer;
    case 'not-found':
      return MESSAGES.notFound;
    case 'storage':
      return MESSAGES.storage;
  }
}
