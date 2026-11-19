/**
 * PBKDF2-HMAC-SHA256 → HKDF-SHA256 → KEK (contrato §2, §3 y §9).
 * La KEK sale no extraíble y nunca se persiste.
 */
import { encodeUtf8, randomBytes, toBytes, wipe, type Bytes } from './bytes';

export const PBKDF2_MIN_ITERATIONS = 600_000;
export const PBKDF2_MAX_ITERATIONS = 10_000_000;
export const SALT_BYTES = 32;
export const KDF_ALG = 'PBKDF2-HMAC-SHA256';
export const HKDF_INFO = 'contigo/v1/kek';

const CALIBRATION_ITERATIONS = 100_000;
const CALIBRATION_RUNS = 3;
const TARGET_MS = 500;
const ROUNDING = 10_000;

/** Paso PBKDF2. Quien llama es dueño del resultado y debe borrarlo. */
export async function deriveIkm(secret: Uint8Array, salt: Uint8Array, iterations: number): Promise<ArrayBuffer> {
  const material = await crypto.subtle.importKey('raw', toBytes(secret), 'PBKDF2', false, ['deriveBits']);
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: toBytes(salt), iterations },
    material,
    256,
  );
}

/** Paso HKDF: separa el dominio de la salida de PBKDF2. */
export async function kekFromIkm(ikm: ArrayBuffer, salt: Uint8Array): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: toBytes(salt), info: encodeUtf8(HKDF_INFO) },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function deriveKek(secret: Uint8Array, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const ikm = await deriveIkm(secret, salt, iterations);
  try {
    return await kekFromIkm(ikm, salt);
  } finally {
    wipe(ikm);
  }
}

/** Lo único aceptable al crear o reenvolver una credencial (SEC-04). */
export function isAllowedNewIterations(iterations: number): boolean {
  return (
    Number.isSafeInteger(iterations) &&
    iterations >= PBKDF2_MIN_ITERATIONS &&
    iterations <= PBKDF2_MAX_ITERATIONS
  );
}

/**
 * `iter = clamp(round(100000 × 500 / t100k, múltiplo de 10 000), 600 000, 10 000 000)`.
 *
 * Una medición de 0 ms o inválida (reloj de baja resolución) daría el tope de 10 millones
 * y un desbloqueo de muchos segundos: en ese caso se usa el piso.
 */
export function iterationsFromMeasurement(t100kMs: number): number {
  if (!Number.isFinite(t100kMs) || t100kMs <= 0) return PBKDF2_MIN_ITERATIONS;
  const raw = (CALIBRATION_ITERATIONS * TARGET_MS) / t100kMs;
  const rounded = Math.round(raw / ROUNDING) * ROUNDING;
  return Math.min(PBKDF2_MAX_ITERATIONS, Math.max(PBKDF2_MIN_ITERATIONS, rounded));
}

export async function measureCalibrationRun(): Promise<number> {
  const secret: Bytes = randomBytes(16);
  const salt: Bytes = randomBytes(SALT_BYTES);
  const start = performance.now();
  wipe(await deriveIkm(secret, salt, CALIBRATION_ITERATIONS));
  return performance.now() - start;
}

/** Mediana de 3 mediciones (contrato §9). Solo se usa al crear: desbloquear usa `iter` guardado. */
export async function calibrateIterations(
  measure: () => Promise<number> = measureCalibrationRun,
): Promise<number> {
  const runs: number[] = [];
  for (let run = 0; run < CALIBRATION_RUNS; run += 1) runs.push(await measure());
  runs.sort((a, b) => a - b);
  return iterationsFromMeasurement(runs[1] as number);
}
