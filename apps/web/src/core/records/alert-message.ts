/**
 * Aviso a un contacto de confianza (RF-14, D-06, C-04). Funciones puras, sin DOM ni red.
 *
 * La app NO envía mensajes (C-04): solo arma enlaces que abren WhatsApp o la app de mensajes con el
 * texto escrito. La persona lo revisa, lo edita y decide si lo envía.
 *
 * - WhatsApp: `whatsapp://send?phone=<dígitos con clave de país>&text=<texto>` (sin "+").
 *   Decisión del responsable (revisión de seguridad de la Fase 3, hallazgo 1, opción B): abre la
 *   app directamente, sin pasar por el navegador ni por la web de WhatsApp. Así el número y el
 *   texto no quedan en el historial del navegador. Si WhatsApp no está instalado, no se abre nada:
 *   queda el botón de SMS.
 * - SMS: `sms:<+número>?body=<texto>` (RFC 5724).
 * [NO VERIFICADO, AC-3.6] Cómo lo interpreta cada sistema: algunos iPhone usaban `&body=`. Se prueba
 * en 1 Android y 1 iPhone con acta antes de publicar.
 */

/** D-06: neutro. No menciona el acoso porque queda en el historial de la app de mensajería. */
export const DEFAULT_ALERT_MESSAGE = 'Hola, ¿me puedes llamar cuando puedas? Es importante.';

export const MAX_ALERT_CHARS = 1000;

export interface AlertLinks {
  readonly whatsapp: string;
  readonly sms: string;
}

/** `phone` en E.164 (`+525512345678`), como lo guarda `contacts.ts`. */
export function alertLinks(phone: string, message: string): AlertLinks {
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('teléfono no válido');
  const text = message.slice(0, MAX_ALERT_CHARS);
  const encoded = encodeURIComponent(text);
  return {
    whatsapp: `whatsapp://send?phone=${phone.slice(1)}&text=${encoded}`,
    sms: `sms:${phone}?body=${encoded}`,
  };
}
