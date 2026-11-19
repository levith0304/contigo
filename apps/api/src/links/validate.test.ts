/** `links-check.md` §3 y §11: validación y normalización del enlace. */
import { describe, expect, it } from 'vitest';
import { validateLink, type LinkRejection } from './validate.ts';

const rejects = (input: string, reason: LinkRejection) => expect(validateLink(input)).toEqual({ ok: false, reason });

describe('se aceptan y normalizan', () => {
  it.each([
    ['https://ejemplo.mx/a#frag', 'https://ejemplo.mx/a'],
    ['  HTTPS://EJEMPLO.MX:443/Promo?id=1  ', 'https://ejemplo.mx/Promo?id=1'],
    ['http://ejemplo.mx:80/a/./b/../c', 'http://ejemplo.mx/a/c'],
    ['https://ejemplo.mx/promo?id=123&b=2', 'https://ejemplo.mx/promo?id=123&b=2'],
    ['https://ñandú.mx/', 'https://xn--and-6ma2c.mx/'],
    ['http://8.8.8.8/', 'http://8.8.8.8/'],
    ['https://[2606:4700::1111]/', 'https://[2606:4700::1111]/'],
  ])('%s → %s', (input, normalized) => {
    expect(validateLink(input)).toEqual({ ok: true, normalized });
  });
});

describe('se rechazan sin llamar a Google', () => {
  it('vacío, largo, espacios y controles', () => {
    rejects('   ', 'empty');
    rejects(`https://ejemplo.mx/${'a'.repeat(2049)}`, 'too-long');
    rejects('https://ejemplo.mx/un enlace', 'spaces');
    rejects('https://ejemplo.mx/\nlinea', 'spaces');
    rejects('https://ejemplo.mx/\u0000', 'spaces');
  });

  it('sin esquema o con un esquema distinto de http/https', () => {
    rejects('ejemplo.mx/promo', 'no-scheme');
    rejects('www.ejemplo.mx', 'no-scheme');
    for (const value of ['javascript:alert(1)', 'data:text/html,hola', 'file:///etc/passwd', 'ftp://x.mx', 'mailto:a@b.mx', 'intent://x', 'blob:https://x.mx/1']) {
      rejects(value, 'scheme-not-allowed');
    }
  });

  it('credenciales embebidas, incluido el truco confiable.com@malo.com', () => {
    rejects('https://user:pw@ejemplo.mx/', 'credentials');
    rejects('https://confiable.com@malo.com/', 'credentials');
  });

  it('red privada, local o reservada (IPv4, IPv6 y mapeadas)', () => {
    for (const value of [
      'http://localhost/',
      'http://app.localhost/',
      'http://127.0.0.1/',
      'http://127.1/',
      'http://0x7f.1/',
      'http://10.0.0.5/',
      'http://192.168.1.1/',
      'http://172.16.0.1/',
      'http://169.254.169.254/',
      'http://100.64.0.1/',
      'http://[::1]/',
      'http://[fe80::1]/',
      'http://[fd00::1]/',
      'http://[::ffff:127.0.0.1]/',
      'http://[::ffff:192.168.0.1]/',
    ]) {
      rejects(value, 'host-private');
    }
  });

  it('host sin punto o con etiquetas vacías', () => {
    rejects('http://intranet/', 'host-invalid');
    rejects('http://a..b.mx/', 'host-invalid');
  });
});
