/**
 * Modelo de vista de las pantallas de PIN (RF-16, D-02; fase-1-pantallas.md §10 y §11).
 * Solo traduce a texto lo que decide `core/lock`: la política de intentos, la pausa y la cuenta
 * regresiva vienen de `AccessSnapshot.lockout` (calculado por `describeLockout`). Aquí no se
 * calcula ninguna espera ni se valida ningún secreto.
 */
import type { SecretRejection } from '../../core/crypto';
import { formatRemaining, type AccessSnapshot, type CreateResult, type UnlockResult } from '../../core/lock';

export type Tone = 'warn' | 'info';

export interface Message {
  readonly tone: Tone;
  readonly text: string;
}

export interface EnterModel {
  /** Teclado (o campo de frase) inactivo: pausa vigente o revisión en curso. */
  readonly inputDisabled: boolean;
  readonly paused: boolean;
  readonly checking: boolean;
  /** `m:ss` mientras dure la pausa; `null` si no hay pausa. */
  readonly countdown: string | null;
  readonly message: Message | null;
}

function incorrect(mode: AccessSnapshot['mode']): string {
  return mode === 'passphrase' ? 'Frase incorrecta.' : 'PIN incorrecto.';
}

/** Estado de la pantalla "Ingresar PIN", derivado solo del snapshot del CORE. */
export function enterModel(snapshot: AccessSnapshot): EnterModel {
  const view = snapshot.lockout;
  const checking = snapshot.phase === 'checking';
  const paused = view?.paused === true;
  const countdown = paused && view !== null ? formatRemaining(view.remainingMs) : null;
  let message: Message | null = null;

  if (view !== null) {
    const notice = view.notice;
    const wrong = incorrect(snapshot.mode);
    switch (notice.kind) {
      case 'incorrect':
        message = { tone: 'warn', text: `${wrong} Inténtalo de nuevo.` };
        break;
      case 'attempts-left':
        message = {
          tone: 'warn',
          text:
            notice.attempts === 1
              ? `${wrong} Te queda 1 intento antes de una pausa.`
              : `${wrong} Te quedan ${notice.attempts} intentos antes de una pausa.`,
        };
        break;
      case 'wait':
        message = { tone: 'warn', text: `${wrong} Espera ${formatRemaining(notice.remainingMs)} para intentar de nuevo.` };
        break;
      case 'retry-ready':
        message = { tone: 'info', text: 'Ya puedes intentar de nuevo.' };
        break;
      case 'none':
        break;
    }
  }
  if (message === null && (snapshot.lockReason === 'idle' || snapshot.lockReason === 'hidden')) {
    message = { tone: 'info', text: 'Volvimos a pedir tu PIN para cuidar tus datos.' };
  }
  return { inputDisabled: paused || checking, paused, checking, countdown, message };
}

/** Mensaje inmediato tras tocar Entrar, cuando el CORE no lo refleja en `lockout`. */
export function unlockResultMessage(result: UnlockResult): Message | null {
  switch (result.status) {
    case 'invalid-format':
      return { tone: 'warn', text: 'Escribe al menos 4 dígitos.' };
    case 'unavailable':
      return {
        tone: 'warn',
        text: 'No pudimos revisar tu PIN. Cierra la app y ábrela otra vez. Las guías y las líneas de ayuda funcionan igual.',
      };
    default:
      // incorrect y paused se muestran desde `lockout`; unlocked, cancelled y busy no llevan aviso.
      return null;
  }
}

const PIN_REJECTIONS: Readonly<Record<SecretRejection, string>> = {
  'too-short': 'Escribe al menos 4 dígitos.',
  'too-long': 'Usa como máximo 6 dígitos.',
  invalid: 'Usa solo números, de 4 a 6 dígitos.',
  weak: 'Ese PIN es muy fácil de adivinar. Elige otro.',
  mismatch: 'No coinciden. Vuelve a escribir tu PIN.',
};

const PASSPHRASE_REJECTIONS: Readonly<Record<SecretRejection, string>> = {
  'too-short': 'Tu frase es muy corta. Usa al menos 14 caracteres.',
  'too-long': 'Tu frase es muy larga. Usa como máximo 256 caracteres.',
  invalid: 'Tu frase tiene caracteres que no se pueden usar. Revísala.',
  weak: 'Tu frase es muy fácil de adivinar. Usa palabras distintas.',
  mismatch: 'Las frases no coinciden. Revísalas.',
};

export function rejectionMessage(mode: 'pin' | 'passphrase', reason: SecretRejection): string {
  return (mode === 'pin' ? PIN_REJECTIONS : PASSPHRASE_REJECTIONS)[reason];
}

export type CreateOutcome =
  | { kind: 'done' }
  | { kind: 'exists' }
  | { kind: 'cancelled' }
  | { kind: 'rejected'; text: string }
  | { kind: 'error'; text: string };

/** Resultado del alta para la pantalla "Crear PIN" (§10.4). */
export function createOutcome(mode: 'pin' | 'passphrase', result: CreateResult): CreateOutcome {
  switch (result.status) {
    case 'created':
      return { kind: 'done' };
    case 'exists':
      return { kind: 'exists' };
    case 'cancelled':
    case 'busy':
      return { kind: 'cancelled' };
    case 'rejected':
      return { kind: 'rejected', text: rejectionMessage(mode, result.reason) };
    case 'unsupported':
      return {
        kind: 'error',
        text: 'Este navegador no puede proteger tus datos. Prueba con Chrome o Safari actualizados. Las guías y las líneas de ayuda funcionan igual.',
      };
    case 'failed':
      return {
        kind: 'error',
        text: 'No pudimos crear tu PIN. Intenta otra vez. Las guías y las líneas de ayuda funcionan igual.',
      };
  }
}
