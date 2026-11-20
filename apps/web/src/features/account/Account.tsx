/**
 * Cuenta opcional (`/#/c2`, RF-29 a RF-32, Fase 6). Sin PIN: no abre ningún registro del caso.
 *
 * - Crear cuenta o iniciar sesión (correo y contraseña). Avisa antes: sin correo de recuperación,
 *   olvidar la contraseña es perder el respaldo (decisión D-14).
 * - Guardar el progreso, las monedas y los formatos en la cuenta (RF-31).
 * - Cerrar sesión: no borra nada de este dispositivo.
 * - Eliminar la cuenta en dos pasos (RF-32). Los datos de este dispositivo no se tocan.
 */
import { useEffect, useId, useState, type FormEvent } from 'react';
import {
  confirmDeletion,
  login,
  logout,
  register,
  restoreSession,
  saveBackup,
  startDeletion,
  useAccount,
  type AccountResult,
} from '../../services/account';
import { restoreFromAccount } from '../../services/restore';
import { Screen } from '../../ui/Screen';

type Tone = 'info' | 'warn';
type Notice = { tone: Tone; text: string } | null;
const DELETE_PHRASE = 'ELIMINAR MI CUENTA';

function failureNotice<T>(result: AccountResult<T>): Notice {
  return result.ok ? null : { tone: 'warn', text: result.message };
}

export function Account() {
  const ids = useId();
  const account = useAccount();
  const [mode, setMode] = useState<'create' | 'login'>('create');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [challenge, setChallenge] = useState<{ id: string } | null>(null);
  const [phrase, setPhrase] = useState('');

  useEffect(() => {
    void restoreSession();
  }, []);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    const result = mode === 'create' ? await register(email.trim(), password) : await login(email.trim(), password);
    setBusy(false);
    if (result.ok) {
      setPassword('');
      setNotice({ tone: 'info', text: mode === 'create' ? 'Tu cuenta fue creada. Ya puedes guardar tu progreso.' : 'Sesión iniciada.' });
    } else {
      setNotice(failureNotice(result));
    }
  }

  async function save() {
    setBusy(true);
    setNotice(null);
    const result = await saveBackup();
    setBusy(false);
    if (result.ok) {
      const rejected = result.data.rejected > 0 ? ` ${result.data.rejected} movimiento(s) no cumplían las reglas y no se guardaron.` : '';
      setNotice({ tone: 'info', text: `Progreso guardado. Tienes ${result.data.balance} monedas en tu cuenta.${rejected}` });
    } else {
      setNotice(failureNotice(result));
    }
  }

  async function restore() {
    setBusy(true);
    setNotice(null);
    const result = await restoreFromAccount();
    setBusy(false);
    if (result.ok) {
      const { coinsAdded, lessonsUpdated, resultsAdded } = result.data;
      setNotice({
        tone: 'info',
        text:
          coinsAdded + lessonsUpdated + resultsAdded === 0
            ? 'Este dispositivo ya tiene todo lo del respaldo.'
            : `Restaurado: ${coinsAdded} movimiento(s) de monedas, ${lessonsUpdated} lección(es) y ${resultsAdded} evaluación(es). Nada de este dispositivo se borró.`,
      });
    } else {
      setNotice(failureNotice(result));
    }
  }

  async function signOut() {
    setBusy(true);
    await logout();
    setBusy(false);
    setNotice({ tone: 'info', text: 'Cerraste sesión. Tus datos de este dispositivo siguen aquí.' });
  }

  async function askDeletion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setNotice(null);
    const result = await startDeletion(deletePassword);
    setBusy(false);
    if (result.ok) {
      setChallenge({ id: result.data.challenge_id });
      setNotice({ tone: 'warn', text: 'Revisa lo que se borrará y escribe la frase para confirmar.' });
    } else {
      setNotice(failureNotice(result));
    }
  }

  async function confirmDelete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (challenge === null || phrase !== DELETE_PHRASE) return;
    setBusy(true);
    const result = await confirmDeletion(challenge.id, phrase);
    setBusy(false);
    if (result.ok) {
      setChallenge(null);
      setPhrase('');
      setDeletePassword('');
      setNotice({ tone: 'info', text: 'Tu cuenta y su respaldo se borraron del servidor. Tus datos de este dispositivo siguen aquí.' });
    } else {
      setNotice(failureNotice(result));
    }
  }

  return (
    <Screen heading="Mi cuenta" documentTitle="Mi cuenta">
      {!account.ready ? (
        <p role="status">Revisando tu sesión…</p>
      ) : account.user === null ? (
        <>
          <p>
            Crear una cuenta es opcional. Sirve para guardar tu progreso, tus monedas y tus formatos, y recuperarlos en otro
            dispositivo. La ayuda y tus registros nunca necesitan cuenta.
          </p>
          <p className="notice notice--warn">
            No hay correo de recuperación. Si olvidas la contraseña, no podremos recuperar tu respaldo.
          </p>
          <div className="btn-row">
            <button type="button" className="btn btn--secondary" aria-pressed={mode === 'create'} onClick={() => setMode('create')}>
              Crear cuenta
            </button>
            <button type="button" className="btn btn--secondary" aria-pressed={mode === 'login'} onClick={() => setMode('login')}>
              Ya tengo cuenta
            </button>
          </div>
          <form className="fieldset" onSubmit={(event) => void submitAuth(event)}>
            <div className="field">
              <label className="field__label" htmlFor={`${ids}-email`}>Correo</label>
              <input
                id={`${ids}-email`}
                className="field__input"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="field">
              <label className="field__label" htmlFor={`${ids}-password`}>Contraseña</label>
              <p className="field__hint" id={`${ids}-password-hint`}>
                Entre 10 y 128 caracteres.
              </p>
              <input
                id={`${ids}-password`}
                className="field__input"
                type="password"
                autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                aria-describedby={`${ids}-password-hint`}
                minLength={mode === 'create' ? 10 : undefined}
                maxLength={128}
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            <button type="submit" className="btn btn--primary" disabled={busy}>
              {mode === 'create' ? 'Crear cuenta' : 'Iniciar sesión'}
            </button>
          </form>
        </>
      ) : (
        <>
          <p>
            Sesión iniciada como <strong>{account.user.email}</strong>.
          </p>
          <h2 className="section-title">Respaldo</h2>
          <p>
            Se guarda tu progreso de la Academia, tus monedas y los formatos que desbloqueaste. No se guardan incidentes,
            evidencias, expedientes ni contactos: esos quedan solo en este dispositivo.
          </p>
          <div className="btn-row">
            <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void save()}>
              Guardar mi progreso ahora
            </button>
            <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void restore()}>
              Restaurar mi respaldo aquí
            </button>
          </div>
          <p className="field__hint">
            Restaurar agrega lo que este dispositivo no tiene. No borra nada de aquí.
          </p>
          <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void signOut()}>
            Cerrar sesión
          </button>

          <h2 className="section-title">Eliminar mi cuenta</h2>
          <p>
            Borra tu cuenta y tu respaldo del servidor. No se puede deshacer. Los datos de este dispositivo no se borran.
          </p>
          {challenge === null ? (
            <form className="fieldset" onSubmit={(event) => void askDeletion(event)}>
              <div className="field">
                <label className="field__label" htmlFor={`${ids}-delete-password`}>Escribe tu contraseña para continuar</label>
                <input
                  id={`${ids}-delete-password`}
                  className="field__input"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={deletePassword}
                  onChange={(event) => setDeletePassword(event.target.value)}
                />
              </div>
              <button type="submit" className="btn btn--secondary" disabled={busy}>
                Quiero eliminar mi cuenta
              </button>
            </form>
          ) : (
            <form className="fieldset" onSubmit={(event) => void confirmDelete(event)}>
              <div className="field">
                <label className="field__label" htmlFor={`${ids}-phrase`}>
                  Para confirmar, escribe exactamente: {DELETE_PHRASE}
                </label>
                <input
                  id={`${ids}-phrase`}
                  className="field__input"
                  autoComplete="off"
                  value={phrase}
                  onChange={(event) => setPhrase(event.target.value)}
                />
              </div>
              <button type="submit" className="btn btn--primary" disabled={busy || phrase !== DELETE_PHRASE}>
                Eliminar definitivamente
              </button>
            </form>
          )}
        </>
      )}

      {notice !== null && (
        <p className={`notice notice--${notice.tone}`} role="status">
          {notice.text}
        </p>
      )}
      <p className="lead small">La ayuda, las guías y el registro de incidentes funcionan igual con o sin cuenta.</p>
    </Screen>
  );
}
