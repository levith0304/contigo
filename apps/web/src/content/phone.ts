/**
 * Enlaces de llamada (RF-02, decisión 911). La app NUNCA marca sola: `tel:` abre el marcador
 * del sistema con el número listo y la usuaria decide. Solo dígitos (y `+` inicial): sin espacios,
 * guiones ni parámetros que alteren el esquema (SEC-20).
 */

/** Número nacional de emergencias. Constante del sistema: excepción a D-18 (sin etiqueta). */
export const EMERGENCY_NUMBER = '911';

const DIALABLE = /^\+?[0-9]{3,15}$/;

/** `'55 5533 5533'` → `'tel:5555335533'`. Lanza si el número no es marcable. */
export function telHref(phone: string): string {
  const digits = phone.replace(/[\s-]/g, '');
  if (!DIALABLE.test(digits)) throw new Error('Número no marcable');
  return `tel:${digits}`;
}

export const EMERGENCY_HREF = telHref(EMERGENCY_NUMBER);
