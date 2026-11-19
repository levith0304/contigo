/**
 * Formatos de denuncia (RF-12, RF-26; `fase-5-decisiones.md`).
 * - Gratis siempre: Formal, Sencillo y Neutro (no se registran ni se compran).
 * - De pago con monedas (D-13): 3 formatos de 50 monedas. Solo cambian la presentación; el texto es
 *   idéntico al de los gratuitos (AC-5.4). La letra grande (accesibilidad) y el neutro nunca son de pago.
 * Claves opacas (`f1`…): lo guardado en el libro no describe el formato.
 * Sin dinero real, sin compra de monedas, sin nada aleatorio (AC-5.5).
 */
import type { ComplaintFormat } from '../core/export';

export interface FormatOption {
  readonly style: ComplaintFormat;
  readonly label: string;
  readonly detail: string;
}

export interface PaidFormat extends FormatOption {
  readonly key: string;
  readonly price: number;
}

export const FREE_FORMAT_OPTIONS: readonly FormatOption[] = [
  { style: 'formal', label: 'Formal', detail: 'Letra estándar, para entregar en una oficina.' },
  { style: 'simple', label: 'Sencillo', detail: 'Letra más grande y más espacio, fácil de leer.' },
  { style: 'neutral', label: 'Neutro', detail: 'No dice con qué app se hizo.' },
];

export const PAID_FORMATS: readonly PaidFormat[] = [
  { key: 'f1', style: 'band', price: 50, label: 'Con franja de color', detail: 'Una franja y líneas de color en cada página.' },
  { key: 'f2', style: 'frame', price: 50, label: 'Con marco', detail: 'Un borde alrededor de cada página.' },
  { key: 'f3', style: 'compact', price: 50, label: 'Compacto', detail: 'Márgenes más chicos: ocupa menos hojas.' },
];

export function paidFormat(key: string): PaidFormat | undefined {
  return PAID_FORMATS.find((format) => format.key === key);
}
