/**
 * Cuenta opcional (RF-29 a RF-32, Fase 6). Solo viaja el progreso, las monedas y los formatos
 * desbloqueados: incidentes, evidencias, expedientes y contactos NUNCA salen del dispositivo.
 *
 * - El token de acceso vive solo en memoria (`openapi.yaml`). El de renovar está en una cookie
 *   HttpOnly que el JavaScript no puede leer; por eso al abrir la pantalla se intenta renovar.
 * - Sin red o con el servidor caído, la app sigue igual: esta pantalla lo dice (RNF-7).
 */
import { useSyncExternalStore } from 'react';
import { academyStore } from './academy';
import { coinsStore } from './coins';

export interface AccountUser {
  readonly id: string;
  readonly email: string;
  readonly created_at: string;
}

interface SessionBody {
  access_token: string;
  user: AccountUser;
  message?: string;
}

export type AccountResult<T> = { ok: true; data: T } | { ok: false; status: number; code: string; message: string };

export interface AccountState {
  readonly user: AccountUser | null;
  /** `false` hasta intentar renovar la sesión al abrir la pantalla. */
  readonly ready: boolean;
}

const OFFLINE = 'Sin conexión. Tu progreso sigue guardado en este dispositivo.';
const GENERIC = 'Algo salió mal del lado del servidor. Intenta de nuevo más tarde.';
const MESSAGES: Readonly<Record<string, string>> = {
  'invalid-credentials': 'Correo o contraseña incorrectos.',
  'email-unavailable': 'Ese correo ya tiene una cuenta. Inicia sesión o usa otro correo.',
  'rate-limited': 'Hiciste demasiados intentos. Espera unos minutos.',
  'auth-unavailable': 'Las cuentas no están disponibles ahora. La ayuda sigue funcionando sin cuenta.',
  unprocessable: 'Revisa los datos: el correo debe ser válido y la contraseña tener entre 10 y 128 caracteres.',
  'reauthentication-failed': 'La contraseña no coincide. No se borró nada.',
  'challenge-expired': 'La confirmación caducó. Vuelve a empezar.',
};

let token: string | null = null;
let state: AccountState = { user: null, ready: false };
const listeners = new Set<() => void>();

function publish(next: AccountState): void {
  state = next;
  for (const listener of listeners) listener();
}

function setSession(body: SessionBody): void {
  token = body.access_token;
  publish({ user: body.user, ready: true });
}

function clearSession(): void {
  token = null;
  publish({ user: null, ready: true });
}

/** Llamada HTTP con mensajes en español. Nunca registra ni muestra el cuerpo de la respuesta. */
async function call<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown; bearer?: boolean; csrf?: boolean; } = {},
): Promise<AccountResult<T>> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) headers['content-type'] = 'application/json';
  if (options.bearer === true && token !== null) headers.authorization = `Bearer ${token}`;
  try {
    if (options.csrf === true) {
      const csrf = await fetch('/v1/auth/csrf', { credentials: 'same-origin', cache: 'no-store' });
      if (!csrf.ok) return { ok: false, status: csrf.status, code: 'csrf', message: GENERIC };
      headers['x-csrf-token'] = ((await csrf.json()) as { csrf_token: string }).csrf_token;
    }
    const res = await fetch(path, {
      method: options.method ?? 'GET',
      headers,
      ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const text = await res.text();
    const data: unknown = text === '' ? null : JSON.parse(text);
    if (res.ok) return { ok: true, data: data as T };
    const problem = (data ?? {}) as { code?: string; detail?: string };
    const code = problem.code ?? 'error';
    return { ok: false, status: res.status, code, message: MESSAGES[code] ?? problem.detail ?? GENERIC };
  } catch {
    return { ok: false, status: 0, code: 'network', message: OFFLINE };
  }
}

/** Llamada con sesión: si el token venció, renueva una vez y reintenta. */
async function authed<T>(path: string, options: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<AccountResult<T>> {
  let result = await call<T>(path, { ...options, bearer: true });
  if (!result.ok && result.status === 401 && (await renew())) {
    result = await call<T>(path, { ...options, bearer: true });
  }
  return result;
}

/** Pide un token nuevo con la cookie de renovación. `true` si la sesión sigue viva. */
async function renew(): Promise<boolean> {
  const result = await call<SessionBody>('/v1/auth/refresh', { method: 'POST', csrf: true });
  if (result.ok) {
    setSession(result.data);
    return true;
  }
  if (result.status === 401) clearSession();
  return false;
}

export async function restoreSession(): Promise<void> {
  if (state.ready) return;
  if (!(await renew())) publish({ user: null, ready: true });
}

export async function register(email: string, password: string): Promise<AccountResult<SessionBody>> {
  const result = await call<SessionBody>('/v1/auth/register', { method: 'POST', body: { email, password }, csrf: false });
  if (result.ok) setSession(result.data);
  return result;
}

export async function login(email: string, password: string): Promise<AccountResult<SessionBody>> {
  const result = await call<SessionBody>('/v1/auth/login', { method: 'POST', body: { email, password } });
  if (result.ok) setSession(result.data);
  return result;
}

/** Cierra la sesión aquí. El progreso local no se toca. */
export async function logout(): Promise<void> {
  await call<null>('/v1/auth/logout', { method: 'POST', csrf: true });
  clearSession();
}

/** Lo que este dispositivo manda al respaldo. Solo progreso, monedas y formatos desbloqueados. */
async function deviceSnapshot() {
  const [ledger, unlocked, progress, results] = await Promise.all([
    coinsStore.list(),
    coinsStore.listUnlocked(),
    academyStore.listProgress(),
    academyStore.listQuizResults(),
  ]);
  return {
    client_schema_version: 1,
    snapshot: {
      ledger: ledger.map((entry) => ({
        entry_id: entry.entryId,
        kind: entry.kind,
        amount: entry.amount,
        ref_key: entry.refKey,
        occurred_on: entry.occurredOn,
      })),
      lesson_progress: progress.map((lesson) => ({
        lesson_key: lesson.lessonKey,
        sections_read: lesson.sectionsRead,
        completed: lesson.completed,
      })),
      quiz_results: results.map((result) => ({
        module_key: result.moduleKey,
        best_correct: result.bestCorrect,
        best_total: result.bestTotal,
        attempts: result.attempts,
        passed: result.passed,
      })),
      unlocked_formats: unlocked.map((format) => ({ format_key: format.formatKey, ledger_entry_id: format.ledgerEntryId })),
    },
  };
}

export interface MergeOutcome {
  readonly balance: number;
  readonly accepted: number;
  readonly rejected: number;
}

/** Respalda (fusiona) el progreso del dispositivo en la cuenta. */
export async function saveBackup(): Promise<AccountResult<MergeOutcome>> {
  let body: Awaited<ReturnType<typeof deviceSnapshot>>;
  try {
    body = await deviceSnapshot();
  } catch {
    return { ok: false, status: 0, code: 'local', message: 'No se pudo leer el progreso de este dispositivo.' };
  }
  const result = await authed<{ state: { balance: number }; report: { ledger_accepted: number; ledger_rejected: unknown[] } }>(
    '/v1/me/backup/merge',
    { method: 'POST', body },
  );
  if (!result.ok) return result;
  return {
    ok: true,
    data: {
      balance: result.data.state.balance,
      accepted: result.data.report.ledger_accepted,
      rejected: result.data.report.ledger_rejected.length,
    },
  };
}

/** Primer paso para eliminar la cuenta: reingresa la contraseña y recibe la frase exacta. */
export function startDeletion(password: string) {
  return authed<{ challenge_id: string; confirmation_phrase: string; warnings: string[] }>('/v1/me/deletion-challenges', {
    method: 'POST',
    body: { password, acknowledge_irreversible: true },
  });
}

/** Segundo paso: borra la cuenta del servidor. Los datos de este dispositivo no se tocan. */
export async function confirmDeletion(challengeId: string, phrase: string): Promise<AccountResult<null>> {
  const result = await authed<null>(`/v1/me/deletion-challenges/${challengeId}/confirm`, {
    method: 'POST',
    body: { confirmation_phrase: phrase },
  });
  if (result.ok) clearSession();
  return result;
}

/** Lo que la cuenta tiene guardado (RF-31). Solo progreso, monedas y formatos. */
export interface ServerBackup {
  readonly revision: number;
  readonly balance: number;
  readonly snapshot: {
    readonly ledger: ReadonlyArray<{ entry_id: string; kind: string; amount: number; ref_key: string; occurred_on: string }>;
    readonly lesson_progress: ReadonlyArray<{ lesson_key: string; sections_read: string[]; completed: boolean }>;
    readonly quiz_results: ReadonlyArray<{ module_key: string; best_correct: number; best_total: number; passed: boolean; attempts: number }>;
    readonly unlocked_formats: ReadonlyArray<{ format_key: string; ledger_entry_id: string }>;
  };
}

export function fetchBackup(): Promise<AccountResult<ServerBackup>> {
  return authed<ServerBackup>('/v1/me/backup');
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useAccount(): AccountState {
  return useSyncExternalStore(subscribe, () => state);
}
