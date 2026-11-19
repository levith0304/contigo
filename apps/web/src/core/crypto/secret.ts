/**
 * Reglas del secreto: PIN (contrato §8.1) y frase de paso (D-03).
 *
 * Nada aquí guarda, registra ni devuelve el secreto en un error. Los motivos de rechazo
 * son códigos que la interfaz traduce; no dicen qué regla de PIN débil se activó.
 */
import { encodeUtf8, type Bytes } from './bytes';

export type SecretMode = 'pin' | 'passphrase';

export interface SecretInput {
  mode: SecretMode;
  value: string;
}

export type SecretRejection = 'too-short' | 'too-long' | 'invalid' | 'weak' | 'mismatch';

const PIN_PATTERN = /^[0-9]{4,6}$/;
const DIGITS_ONLY = /^[0-9]*$/;

export const PASSPHRASE_MIN_CHARS = 14;
export const PASSPHRASE_MAX_CHARS = 256;
/** Rechaza `aaaaaaaaaaaaaa` y `abababababab…`: largos, pero sin ninguna protección. */
const PASSPHRASE_MIN_DISTINCT_CHARS = 5;

/**
 * Lista final de PIN débiles: 25 entradas [PROPUESTA].
 * Dos reglas la complementan para no enumerar 66 valores más: todos los dígitos iguales
 * (0000, 11111, 000000…) y secuencias de paso 1 (1234, 54321, 123456, 654321…).
 *
 * Criterio: patrones de teclado y repetición, y valores recordados como frecuentes.
 * No se comparó contra un corpus de PIN en esta sesión. No cubre fechas de nacimiento,
 * que son el PIN débil más probable frente a una pareja y no se pueden enumerar aquí.
 */
export const WEAK_PINS: ReadonlySet<string> = new Set([
  '1212', '1313', '1010', '2000', '2020', '1122', '6969', '2580', '0852', '1004', '5683', '0007', '1379',
  '121212', '131313', '101010', '112233', '111222', '123123', '321321', '696969', '147258', '258369', '159753',
  '789456',
]);

function isRepeatedDigit(pin: string): boolean {
  return [...pin].every((digit) => digit === pin[0]);
}

function isDigitSequence(pin: string): boolean {
  const digits = [...pin].map(Number);
  const isStep = (step: number): boolean =>
    digits.every((digit, index) => index === 0 || digit === (digits[index - 1] as number) + step);
  return isStep(1) || isStep(-1);
}

export function isWeakPin(pin: string): boolean {
  return WEAK_PINS.has(pin) || isRepeatedDigit(pin) || isDigitSequence(pin);
}

export function isPinFormat(value: string): boolean {
  return PIN_PATTERN.test(value);
}

/** Validación del alta. Al desbloquear solo se revisa el formato: la lista puede cambiar. */
export function validateNewPin(value: string): SecretRejection | null {
  if (!isPinFormat(value)) {
    return DIGITS_ONLY.test(value) && value.length < 4 ? 'too-short' : 'invalid';
  }
  return isWeakPin(value) ? 'weak' : null;
}

/**
 * Normalización de la frase de paso. Regla fijada con pruebas en `secret.test.ts`:
 *
 *   1. NFKC: la misma frase da los mismos bytes sea cual sea el teclado (`ó` compuesta o
 *      `o` + acento, anchura completa, ligaduras, espacios especiales).
 *   2. Se quitan caracteres de formato y de control invisibles (espacio de ancho cero, BOM).
 *   3. Cualquier grupo de espacios cuenta como uno. Se recortan los extremos, porque los
 *      teclados móviles agregan un espacio final por su cuenta.
 *
 * Mayúsculas y acentos se conservan: `Casa` y `casa` son frases distintas. Unificarlos
 * resta entropía justo donde la frase es la única defensa contra una copia de los datos.
 *
 * Devuelve `null` si hay sustitutos sueltos: `TextEncoder` los volvería U+FFFD y dos frases
 * distintas coincidirían.
 */
export function normalizePassphrase(value: string): string | null {
  // NFKC no altera sustitutos sueltos: se revisan sobre el valor original. Una sola
  // normalización, después de quitar invisibles (quitarlos puede juntar caracteres).
  if (/\p{Cs}/u.test(value)) return null;
  return value
    .replace(/\p{Cf}|[^\P{Cc}\s]/gu, '')
    .normalize('NFKC')
    .replace(/\s+/gu, ' ')
    .trim();
}

function countChars(text: string): number {
  return [...text].length;
}

/** Validación del alta. La longitud se mide en puntos de código, después de normalizar. */
export function validateNewPassphrase(value: string): SecretRejection | null {
  const normalized = normalizePassphrase(value);
  if (normalized === null) return 'invalid';
  // Un carácter sin asignar podría normalizarse distinto en una versión futura de Unicode.
  if (/\p{Cn}/u.test(normalized)) return 'invalid';
  const length = countChars(normalized);
  if (length < PASSPHRASE_MIN_CHARS) return 'too-short';
  if (length > PASSPHRASE_MAX_CHARS) return 'too-long';
  if (new Set(normalized).size < PASSPHRASE_MIN_DISTINCT_CHARS) return 'weak';
  return null;
}

/** Revisa un secreto nuevo con su doble captura (contrato §8.1.1). */
export function checkNewSecret(secret: SecretInput, confirmation: string): SecretRejection | null {
  if (secret.mode === 'pin') {
    return validateNewPin(secret.value) ?? (secret.value === confirmation ? null : 'mismatch');
  }
  const rejection = validateNewPassphrase(secret.value);
  if (rejection !== null) return rejection;
  return normalizePassphrase(secret.value) === normalizePassphrase(confirmation) ? null : 'mismatch';
}

/**
 * Bytes que entran al KDF, o `null` si el valor no puede ser un secreto de ese modo.
 * Un `null` no cuenta como intento: nunca se deriva nada con ese valor.
 */
export function encodeSecret(secret: SecretInput): Bytes | null {
  if (secret.mode === 'pin') return isPinFormat(secret.value) ? encodeUtf8(secret.value) : null;
  const normalized = normalizePassphrase(secret.value);
  if (normalized === null || normalized.length === 0) return null;
  return countChars(normalized) <= PASSPHRASE_MAX_CHARS ? encodeUtf8(normalized) : null;
}
