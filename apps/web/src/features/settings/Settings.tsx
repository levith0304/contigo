/**
 * Ajustes (`/#/c1`, RF-15, D-05; ADR-004 §2 y §3). Pública: no pide PIN.
 *
 * - Elegir cómo se ve la app: Calculadora (por defecto) o el nombre original. Cambia al instante el
 *   manifiesto, el ícono de la pestaña, el color y la pantalla de salida. Los datos y el PIN son
 *   los mismos en los dos modos.
 * - Cómo instalarla: el nombre y el ícono instalados son los del modo vigente AL INSTALAR. Si ya
 *   está instalada, cambiar de modo no cambia el ícono: hay que quitarla e instalarla otra vez.
 * - Qué NO oculta el modo (ADR-004: no se promete lo que no se puede garantizar).
 */
import { useId, useState } from 'react';
import type { Appearance } from '../../appearance/appearance';
import {
  applyPreferences,
  preferenceStorage,
  readPreferences,
  writePreferences,
  type Preferences,
  type TextSize,
  type ThemeChoice,
} from '../../preferences/preferences';
import { currentAppearance, setAppearance } from '../../appearance/apply';
import { promptInstall, useInstallState } from '../../services/install';
import { Screen } from '../../ui/Screen';
import { PushNotices } from './PushNotices';

const OPTIONS: ReadonlyArray<{ mode: Appearance; label: string; detail: string; icon: string }> = [
  {
    mode: 'camouflaged',
    label: 'Calculadora (recomendado)',
    detail: 'Se llama "Calculadora" y usa un ícono de calculadora. Al tocar Salir, se ve una calculadora.',
    icon: '/icons/calc.svg',
  },
  {
    // Sin escribir la marca: en modo calculadora, ningún texto visible la menciona (ADR-004).
    mode: 'transparent',
    label: 'Nombre original',
    detail: 'Usa el nombre y el ícono originales de la app. Al tocar Salir, se ve "Sesión cerrada".',
    icon: '/icons/contigo.svg',
  },
];

const TEXT_OPTIONS: ReadonlyArray<{ value: TextSize; label: string }> = [
  { value: 'normal', label: 'Normal' },
  { value: 'large', label: 'Grande (125 %)' },
  { value: 'xlarge', label: 'Muy grande (150 %)' },
];

const THEME_OPTIONS: ReadonlyArray<{ value: ThemeChoice; label: string }> = [
  { value: 'system', label: 'Como mi teléfono' },
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Oscuro' },
];

export function Settings() {
  const ids = useId();
  const [prefs, setPrefs] = useState<Preferences>(() => readPreferences(preferenceStorage()));

  function changePrefs(next: Preferences): void {
    setPrefs(next);
    applyPreferences(document.documentElement, next);
    writePreferences(preferenceStorage(), next);
  }
  const [mode, setMode] = useState<Appearance>(() => currentAppearance());
  const [message, setMessage] = useState<{ tone: 'info' | 'warn'; text: string } | null>(null);
  const install = useInstallState();

  function choose(next: Appearance): void {
    if (next === mode) return;
    if (setAppearance(next)) {
      setMode(next);
      setMessage({
        tone: 'info',
        text:
          next === 'camouflaged'
            ? 'Listo. Ahora la app se ve como "Calculadora".'
            : 'Listo. Ahora la app usa su nombre original.',
      });
    } else {
      setMessage({ tone: 'warn', text: 'No se pudo guardar el cambio en este navegador. La app sigue como "Calculadora".' });
    }
  }

  return (
    <Screen heading="Ajustes" documentTitle="Ajustes">
      <fieldset className="fieldset" aria-describedby={`${ids}-shared`}>
        <legend className="section-title">Cómo se ve la app</legend>
        {OPTIONS.map((option) => (
          <label className="check option" key={option.mode}>
            <input
              type="radio"
              name={`${ids}-mode`}
              value={option.mode}
              checked={mode === option.mode}
              onChange={() => choose(option.mode)}
            />
            <img className="option__icon" src={option.icon} alt="" width={40} height={40} />
            <span>
              <span className="option__label">{option.label}</span>
              <span className="list__desc">{option.detail}</span>
            </span>
          </label>
        ))}
        <p className="field__hint" id={`${ids}-shared`}>
          Tus registros y tu PIN son los mismos en los dos modos.
        </p>
      </fieldset>
      {message !== null && (
        <p className={`notice notice--${message.tone}`} role="status">
          {message.text}
        </p>
      )}

      <h2 className="section-title">Accesibilidad</h2>
      <fieldset className="fieldset">
        <legend className="field__label">Tamaño del texto</legend>
        {TEXT_OPTIONS.map((option) => (
          <label className="check option" key={option.value}>
            <input
              type="radio"
              name={`${ids}-text`}
              value={option.value}
              checked={prefs.text === option.value}
              onChange={() => changePrefs({ ...prefs, text: option.value })}
            />
            <span className="option__label">{option.label}</span>
          </label>
        ))}
      </fieldset>
      <fieldset className="fieldset">
        <legend className="field__label">Tema</legend>
        {THEME_OPTIONS.map((option) => (
          <label className="check option" key={option.value}>
            <input
              type="radio"
              name={`${ids}-theme`}
              value={option.value}
              checked={prefs.theme === option.value}
              onChange={() => changePrefs({ ...prefs, theme: option.value })}
            />
            <span className="option__label">{option.label}</span>
          </label>
        ))}
      </fieldset>
      <p className="field__hint">Se guardan en este dispositivo.</p>

      <PushNotices />

      <h2 className="section-title">Ayuda</h2>
      <p>
        <a className="btn btn--secondary" href="#/h1">
          Preguntas frecuentes
        </a>
      </p>

      <h2 className="section-title">Cuenta (opcional)</h2>
      <p>Con una cuenta puedes respaldar tu progreso, tus monedas y tus formatos. No es necesaria para usar la app.</p>
      <p>
        <a className="btn btn--secondary" href="#/c2">
          Mi cuenta
        </a>
      </p>

      <h2 className="section-title">Instalar la app</h2>
      {install === 'installed' ? (
        <p className="notice notice--info">
          Estás usando la app instalada. Si cambias de modo, el ícono y el nombre de tu pantalla de inicio no cambian:
          quita la app e instálala otra vez desde el navegador.
        </p>
      ) : (
        <>
          <p>
            Instalarla protege mejor lo que guardas: algunos navegadores borran los datos de sitios que no se usan en
            varios días. Se instala con el nombre y el ícono del modo que elegiste arriba.
          </p>
          {install === 'can-prompt' && (
            <button type="button" className="btn btn--primary" onClick={() => void promptInstall()}>
              Instalar ahora
            </button>
          )}
          <h3 className="option__label">En Android (Chrome)</h3>
          <ol className="plain-list">
            <li>Toca el menú ⋮ arriba a la derecha.</li>
            <li>Elige "Instalar app" o "Agregar a la pantalla principal".</li>
          </ol>
          <h3 className="option__label">En iPhone (Safari)</h3>
          <ol className="plain-list">
            <li>Toca el botón Compartir (el cuadro con una flecha hacia arriba).</li>
            <li>Elige "Agregar a pantalla de inicio".</li>
            <li>Puedes cambiar el nombre antes de tocar "Agregar".</li>
          </ol>
          <p className="lead small">
            Si ya la instalaste con el otro modo, quita esa copia: si quedan las dos, verás dos íconos con los mismos
            datos.
          </p>
        </>
      )}

      <h2 className="section-title">Lo que el modo no oculta</h2>
      <ul className="plain-list">
        <li>La dirección del sitio y el historial del navegador.</li>
        <li>Lo que se ve dentro de la app cuando está abierta.</li>
        <li>La lista de apps recientes y los ajustes del teléfono pueden mostrar más información.</li>
      </ul>
    </Screen>
  );
}
