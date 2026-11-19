/** RF-14, D-06, C-04: enlaces de aviso. La app solo los arma; enviar lo decide la persona. */
import { describe, expect, it } from 'vitest';
import { forbiddenIn } from '../install/manifest-check';
import { alertLinks, DEFAULT_ALERT_MESSAGE, MAX_ALERT_CHARS } from './alert-message';

describe('mensaje por defecto (D-06)', () => {
  it('es el texto aprobado', () => {
    expect(DEFAULT_ALERT_MESSAGE).toBe('Hola, ¿me puedes llamar cuando puedas? Es importante.');
  });

  it('no menciona el tema ni la marca: queda en el historial de la otra app', () => {
    expect(forbiddenIn(DEFAULT_ALERT_MESSAGE, 'discreet')).toEqual([]);
  });
});

describe('enlaces', () => {
  it('WhatsApp (opción B): whatsapp://send con el número sin "+" y el texto codificado', () => {
    const { whatsapp } = alertLinks('+525512345678', DEFAULT_ALERT_MESSAGE);
    expect(whatsapp).toBe(`whatsapp://send?phone=525512345678&text=${encodeURIComponent(DEFAULT_ALERT_MESSAGE)}`);
    const url = new URL(whatsapp);
    expect(url.protocol).toBe('whatsapp:');
    expect(url.searchParams.get('phone')).toBe('525512345678');
    expect(url.searchParams.get('text')).toBe(DEFAULT_ALERT_MESSAGE);
  });

  it('no pasa por la web: ningún enlace usa http(s) ni wa.me (hallazgo 1 de la revisión de la Fase 3)', () => {
    const links = alertLinks('+525512345678', 'Hola');
    for (const link of Object.values(links)) {
      expect(link).not.toMatch(/^https?:/);
      expect(link).not.toContain('wa.me');
    }
  });

  it('SMS: sms:+número?body= (RFC 5724)', () => {
    expect(alertLinks('+34612345678', 'Hola').sms).toBe('sms:+34612345678?body=Hola');
  });

  it('codifica acentos, ¿, &, # y saltos de línea: el texto no puede romper el enlace', () => {
    const text = '¿Estás? Línea 1\nLínea 2 & #3 ?x=1';
    const { whatsapp, sms } = alertLinks('+525512345678', text);
    expect(new URL(whatsapp).searchParams.get('text')).toBe(text);
    expect(sms).not.toMatch(/[\n&#\s]/);
    expect(decodeURIComponent(sms.split('?body=')[1] ?? '')).toBe(text);
  });

  it('recorta a 1000 caracteres y rechaza números que no son E.164', () => {
    const { whatsapp } = alertLinks('+525512345678', 'a'.repeat(MAX_ALERT_CHARS + 50));
    expect(new URL(whatsapp).searchParams.get('text')).toHaveLength(MAX_ALERT_CHARS);
    for (const bad of ['5512345678', '+0123', 'tel:+52', '+52 55 1234 5678']) {
      expect(() => alertLinks(bad, 'x')).toThrow();
    }
  });
});
