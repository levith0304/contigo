import { describe, expect, it } from 'vitest';
import { encodeUtf8 } from './bytes';
import { checkNewSecret, encodeSecret, isWeakPin, validateNewPin, WEAK_PINS } from './secret';

describe('PIN: formato', () => {
  it.each(['1397', '13975', '139758'])('acepta %s', (pin) => {
    expect(validateNewPin(pin)).toBeNull();
  });

  it.each(['', '1', '139'])('menos de 4 dígitos: too-short (%s)', (pin) => {
    expect(validateNewPin(pin)).toBe('too-short');
  });

  it.each(['1397581', '13a7', ' 1397', '1397\n', '١٣٩٧', '1397 ', '-139', '13.7'])('inválido: %j', (pin) => {
    expect(validateNewPin(pin)).toBe('invalid');
  });
});

describe('PIN: lista débil', () => {
  it('la lista explícita tiene 25 entradas', () => {
    expect(WEAK_PINS.size).toBe(25);
  });

  it.each(['0000', '1111', '9999', '11111', '000000', '999999'])('repetidos: %s', (pin) => {
    expect(isWeakPin(pin)).toBe(true);
  });

  it.each(['1234', '4321', '0123', '9876', '12345', '54321', '123456', '654321', '012345'])(
    'secuencias: %s',
    (pin) => {
      expect(isWeakPin(pin)).toBe(true);
    },
  );

  it.each(['121212', '2580', '1212', '000000', '123456', '654321'])('ejemplos del contrato §8.1: %s', (pin) => {
    expect(validateNewPin(pin)).toBe('weak');
  });

  it.each(['1397', '284751', '90210', '1357', '8091', '135790'])('no débil: %s', (pin) => {
    expect(isWeakPin(pin)).toBe(false);
  });

  it('el total rechazado es 91 de 1 110 000 PIN posibles', () => {
    let rejected = 0;
    for (const length of [4, 5, 6]) {
      for (let value = 0; value < 10 ** length; value += 1) {
        if (isWeakPin(String(value).padStart(length, '0'))) rejected += 1;
      }
    }
    expect(rejected).toBe(91);
  });
});

describe('bytes que entran al KDF', () => {
  it('PIN: ASCII exacto', () => {
    expect(encodeSecret({ mode: 'pin', value: '135790' })).toEqual(encodeUtf8('135790'));
  });

  it('PIN con formato imposible: no se deriva', () => {
    expect(encodeSecret({ mode: 'pin', value: '123' })).toBeNull();
    expect(encodeSecret({ mode: 'pin', value: '1234567' })).toBeNull();
  });

  it('un PIN débil sí se puede abrir: la lista solo aplica al crear', () => {
    expect(encodeSecret({ mode: 'pin', value: '1234' })).not.toBeNull();
  });

  it('frase: vacía o solo espacios no se deriva; corta sí, porque no se revela el mínimo', () => {
    expect(encodeSecret({ mode: 'passphrase', value: '' })).toBeNull();
    expect(encodeSecret({ mode: 'passphrase', value: '   ' })).toBeNull();
    expect(encodeSecret({ mode: 'passphrase', value: 'corta' })).toEqual(encodeUtf8('corta'));
  });

  it('frase: formas distintas producen los mismos bytes', () => {
    expect(encodeSecret({ mode: 'passphrase', value: 'canción ' })).toEqual(
      encodeSecret({ mode: 'passphrase', value: 'canción' }),
    );
  });
});

describe('doble captura de PIN', () => {
  it('distinta: mismatch', () => {
    expect(checkNewSecret({ mode: 'pin', value: '284751' }, '284752')).toBe('mismatch');
  });

  it('el PIN débil se rechaza antes de comparar', () => {
    expect(checkNewSecret({ mode: 'pin', value: '1234' }, '1234')).toBe('weak');
  });
});
