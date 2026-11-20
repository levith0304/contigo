/** TOTP del panel contra los vectores oficiales de RFC 6238 (apéndice B, SHA-1) y llaves derivadas. */
import { describe, expect, it } from 'vitest';
import { open, parseAdminKey, seal } from './keys.ts';
import { base32, hotp, verifyTotp } from './totp.ts';
import { newSigningKeyPair, parseSigningKey, publicKeyRaw } from './signing.ts';

const RFC_SECRET = Buffer.from('12345678901234567890', 'ascii');

describe('TOTP (RFC 6238)', () => {
  it('coincide con los vectores de prueba oficiales (últimos 6 dígitos de 8)', () => {
    // RFC 6238 apéndice B, SHA-1: T=59 → 94287082; T=1111111109 → 07081804; T=2000000000 → 69279037.
    expect(hotp(RFC_SECRET, Math.floor(59 / 30))).toBe('287082');
    expect(hotp(RFC_SECRET, Math.floor(1111111109 / 30))).toBe('081804');
    expect(hotp(RFC_SECRET, Math.floor(2000000000 / 30))).toBe('279037');
  });

  it('acepta ±1 paso y rechaza códigos más viejos o ya usados', () => {
    const now = 1_795_000_000_000;
    const step = Math.floor(now / 30000);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step), now, null)).toBe(step);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 1), now, null)).toBe(step - 1);
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step - 2), now, null)).toBeNull();
    // Ya se usó este paso: el mismo código no sirve otra vez.
    expect(verifyTotp(RFC_SECRET, hotp(RFC_SECRET, step), now, step)).toBeNull();
    expect(verifyTotp(RFC_SECRET, 'abcdef', now, null)).toBeNull();
  });

  it('Base32 de RFC 4648', () => {
    expect(base32(Buffer.from('foobar'))).toBe('MZXW6YTBOI');
  });
});

describe('llaves del panel', () => {
  it('ADMIN_KEY corta se rechaza; vacía apaga el panel', () => {
    expect(parseAdminKey('')).toBeNull();
    expect(() => parseAdminKey('corta')).toThrow(/ADMIN_KEY/);
  });

  it('el secreto cifrado se abre solo con su llave', () => {
    const keys = parseAdminKey('x'.repeat(40));
    const other = parseAdminKey('y'.repeat(40));
    if (keys === null || other === null) throw new Error('llaves');
    const sealed = seal(keys.totp, RFC_SECRET);
    expect(sealed.includes(RFC_SECRET)).toBe(false);
    expect(open(keys.totp, sealed).equals(RFC_SECRET)).toBe(true);
    expect(() => open(other.totp, sealed)).toThrow();
  });

  it('la llave de firma da una pública de 65 B (punto sin comprimir)', () => {
    const pair = newSigningKeyPair();
    const key = parseSigningKey(pair.privateKeyBase64);
    if (key === null) throw new Error('llave');
    const raw = publicKeyRaw(key);
    expect(raw.length).toBe(65);
    expect(raw[0]).toBe(4);
    expect(raw.toString('base64')).toBe(pair.publicKeyBase64);
  });
});
