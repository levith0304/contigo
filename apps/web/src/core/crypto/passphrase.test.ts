/** Regla de la frase de paso. Si esto cambia, las frases ya creadas dejan de abrir. */
import { describe, expect, it } from 'vitest';
import { encodeUtf8 } from './bytes';
import { checkNewSecret, normalizePassphrase, PASSPHRASE_MIN_CHARS, validateNewPassphrase } from './secret';

const utf8Hex = (text: string | null): string =>
  text === null ? 'null' : [...encodeUtf8(text)].map((b) => b.toString(16).padStart(2, '0')).join('');

describe('normalización fijada', () => {
  it('valor exacto de referencia', () => {
    const value = normalizePassphrase('  Canción  Ñu ﬁn​ ');
    expect(value).toBe('Canción Ñu fin');
    expect(utf8Hex(value)).toBe('43616e6369c3b36e20c391752066696e');
  });

  it.each([
    ['NFC y NFD', 'canción del río', 'canción del río'],
    ['ñ compuesta y descompuesta', 'niño', 'niño'],
    ['anchura completa', 'ＡＢＣ１２３', 'ABC123'],
    ['ligadura', 'ﬁesta', 'fiesta'],
    ['espacio sin separación', 'mi frase', 'mi frase'],
    ['espacio ideográfico', 'mi　frase', 'mi frase'],
    ['espacios repetidos', 'mi   frase', 'mi frase'],
    ['salto de línea y tabulador', 'mi\n\tfrase', 'mi frase'],
    ['espacios en los extremos', '  mi frase ', 'mi frase'],
    ['ancho cero', 'mi​frase', 'mifrase'],
    ['BOM', '﻿mi frase', 'mi frase'],
    ['guion suave', 'mi­frase', 'mifrase'],
    ['control invisible', 'mi\u0007frase', 'mifrase'],
  ])('equivalentes: %s', (_name, a, b) => {
    expect(normalizePassphrase(a)).toBe(normalizePassphrase(b));
  });

  it.each([
    ['mayúsculas', 'Casa', 'casa'],
    ['acentos', 'canción', 'cancion'],
    ['ñ y n', 'año', 'ano'],
    ['espacio y sin espacio', 'mi frase', 'mifrase'],
  ])('distintas a propósito: %s', (_name, a, b) => {
    expect(normalizePassphrase(a)).not.toBe(normalizePassphrase(b));
  });

  it.each([
    'canción  del río ',
    'ﬁ ＡＢ​',
    ' Å ',
    'a‍́b',
    '¨ x',
  ])('es idempotente: %j', (value) => {
    const once = normalizePassphrase(value) as string;
    expect(normalizePassphrase(once)).toBe(once);
  });

  it('sustituto suelto: se rechaza, no se convierte en U+FFFD', () => {
    expect(normalizePassphrase('frase\uD800')).toBeNull();
    expect(validateNewPassphrase('frase larga con error\uD800')).toBe('invalid');
  });

  it('un emoji válido se conserva', () => {
    expect(normalizePassphrase('mi \u{1F642} frase')).toBe('mi \u{1F642} frase');
  });
});

describe('alta', () => {
  it('el mínimo es 14 caracteres', () => {
    expect(PASSPHRASE_MIN_CHARS).toBe(14);
    expect(validateNewPassphrase('abcdefghijklm')).toBe('too-short');
    expect(validateNewPassphrase('abcdefghijklmn')).toBeNull();
  });

  it('la longitud se mide después de normalizar', () => {
    expect(validateNewPassphrase('  abc    def    ghi   ')).toBe('too-short');
    expect(validateNewPassphrase('abcdefghijklm​')).toBe('too-short');
    expect(validateNewPassphrase('canción de ri')).toBe('too-short');
  });

  it('cuenta puntos de código, no unidades UTF-16', () => {
    expect(validateNewPassphrase('\u{1F642}\u{1F641}\u{1F600}\u{1F601}\u{1F602}\u{1F642}\u{1F641}')).toBe('too-short');
  });

  it('rechaza una frase larga sin variedad', () => {
    expect(validateNewPassphrase('aaaaaaaaaaaaaa')).toBe('weak');
    expect(validateNewPassphrase('abababababababab')).toBe('weak');
    expect(validateNewPassphrase('abcdabcdabcdabcd')).toBe('weak');
  });

  it('acepta 5 palabras y rechaza más de 256 caracteres', () => {
    expect(validateNewPassphrase('rio mesa nube pato sal')).toBeNull();
    expect(validateNewPassphrase('abcde'.repeat(52))).toBe('too-long');
  });

  it('la confirmación se compara ya normalizada', () => {
    const value = 'canción del rio azul';
    const secret = { mode: 'passphrase' as const, value };
    expect(checkNewSecret(secret, 'canción  del rio azul ')).toBeNull();
    expect(checkNewSecret(secret, 'cancion del rio azul')).toBe('mismatch');
  });
});
