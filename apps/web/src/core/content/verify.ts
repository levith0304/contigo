/**
 * Verificación de un paquete de contenido (AC-1.10, SEC-23, T-34). Funciones puras, sin red
 * ni almacenamiento. Solo llaves públicas: la privada nunca entra al cliente.
 *
 * Algoritmo: ECDSA P-256 con SHA-256, firma cruda de 64 B (r‖s), el formato de WebCrypto.
 * Ed25519 no sirve mientras el objetivo incluya Safari iOS 16.4: su WebCrypto no lo trae
 * (llegó en Safari 17 [NO VERIFICADO en un dispositivo]) y las dependencias de terceros
 * están descartadas (ADR-002 D2).
 *
 * Se publican tres archivos:
 *   - descriptor: JSON `{v, version, schemaVersion, size, sha256}`.
 *   - firma: ECDSA sobre `CONTENT_SIGNATURE_CONTEXT ‖ bytes del descriptor`.
 *   - paquete: bytes del `ContentManifest`, tal como se calculó su SHA-256.
 *
 * Se firman los bytes recibidos: no hay canonicalización de JSON que pueda salir mal. El
 * contexto evita que una firma hecha con esa llave para otro fin valga aquí.
 *
 * La forma del `ContentManifest` la revisa `savePending` en `core/storage`.
 */
export const CONTENT_SIGNATURE_CONTEXT = 'contigo/v1/content-release\n';
export const CONTENT_SIGNATURE_BYTES = 64;
export const CONTENT_PUBLIC_KEY_BYTES = 65;
/** Muy por encima de un paquete de texto; evita procesar algo desproporcionado. */
export const CONTENT_MAX_PACKAGE_BYTES = 8 * 1024 * 1024;
const MAX_DESCRIPTOR_BYTES = 1024;

const ECDSA_P256 = { name: 'ECDSA', namedCurve: 'P-256' } as const;
const ECDSA_SHA256 = { name: 'ECDSA', hash: 'SHA-256' } as const;
const SHA256_HEX = /^[a-f0-9]{64}$/;
const DESCRIPTOR_FIELDS = 'schemaVersion,sha256,size,v,version';

export interface ContentReleaseDescriptor {
  v: 1;
  version: number;
  schemaVersion: number;
  size: number;
  sha256: string;
}

export interface ContentPackageParts {
  descriptorBytes: Uint8Array;
  signature: Uint8Array;
  packageBytes: Uint8Array;
}

export type ContentRejection = 'signature' | 'descriptor' | 'hash' | 'package';

export type ContentVerification =
  | {
      ok: true;
      version: number;
      schemaVersion: number;
      sha256: string;
      /** JSON sin validar en su forma: pasarlo a `savePending`. */
      manifest: unknown;
    }
  | { ok: false; reason: ContentRejection };

function buffer(value: Uint8Array): Uint8Array<ArrayBuffer> {
  return new Uint8Array(value);
}

function concat(a: Uint8Array, b: Uint8Array): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(a.byteLength + b.byteLength);
  output.set(a, 0);
  output.set(b, a.byteLength);
  return output;
}

/** Punto sin comprimir de 65 B (`0x04‖X‖Y`). Rechaza si no es un punto válido de la curva. */
export async function importContentPublicKey(raw: Uint8Array): Promise<CryptoKey> {
  if (raw.byteLength !== CONTENT_PUBLIC_KEY_BYTES) throw new Error('llave pública inválida');
  return crypto.subtle.importKey('raw', buffer(raw), ECDSA_P256, false, ['verify']);
}

/**
 * ¿Alguna de las llaves fijadas en el build firmó estos bytes? Admite más de una para poder
 * rotar. Una lista vacía o un error del navegador equivalen a "no": falla cerrado.
 */
export async function verifyManifestSignature(
  descriptorBytes: Uint8Array,
  signature: Uint8Array,
  publicKeys: readonly CryptoKey[],
): Promise<boolean> {
  if (signature.byteLength !== CONTENT_SIGNATURE_BYTES) return false;
  const message = concat(new TextEncoder().encode(CONTENT_SIGNATURE_CONTEXT), descriptorBytes);
  for (const key of publicKeys) {
    try {
      if (await crypto.subtle.verify(ECDSA_SHA256, key, buffer(signature), message)) return true;
    } catch {
      // Se prueba la siguiente. Si ninguna valida, el resultado es `false`.
    }
  }
  return false;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', buffer(bytes)));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** `expected` en hexadecimal minúsculo. Otro formato no coincide. */
export async function verifyPackageHash(packageBytes: Uint8Array, expected: string): Promise<boolean> {
  if (!SHA256_HEX.test(expected)) return false;
  try {
    return (await sha256Hex(packageBytes)) === expected;
  } catch {
    return false;
  }
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1;
}

function parseJson(bytes: Uint8Array): unknown {
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

export function parseContentDescriptor(bytes: Uint8Array): ContentReleaseDescriptor | null {
  if (bytes.byteLength > MAX_DESCRIPTOR_BYTES) return null;
  let value: unknown;
  try {
    value = parseJson(bytes);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (Object.keys(record).sort().join() !== DESCRIPTOR_FIELDS) return null;
  const { v, version, schemaVersion, size, sha256 } = record;
  if (v !== 1 || !isPositiveInteger(version) || !isPositiveInteger(schemaVersion)) return null;
  if (!isPositiveInteger(size) || size > CONTENT_MAX_PACKAGE_BYTES) return null;
  if (typeof sha256 !== 'string' || !SHA256_HEX.test(sha256)) return null;
  return { v, version, schemaVersion, size, sha256 };
}

/**
 * Secuencia completa. Nunca lanza: cualquier problema es un rechazo, y quien llama conserva
 * lo instalado sin mostrar aviso (E-05). El orden importa: nada se interpreta sin firma.
 */
export async function verifyContentPackage(
  parts: ContentPackageParts,
  publicKeys: readonly CryptoKey[],
): Promise<ContentVerification> {
  if (!(await verifyManifestSignature(parts.descriptorBytes, parts.signature, publicKeys))) {
    return { ok: false, reason: 'signature' };
  }
  const descriptor = parseContentDescriptor(parts.descriptorBytes);
  if (descriptor === null) return { ok: false, reason: 'descriptor' };
  if (parts.packageBytes.byteLength !== descriptor.size) return { ok: false, reason: 'hash' };
  if (!(await verifyPackageHash(parts.packageBytes, descriptor.sha256))) {
    return { ok: false, reason: 'hash' };
  }

  let manifest: unknown;
  try {
    manifest = parseJson(parts.packageBytes);
  } catch {
    return { ok: false, reason: 'package' };
  }
  // La versión firmada debe ser la del contenido: si no, se saltaría el control de retroceso.
  const inner = manifest as { version?: unknown; schemaVersion?: unknown } | null;
  if (inner?.version !== descriptor.version || inner.schemaVersion !== descriptor.schemaVersion) {
    return { ok: false, reason: 'package' };
  }
  return {
    ok: true,
    version: descriptor.version,
    schemaVersion: descriptor.schemaVersion,
    sha256: descriptor.sha256,
    manifest,
  };
}
