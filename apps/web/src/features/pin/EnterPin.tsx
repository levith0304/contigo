/**
 * Ingresar PIN (`/#/p2`, RF-16, D-02; fase-1-pantallas §11). Todo el estado de intentos y
 * pausas viene del CORE (`useAccess().lockout`, que el controlador publica cada segundo).
 * "Olvidé mi PIN" lleva a `/#/p3`: no hay recuperación (D-03); se puede borrar todo y empezar
 * de nuevo (RF-18, decisión del responsable de la Fase 2).
 */
import { useCallback, useEffect, useState } from 'react';
import { accessActions, useAccess } from '../../services/access';
import { navigator } from '../../services/navigation';
import { Screen } from '../../ui/Screen';
import { accessTarget } from '../privacy/access-target';
import { Keypad, PIN_MAX_DIGITS } from './Keypad';
import { enterModel, unlockResultMessage, type Message } from './pin-model';

function Notice({ message, live }: { readonly message: Message; readonly live: 'alert' | 'status' }) {
  return (
    <p className={`notice notice--${message.tone}`} role={live}>
      {message.text}
    </p>
  );
}

export function EnterPin() {
  const snapshot = useAccess();
  const model = enterModel(snapshot);
  const [value, setValue] = useState('');
  const [local, setLocal] = useState<Message | null>(null);
  const passphrase = snapshot.mode === 'passphrase';

  useEffect(() => {
    if (snapshot.phase === 'no-credential') navigator.go('/p1', { replace: true });
    else if (snapshot.phase === 'unlocked') navigator.go(accessTarget(), { replace: true });
  }, [snapshot.phase]);

  // Una pausa nueva o terminada borra lo escrito (§11.5).
  useEffect(() => {
    setValue('');
  }, [model.paused]);

  const onDigit = useCallback((digit: string) => {
    setLocal(null);
    setValue((current) => (current.length >= PIN_MAX_DIGITS ? current : current + digit));
  }, []);
  const onDelete = useCallback(() => setValue((current) => current.slice(0, -1)), []);
  const submit = useCallback(async () => {
    const attempt = value;
    setValue('');
    const result = await accessActions.unlock(attempt);
    setLocal(unlockResultMessage(result));
  }, [value]);

  const message = local ?? model.message;
  const heading = passphrase ? 'Ingresa tu frase de paso' : 'Ingresa tu PIN';

  return (
    <Screen heading={heading} documentTitle="Acceso">
      <div className="pin-message">{message !== null && <Notice message={message} live={message.tone === 'warn' ? 'alert' : 'status'} />}</div>

      {model.countdown !== null && (
        <p className="countdown" role="timer" aria-live="off">
          {model.countdown}
        </p>
      )}

      {model.checking && (
        <p className="lead" role="status">
          Revisando…
        </p>
      )}

      {passphrase ? (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label className="field">
            <span className="field__label">Tu frase de paso</span>
            <input
              className="field__input"
              type="password"
              value={value}
              disabled={model.inputDisabled}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(event) => setValue(event.target.value)}
            />
          </label>
          <button type="submit" className="btn btn--primary" disabled={model.inputDisabled}>
            Entrar
          </button>
        </form>
      ) : (
        <Keypad
          length={value.length}
          disabled={model.inputDisabled}
          submitLabel="Entrar"
          onDigit={onDigit}
          onDelete={onDelete}
          onSubmit={() => void submit()}
        />
      )}

      {model.paused && (
        <>
          <p className="lead">Mientras esperas, las guías y las líneas de ayuda siguen disponibles.</p>
          <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/')}>
            Ir al inicio
          </button>
        </>
      )}

      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/p3')}>
        {passphrase ? 'Olvidé mi frase de paso' : 'Olvidé mi PIN'}
      </button>
    </Screen>
  );
}
