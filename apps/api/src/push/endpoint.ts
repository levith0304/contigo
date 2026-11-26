/**
 * Solo se guardan y se contactan endpoints de los servicios de push de los navegadores. La API hace
 * peticiones a esas direcciones: aceptar cualquier URL permitiría usarla para llamar a otros servidores
 * (SSRF). Chrome/Android → FCM; Firefox → Mozilla; Safari → Apple; Edge → WNS.
 */
export const MAX_ENDPOINT_LENGTH = 1024;

const PUSH_HOSTS: readonly RegExp[] = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^web\.push\.apple\.com$/,
  /^[a-z0-9-]+\.push\.apple\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];

export function isPushEndpoint(value: string): boolean {
  if (value.length === 0 || value.length > MAX_ENDPOINT_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username !== '' || url.password !== '' || url.port !== '') return false;
  return PUSH_HOSTS.some((pattern) => pattern.test(url.hostname));
}
