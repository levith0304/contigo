/**
 * Reglas de entrada del expediente: RF-05 (incidente) y RF-06 con D-07 (evidencias).
 * Sin DOM ni WebCrypto: funciones puras, probadas sin navegador.
 *
 * D-07 (fase-2-decisiones.md): JPEG, PNG y WebP de hasta 5 MiB, y enlaces. Lo demás (HEIC sin
 * convertir, GIF, audio, video) se rechaza. El formato se decide por la FIRMA de los bytes: la
 * extensión y el tipo que declara el navegador se pueden falsear.
 */
import { RecordError, type DetectedFormat } from './errors';

/** D-07: 5 MB por archivo = 5 MiB. */
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** [PROPUESTA] de `indexeddb-schema.md` §2.4. */
export const MAX_EVIDENCES_PER_INCIDENT = 20;
export const MAX_URL_CHARS = 2048;
/** [PROPUESTA] Límites de texto. El JSON de un incidente además no pasa de 256 KiB (contrato §5). */
export const MAX_DESCRIPTION_CHARS = 10_000;
export const MAX_PLATFORM_CHARS = 100;
export const MAX_USERNAME_CHARS = 200;
export const MAX_FILE_NAME_CHARS = 120;
export const MAX_INCIDENT_JSON_BYTES = 256 * 1024;

export type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

const MIME: Readonly<Record<'jpeg' | 'png' | 'webp', ImageMime>> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const ascii = (bytes: Uint8Array, start: number, length: number): string =>
  String.fromCharCode(...bytes.subarray(start, start + length));

/** Detecta el formato por la firma. Solo mira los primeros bytes. */
export function detectFormat(bytes: Uint8Array): DetectedFormat {
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  if (
    bytes.byteLength >= 8 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((value, index) => bytes[index] === value)
  ) {
    return 'png';
  }
  if (bytes.byteLength >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP') return 'webp';
  if (bytes.byteLength >= 12 && ascii(bytes, 4, 4) === 'ftyp') {
    // Contenedor ISO BMFF: HEIC/HEIF de las fotos de iPhone. AVIF y video también usan `ftyp`.
    const brand = ascii(bytes, 8, 4);
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'].includes(brand)) return 'heic';
    return 'unknown';
  }
  if (bytes.byteLength >= 6 && (ascii(bytes, 0, 6) === 'GIF87a' || ascii(bytes, 0, 6) === 'GIF89a')) return 'gif';
  return 'unknown';
}

/** Acepta solo JPEG, PNG o WebP de 1 byte a 5 MiB. Devuelve el tipo detectado. */
export function checkImage(bytes: Uint8Array): ImageMime {
  if (bytes.byteLength === 0) throw new RecordError('invalid-input', { field: 'evidence.file' });
  const format = detectFormat(bytes);
  if (format !== 'jpeg' && format !== 'png' && format !== 'webp') {
    throw new RecordError('unsupported-format', { field: 'evidence.file', format });
  }
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new RecordError('too-large', { field: 'evidence.file', format });
  return MIME[format];
}

/** Solo `http` y `https`, hasta 2048 caracteres. Devuelve la URL normalizada. */
export function checkUrl(value: string, field: 'evidence.url' | 'aggressor.link'): string {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > MAX_URL_CHARS) throw new RecordError('invalid-input', { field });
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch (error) {
    throw new RecordError('invalid-input', { field, cause: error });
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new RecordError('invalid-input', { field });
  const normalized = url.href;
  if (normalized.length > MAX_URL_CHARS) throw new RecordError('invalid-input', { field });
  return normalized;
}

/** Fecha y hora obligatoria (RF-05). Acepta cualquier cadena que `Date` entienda; guarda ISO UTC. */
export function checkOccurredAt(value: string): string {
  const time = typeof value === 'string' && value.trim() !== '' ? Date.parse(value) : Number.NaN;
  if (!Number.isFinite(time)) throw new RecordError('invalid-input', { field: 'occurredAt' });
  return new Date(time).toISOString();
}

/** Recorta y quita caracteres de control, salvo saltos de línea y tabuladores. `''` → `undefined`. */
export function cleanText(value: string): string | undefined {
  // eslint-disable-next-line no-control-regex
  const cleaned = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim();
  return cleaned === '' ? undefined : cleaned;
}

export function requiredText(value: string, max: number, field: 'description'): string {
  const cleaned = typeof value === 'string' ? cleanText(value) : undefined;
  if (cleaned === undefined || cleaned.length > max) throw new RecordError('invalid-input', { field });
  return cleaned;
}

export function optionalText(
  value: string | undefined,
  max: number,
  field: 'platform' | 'aggressor.username',
): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') throw new RecordError('invalid-input', { field });
  const cleaned = cleanText(value);
  if (cleaned !== undefined && cleaned.length > max) throw new RecordError('invalid-input', { field });
  return cleaned;
}

/** Nombre de archivo sin ruta ni caracteres de control, recortado. Va cifrado. */
export function cleanFileName(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const cleaned = cleanText(value.split(/[\\/]/).pop() ?? '');
  return cleaned === undefined ? undefined : cleaned.slice(0, MAX_FILE_NAME_CHARS);
}
