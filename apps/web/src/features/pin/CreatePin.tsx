/**
 * Crear PIN (`/#/p1`, RF-16, D-02, D-03; fase-1-pantallas §10). Solo el alta inicial: no hay
 * cambio ni recuperación de PIN en este bloque. La validación es la de `core/crypto` y el alta
 * la hace `core/lock`; aquí solo se recoge lo escrito y se traduce el resultado.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { validateNewPassphrase, validateNewPin } from '../../core/crypto';
import { accessActions, useAccess } from '../../services/access';
import { navigator } from '../../services/navigation';
import { Screen } from '../../ui/Screen';
import { accessTarget } from '../privacy/access-target';
import { Keypad, PIN_MAX_DIGITS } from './Keypad';
import { createOutcome, rejectionMessage } from './pin-model';

type Step = 'notice' | 'pin' | 'confirm' | 'passphrase' | 'preparing' | 'done' | 'error';

const HEADINGS: Readonly<Record<Step, string>> = {
  notice: 'Crea tu PIN',
  pin: 'Escribe un PIN',
  confirm: 'Escríbelo otra vez',
  passphrase: 'Crea tu frase de paso',
  preparing: 'Preparando…',
  done: 'Listo. Ya tienes PIN.',
  error: 'No pudimos crear tu PIN',
};

export function CreatePin() {
  const { phase } = useAccess();
  const [step, setStep] = useState<Step>('notice');
  const [accepted, setAccepted] = useState(false);
  const [first, setFirst] = useState('');
  const [value, setValue] = useState('');
  const [phrase, setPhrase] = useState({ a: '', b: '', show: false });
  const [error, setError] = useState<string | null>(null);
  const checkbox = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Ya existe un PIN: se pide, no se crea otro (§2).
    if (phase === 'locked' && step !== 'preparing') navigator.go('/p2', { replace: true });
  }, [phase, step]);

  const onDigit = useCallback((digit: string) => {
    setValue((current) => (current.length >= PIN_MAX_DIGITS ? current : current + digit));
  }, []);
  const onDelete = useCallback(() => setValue((current) => current.slice(0, -1)), []);

  const start = (next: 'pin' | 'passphrase'): void => {
    if (!accepted) {
      setError('Marca la casilla para seguir.');
      checkbox.current?.focus();
      return;
    }
    setError(null);
    setStep(next);
  };

  const finish = async (mode: 'pin' | 'passphrase', secret: string, confirmation: string): Promise<void> => {
    setStep('preparing');
    const outcome = createOutcome(mode, await accessActions.createCredential({ secret: { mode, value: secret }, confirmation }));
    setFirst('');
    setValue('');
    setPhrase({ a: '', b: '', show: false });
    switch (outcome.kind) {
      case 'done':
        setStep('done');
        break;
      case 'exists':
        navigator.go('/p2', { replace: true });
        break;
      case 'cancelled':
        setStep(mode);
        break;
      case 'rejected':
        setError(outcome.text);
        setStep(mode);
        break;
      case 'error':
        setError(outcome.text);
        setStep('error');
        break;
    }
  };

  const submitPin = (): void => {
    if (step === 'pin') {
      const rejection = validateNewPin(value);
      if (rejection !== null) {
        setError(rejectionMessage('pin', rejection));
        if (rejection !== 'too-short') setValue('');
        return;
      }
      setError(null);
      setFirst(value);
      setValue('');
      setStep('confirm');
      return;
    }
    if (value !== first) {
      setError(rejectionMessage('pin', 'mismatch'));
      setFirst('');
      setValue('');
      setStep('pin');
      return;
    }
    void finish('pin', first, value);
  };

  const submitPhrase = (): void => {
    const rejection = validateNewPassphrase(phrase.a);
    if (rejection !== null) {
      setError(rejectionMessage('passphrase', rejection));
      return;
    }
    void finish('passphrase', phrase.a, phrase.b);
  };

  const warning = error !== null && (
    <p className="notice notice--warn" role="alert">
      {error}
    </p>
  );

  return (
    <Screen heading={HEADINGS[step]} documentTitle="Acceso">
      {step === 'notice' && (
        <>
          <p>Tu PIN protege tu expediente y tus contactos. Las guías y las líneas de ayuda nunca lo piden.</p>
          <p className="notice notice--warn">
            Si olvidas tu PIN, nadie puede recuperarlo: ni tú ni nosotros. Perderías lo que guardes aquí.
          </p>
          <p className="lead">Si borras los datos del navegador o desinstalas la app, también se borra lo que guardes.</p>
          <label className="check">
            <input
              ref={checkbox}
              type="checkbox"
              checked={accepted}
              aria-invalid={error !== null && !accepted}
              onChange={(event) => {
                setAccepted(event.target.checked);
                if (event.target.checked) setError(null);
              }}
            />
            <span>Entiendo que mi PIN no se puede recuperar.</span>
          </label>
          {warning}
          <button type="button" className="btn btn--primary" onClick={() => start('pin')}>
            Crear PIN
          </button>
          <button type="button" className="btn btn--secondary" onClick={() => start('passphrase')}>
            Prefiero usar una frase de paso
          </button>
        </>
      )}

      {(step === 'pin' || step === 'confirm') && (
        <>
          <p className="lead">
            {step === 'pin' ? 'De 4 a 6 dígitos. Si puedes, usa 6.' : 'Para confirmar que lo escribiste bien.'}
          </p>
          <div className="pin-message">{warning}</div>
          <Keypad
            length={value.length}
            disabled={false}
            submitLabel={step === 'pin' ? 'Seguir' : 'Guardar'}
            onDigit={onDigit}
            onDelete={onDelete}
            onSubmit={submitPin}
          />
        </>
      )}

      {step === 'passphrase' && (
        <form
          className="stack"
          onSubmit={(event) => {
            event.preventDefault();
            submitPhrase();
          }}
        >
          <p>
            Una frase larga es más difícil de adivinar, incluso si alguien copia los datos de tu teléfono. A cambio,
            toma más tiempo escribirla.
          </p>
          <p className="lead">Usa 5 palabras al azar, o al menos 14 caracteres. No uses canciones, nombres ni fechas.</p>
          {(['a', 'b'] as const).map((field) => (
            <label className="field" key={field}>
              <span className="field__label">{field === 'a' ? 'Tu frase de paso' : 'Escríbela otra vez'}</span>
              <input
                className="field__input"
                type={phrase.show ? 'text' : 'password'}
                value={phrase[field]}
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                onChange={(event) => setPhrase({ ...phrase, [field]: event.target.value })}
              />
            </label>
          ))}
          <button
            type="button"
            className="btn btn--secondary"
            aria-pressed={phrase.show}
            onClick={() => setPhrase({ ...phrase, show: !phrase.show })}
          >
            {phrase.show ? 'Ocultar' : 'Mostrar'}
          </button>
          {warning}
          <button type="submit" className="btn btn--primary">
            Guardar
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => {
              setError(null);
              setPhrase({ a: '', b: '', show: false });
              setStep('pin');
            }}
          >
            Prefiero usar un PIN
          </button>
        </form>
      )}

      {step === 'preparing' && (
        <p className="lead" role="status">
          Esto puede tardar unos segundos.
        </p>
      )}

      {step === 'done' && (
        <>
          <p>Guárdalo en tu memoria. No lo anotes donde otra persona pueda verlo.</p>
          <button type="button" className="btn btn--primary" onClick={() => navigator.go(accessTarget(), { replace: true })}>
            Continuar
          </button>
        </>
      )}

      {step === 'error' && (
        <>
          {warning}
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setError(null);
              setStep('pin');
            }}
          >
            Intentar otra vez
          </button>
          <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/')}>
            Ir al inicio
          </button>
        </>
      )}
    </Screen>
  );
}
