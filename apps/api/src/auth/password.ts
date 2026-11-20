/**
 * Contraseñas con Argon2id (RF-29, RNF-5). Usa `node:crypto` (Node ≥24.7): sin dependencias nuevas.
 * Formato guardado: `$argon2id$m=<KiB>,t=<pasadas>,p=<paralelismo>$<sal b64url>$<hash b64url>`.
 * Los parámetros viajan con el hash: si después se suben, los hashes viejos siguen verificando.
 */
import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;

/** Mínimos de OWASP para Argon2id [PROPUESTA]; calibrar en el hospedaje real. */
const PARAMS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 } as const;

function derive(password: string, salt: Buffer, params: { memory: number; passes: number; parallelism: number; tagLength: number }): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      'argon2id',
      { message: Buffer.from(password, 'utf8'), nonce: salt, ...params },
      (error, derived) => (error ? reject(error) : resolve(Buffer.from(derived))),
    );
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await derive(password, salt, PARAMS);
  return `$argon2id$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

const FORMAT = /^\$argon2id\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9_-]+)\$([A-Za-z0-9_-]+)$/;

/** Hash ficticio para correos inexistentes: el tiempo de respuesta es parecido (RF-30). */
let dummy: Promise<string> | undefined;
function dummyHash(): Promise<string> {
  dummy ??= hashPassword('contraseña-ficticia-sin-uso-real');
  return dummy;
}

/**
 * `stored === null` (correo inexistente): calcula igual y devuelve `false`.
 */
export async function verifyPassword(password: string, stored: string | null): Promise<boolean> {
  const source = stored ?? (await dummyHash());
  const match = FORMAT.exec(source);
  if (match === null) return false;
  const [, memory, passes, parallelism, saltText, hashText] = match;
  const expected = Buffer.from(hashText as string, 'base64url');
  const derived = await derive(password, Buffer.from(saltText as string, 'base64url'), {
    memory: Number(memory),
    passes: Number(passes),
    parallelism: Number(parallelism),
    tagLength: expected.length,
  });
  return stored !== null && derived.length === expected.length && timingSafeEqual(derived, expected);
}
