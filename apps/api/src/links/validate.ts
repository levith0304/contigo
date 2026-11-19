/**
 * Validación y normalización del enlace (`links-check.md` §3, orden estricto; RF-24).
 * Función pura. Cualquier rechazo → `422 link-invalid` SIN llamar a Google y SIN repetir el enlace
 * en la respuesta ni en los registros.
 *
 * No visita el enlace ni resuelve nombres: no hay superficie de SSRF (§1).
 */
import { BlockList, isIP } from 'node:net';

export const MAX_URL_CHARS = 2048;
const MAX_HOST_CHARS = 253;

export type LinkRejection =
  | 'empty'
  | 'too-long'
  | 'spaces'
  | 'no-scheme'
  | 'scheme-not-allowed'
  | 'malformed'
  | 'credentials'
  | 'host-invalid'
  | 'host-private';

/** Mensajes para la usuaria (RNF-9). Nunca incluyen el enlace. */
export const REJECTION_DETAIL: Readonly<Record<LinkRejection, string>> = {
  empty: 'Escribe o pega el enlace que quieres verificar.',
  'too-long': 'El enlace es demasiado largo para verificarlo.',
  spaces: 'El enlace no puede tener espacios. Cópialo completo.',
  'no-scheme': 'Incluye http:// o https:// al principio del enlace.',
  'scheme-not-allowed': 'Solo se pueden verificar enlaces que empiecen con http:// o https://.',
  malformed: 'Ese texto no parece un enlace válido. Cópialo completo.',
  credentials:
    'Este enlace trae usuario o contraseña antes del dominio. Es un truco común en engaños: no lo abras.',
  'host-invalid': 'El enlace no tiene un dominio válido.',
  'host-private': 'Ese enlace apunta a una red privada o local. Solo se verifican sitios públicos.',
};

export type LinkValidation = { ok: true; normalized: string } | { ok: false; reason: LinkRejection };

/** Rangos que no existen en internet público: no tiene sentido gastar cuota de Google (§3.6). */
const NON_PUBLIC = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  NON_PUBLIC.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['2001:db8::', 32],
  ['100::', 64],
] as const) {
  NON_PUBLIC.addSubnet(network, prefix, 'ipv6');
}

/** IPv4 dentro de IPv6 (`::ffff:a.b.c.d`) se evalúa como IPv4. */
function isNonPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return NON_PUBLIC.check(address, 'ipv4');
  if (family !== 6) return false;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(address);
  if (mapped?.[1] !== undefined) return NON_PUBLIC.check(mapped[1], 'ipv4');
  const hexMapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(address);
  if (hexMapped?.[1] !== undefined && hexMapped[2] !== undefined) {
    const high = Number.parseInt(hexMapped[1], 16);
    const low = Number.parseInt(hexMapped[2], 16);
    return NON_PUBLIC.check(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`, 'ipv4');
  }
  return NON_PUBLIC.check(address, 'ipv6');
}

export function validateLink(input: string): LinkValidation {
  // 1. Tipo y tamaño (el tipo string ya lo garantiza el esquema de la petición).
  const value = input.trim();
  if (value.length === 0) return { ok: false, reason: 'empty' };
  if (value.length > MAX_URL_CHARS) return { ok: false, reason: 'too-long' };

  // 2. Sin espacios internos ni caracteres de control.
  // eslint-disable-next-line no-control-regex
  if (/[\s\u0000-\u001f\u007f]/.test(value)) return { ok: false, reason: 'spaces' };

  // 3 y 4. Esquema presente y permitido. El servidor no adivina el esquema.
  if (!/^https?:\/\//i.test(value)) {
    return { ok: false, reason: /^[a-z][a-z0-9+.-]*:/i.test(value) ? 'scheme-not-allowed' : 'no-scheme' };
  }
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return { ok: false, reason: 'malformed' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { ok: false, reason: 'scheme-not-allowed' };

  // 5. Sin credenciales embebidas (incluye el truco `https://confiable.com@malo.com/`).
  if (url.username !== '' || url.password !== '') return { ok: false, reason: 'credentials' };

  // 6. Host válido y público.
  const host = url.hostname;
  if (host.length === 0 || host.length > MAX_HOST_CHARS) return { ok: false, reason: 'host-invalid' };
  const bare = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (isIP(bare) !== 0) {
    if (isNonPublicAddress(bare)) return { ok: false, reason: 'host-private' };
  } else {
    // Primero lo local, para dar el mensaje correcto; luego, al menos un punto y sin etiquetas vacías.
    if (bare === 'localhost' || bare.endsWith('.localhost')) return { ok: false, reason: 'host-private' };
    if (!bare.includes('.') || bare.startsWith('.') || bare.includes('..')) return { ok: false, reason: 'host-invalid' };
  }

  // 8. Normalización: la serialización del analizador WHATWG, sin el fragmento.
  url.hash = '';
  const normalized = url.href;
  if (normalized.length > MAX_URL_CHARS) return { ok: false, reason: 'too-long' };
  return { ok: true, normalized };
}
