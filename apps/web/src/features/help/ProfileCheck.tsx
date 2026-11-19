/**
 * Revisar un perfil sospechoso (`/#/a7`, RF-23). Pública, sin PIN y sin conexión.
 * AC-4.4: las respuestas viven solo en el estado de esta pantalla. No se guardan en ningún lado
 * y se olvidan al salir (la pantalla se desmonta).
 */
import { useEffect, useId, useRef, useState } from 'react';
import {
  evaluateProfile,
  PROFILE_DISCLAIMER,
  PROFILE_SIGNALS,
  type Answer,
  type ProfileResult,
} from '../../content/profile-check';
import { navigator } from '../../services/navigation';
import { Screen } from '../../ui/Screen';

const CHOICES: ReadonlyArray<{ value: Answer; label: string }> = [
  { value: 'yes', label: 'Sí' },
  { value: 'no', label: 'No' },
  { value: 'unknown', label: 'No sé' },
];

export function ProfileCheck() {
  const ids = useId();
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [result, setResult] = useState<ProfileResult | null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (result !== null) {
      window.scrollTo(0, 0);
      resultHeading.current?.focus({ preventScroll: true });
    }
  }, [result]);

  if (result !== null) {
    return (
      <Screen heading="Revisar un perfil sospechoso" documentTitle="Guía">
        <h2 className="section-title" ref={resultHeading} tabIndex={-1}>
          {result.title}
        </h2>
        <p className={result.level === 'many' ? 'notice notice--warn' : 'notice notice--info'}>{result.summary}</p>
        <p>{PROFILE_DISCLAIMER}</p>
        <h3>Qué puedes hacer</h3>
        <ul className="plain-list">
          {result.recommendations.map((text) => (
            <li key={text}>{text}</li>
          ))}
        </ul>
        <div className="stack">
          <button type="button" className="btn btn--primary" onClick={() => navigator.go('/a2/2')}>
            Qué hacer ante un perfil falso
          </button>
          <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/a6')}>
            Cómo denunciar
          </button>
          <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/a4')}>
            Llamar a una línea de ayuda
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => {
              setAnswers({});
              setResult(null);
            }}
          >
            Revisar otro perfil
          </button>
        </div>
        <p className="small">Tus respuestas no se guardan.</p>
      </Screen>
    );
  }

  return (
    <Screen heading="Revisar un perfil sospechoso" documentTitle="Guía">
      <p className="lead">Responde con lo que sabes del perfil. Si no lo sabes, elige «No sé».</p>
      <p className="notice notice--info">Tus respuestas no se guardan ni se envían. Se borran al salir.</p>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setResult(evaluateProfile(answers));
        }}
      >
        {PROFILE_SIGNALS.map((signal, index) => (
          <fieldset className="fieldset" key={signal.key}>
            <legend className="field__label">
              {index + 1}. {signal.text}
            </legend>
            {CHOICES.map((choice) => (
              <label className="check option" key={choice.value}>
                <input
                  type="radio"
                  name={`${ids}-${signal.key}`}
                  // Sin autocompletar: el navegador no debe recordar estas respuestas.
                  autoComplete="off"
                  checked={answers[signal.key] === choice.value}
                  onChange={() => setAnswers((current) => ({ ...current, [signal.key]: choice.value }))}
                />
                <span className="option__label">{choice.label}</span>
              </label>
            ))}
          </fieldset>
        ))}
        <p className="small">Las preguntas que no respondas cuentan como «No sé».</p>
        <button type="submit" className="btn btn--primary">
          Ver resultado
        </button>
      </form>
      <p className="small">Es una orientación, no una certeza. Borrador: falta la revisión de una persona.</p>
    </Screen>
  );
}
