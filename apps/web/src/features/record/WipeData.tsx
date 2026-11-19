/**
 * Borrar mis datos (`/#/d4`, RF-18, D-09 modo A, AC-2.9).
 *
 * Ruta PÚBLICA por decisión del responsable (2026-11-17): se llega desde Mi expediente (con PIN)
 * y desde "Olvidé mi PIN" (sin PIN), para que quien olvidó el PIN pueda empezar de nuevo.
 * Riesgo aceptado: alguien con el teléfono en la mano puede borrar la evidencia. Mitigación: aviso
 * explícito y doble confirmación, la segunda escribiendo una palabra.
 *
 * Qué se borra y qué no: `services/wipe.ts` y `core/storage/wipe.ts`.
 */
import { useId, useState } from 'react';
import type { WipeResult } from '../../core/storage';
import { navigator } from '../../services/navigation';
import { wipeEverything } from '../../services/wipe';
import { Screen } from '../../ui/Screen';

export const CONFIRM_WORD = 'BORRAR';

type Step = 'explain' | 'confirm' | 'working' | 'done';

export function WipeData() {
  const ids = useId();
  const [step, setStep] = useState<Step>('explain');
  const [word, setWord] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WipeResult | null>(null);
  const matches = word.trim().toUpperCase() === CONFIRM_WORD;

  async function wipe(): Promise<void> {
    if (!matches) {
      setError(`Escribe ${CONFIRM_WORD} para confirmar.`);
      document.getElementById(`${ids}-word`)?.focus();
      return;
    }
    setStep('working');
    try {
      setResult(await wipeEverything());
    } catch {
      setResult({ cryptoErased: false, databaseDeleted: false, storageCleared: false, cachesDeleted: [], complete: false });
    }
    setStep('done');
  }

  if (step === 'done' && result !== null) {
    return (
      <Screen heading={result.complete ? 'Listo. Se borraron tus datos.' : 'No pudimos terminar de borrar'} documentTitle="Mis datos">
        {result.complete ? (
          <p className="notice notice--success" role="status">
            Se borró de este teléfono todo lo que guardaste en la app: registros, evidencias, tu PIN, tus preferencias, tu avance en Aprender y tus monedas.
          </p>
        ) : (
          <>
            <p className="notice notice--warn" role="alert">
              {result.cryptoErased
                ? 'Lo que guardaste ya no se puede abrir, pero quedaron restos que no pudimos borrar. Cierra las otras ventanas o pestañas de esta app y vuelve a intentarlo.'
                : 'No pudimos borrar tus datos. Cierra las otras ventanas o pestañas de esta app y vuelve a intentarlo.'}
            </p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => {
                setWord('');
                setResult(null);
                setStep('confirm');
              }}
            >
              Intentar otra vez
            </button>
          </>
        )}
        <p>Esto no se borra porque está fuera de la app:</p>
        <ul className="plain-list">
          <li>PDF que hayas exportado o compartido.</li>
          <li>Fotos y capturas que sigan en tu galería.</li>
          <li>El registro de llamadas y el historial del navegador.</li>
        </ul>
        <p className="lead small">Las guías y las líneas de ayuda siguen funcionando, también sin internet.</p>
        <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/', { replace: true })}>
          Ir al inicio
        </button>
      </Screen>
    );
  }

  if (step === 'confirm' || step === 'working') {
    return (
      <Screen heading="¿Seguro que quieres borrar todo?" documentTitle="Mis datos">
        <p className="notice notice--warn">No se puede deshacer. Nadie podrá recuperar lo que borres, ni tú ni nosotros.</p>
        <form
          className="stack"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void wipe();
          }}
        >
          <div className="field">
            <label className="field__label" htmlFor={`${ids}-word`}>
              Para confirmar, escribe {CONFIRM_WORD}
            </label>
            <input
              id={`${ids}-word`}
              className="field__input"
              type="text"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={word}
              disabled={step === 'working'}
              aria-invalid={error !== null}
              aria-describedby={error === null ? undefined : `${ids}-word-error`}
              onChange={(event) => {
                setWord(event.target.value);
                setError(null);
              }}
            />
            {error !== null && (
              <p className="field__error" id={`${ids}-word-error`}>
                {error}
              </p>
            )}
          </div>
          {step === 'working' && (
            <p className="lead" role="status">
              Borrando…
            </p>
          )}
          <button type="submit" className="btn btn--danger" disabled={step === 'working'}>
            Borrar todo
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            disabled={step === 'working'}
            onClick={() => navigator.back()}
          >
            Cancelar
          </button>
        </form>
      </Screen>
    );
  }

  return (
    <Screen heading="Borrar mis datos" documentTitle="Mis datos">
      <p className="notice notice--warn">
        Se borrará de este teléfono todo lo que guardaste en la app. No se puede deshacer.
      </p>
      <p>Se borra:</p>
      <ul className="plain-list">
        <li>Todos tus registros y sus evidencias.</li>
        <li>Tu PIN o frase de paso. Después podrás crear uno nuevo.</li>
        <li>Tus preferencias, como el modo de la app (vuelve a calculadora).</li>
        <li>Tu avance en Aprender: lecciones leídas y resultados de las evaluaciones.</li>
        <li>Tus monedas y los formatos que desbloqueaste.</li>
      </ul>
      <p>No se borra:</p>
      <ul className="plain-list">
        <li>PDF que hayas exportado o compartido, ni fotos que sigan en tu galería.</li>
        <li>Las guías y las líneas de ayuda: siguen funcionando, también sin internet.</li>
      </ul>
      <p className="lead">Si quieres conservar una copia, antes exporta un PDF desde Mi expediente (necesitas tu PIN).</p>
      <button type="button" className="btn btn--danger" onClick={() => setStep('confirm')}>
        Continuar
      </button>
      <button type="button" className="btn btn--secondary" onClick={() => navigator.back()}>
        Cancelar
      </button>
    </Screen>
  );
}
