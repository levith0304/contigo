/**
 * Teclado numérico propio (fase-1-pantallas §11.1). Sin <input>: sin teclado predictivo ni
 * gestor de contraseñas (SEC-26). No autoenvía y no revela la longitud: solo muestra los puntos
 * ya escritos (contrato §7). Acepta también dígitos, Retroceso y Enter del teclado físico.
 */
import { useEffect } from 'react';

export const PIN_MAX_DIGITS = 6;

interface KeypadProps {
  readonly length: number;
  readonly disabled: boolean;
  readonly submitLabel: string;
  readonly onDigit: (digit: string) => void;
  readonly onDelete: () => void;
  readonly onSubmit: () => void;
}

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

export function Keypad({ length, disabled, submitLabel, onDigit, onDelete, onSubmit }: KeypadProps) {
  useEffect(() => {
    if (disabled) return undefined;
    const onKey = (event: KeyboardEvent): void => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (/^[0-9]$/.test(event.key)) onDigit(event.key);
      else if (event.key === 'Backspace') onDelete();
      else if (event.key === 'Enter') onSubmit();
      else return;
      event.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [disabled, onDigit, onDelete, onSubmit]);

  const key = (digit: string) => (
    <button
      key={digit}
      type="button"
      className="key"
      aria-label={digit}
      disabled={disabled}
      onClick={() => onDigit(digit)}
    >
      {digit}
    </button>
  );

  return (
    <div className="pin">
      <div className="pin__dots" aria-hidden="true">
        {Array.from({ length }, (_, i) => (
          <span className="pin__dot" key={i} />
        ))}
      </div>
      <p className="visually-hidden" role="status">
        {length === 1 ? '1 dígito escrito.' : `${length} dígitos escritos.`}
      </p>
      <div className="keypad" role="group" aria-label="Teclado del PIN">
        {DIGITS.map(key)}
        <button type="button" className="key key--text" aria-label="Borrar un dígito" disabled={disabled} onClick={onDelete}>
          Borrar
        </button>
        {key('0')}
        <button type="button" className="key key--submit" disabled={disabled} onClick={onSubmit}>
          {submitLabel}
        </button>
      </div>
    </div>
  );
}
