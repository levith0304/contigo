/** Avisos push (RF-17): utilidades del cliente que no necesitan navegador. */
import { describe, expect, it } from 'vitest';
import { isBrave, keyBytes, subscribeFailureMessage } from './push';

describe('avisos push en el cliente', () => {
  it('convierte la llave pública Base64url en bytes', () => {
    expect(Array.from(keyBytes('BAEC_-8'))).toEqual([4, 1, 2, 255, 239]);
  });

  it('reconoce Brave por navigator.brave', () => {
    expect(isBrave({ brave: {} } as unknown as Navigator)).toBe(true);
    expect(isBrave({} as Navigator)).toBe(false);
  });

  it('en Brave dice dónde activar los avisos; en otros navegadores, un mensaje general', () => {
    expect(subscribeFailureMessage(true)).toContain('brave://settings/privacy');
    expect(subscribeFailureMessage(false)).not.toContain('Brave');
  });
});
