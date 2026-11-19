/**
 * Revisar un enlace (`/#/a8`, RF-24). Pública, sin PIN. Necesita internet: el enlace se consulta
 * en Google Safe Browsing a través del servidor (AC-4.11 lo avisa ANTES de enviar).
 *
 * - 3 estados (AC-4.5): sin amenazas conocidas (con el aviso de que no garantiza nada), amenaza
 *   detectada o "no pudimos verificar". Un error nunca se muestra como seguro (AC-4.7).
 * - El enlace vive solo en el estado de esta pantalla: no va en la URL ni se guarda, y se olvida
 *   al salir. Se muestra como texto, nunca como enlace que se pueda abrir.
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { checkLink, LINK_DISCLAIMERS, THREAT_TYPE_LABELS, type LinkCheckOutcome } from '../../services/link-check';
import { navigator as appNavigator } from '../../services/navigation';
import { Screen } from '../../ui/Screen';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

type Shown = Exclude<LinkCheckOutcome, { kind: 'invalid' }>;

function Result({ outcome }: { readonly outcome: Shown }) {
  switch (outcome.kind) {
    case 'no_known_threats':
      return (
        <>
          <p className="notice notice--success">Sin amenazas conocidas</p>
          <p>{LINK_DISCLAIMERS.noThreats}</p>
          <p className="small">
            Enlace revisado: <span className="evidence-list__url">{outcome.normalizedUrl}</span>
          </p>
          <p className="small">Revisado con {outcome.provider}.</p>
        </>
      );
    case 'threat_detected':
      return (
        <>
          <p className="notice notice--warn">Amenaza detectada</p>
          <ul className="plain-list">
            {outcome.threats.map((type) => (
              <li key={type}>{THREAT_TYPE_LABELS[type]}</li>
            ))}
          </ul>
          <p>{LINK_DISCLAIMERS.threat}</p>
          <p>Si ya lo abriste, no escribas contraseñas ni datos. Cambia tus contraseñas desde otro lugar si las escribiste.</p>
          <p className="small">
            Enlace revisado: <span className="evidence-list__url">{outcome.normalizedUrl}</span>
          </p>
          <p className="small">Revisado con {outcome.provider}.</p>
        </>
      );
    case 'rate_limited':
      return (
        <>
          <p className="notice notice--info">Revisaste muchos enlaces seguidos.</p>
          <p>Espera {outcome.retryAfterSeconds} segundos y vuelve a intentarlo.</p>
          <p>{LINK_DISCLAIMERS.error}</p>
        </>
      );
    case 'offline':
      return (
        <>
          <p className="notice notice--info">Sin internet no se puede revisar el enlace.</p>
          <p>{LINK_DISCLAIMERS.error}</p>
        </>
      );
    case 'error':
      return (
        <>
          <p className="notice notice--warn">No pudimos verificar este enlace</p>
          <p>{LINK_DISCLAIMERS.error}</p>
        </>
      );
  }
}

export function LinkCheck() {
  const ids = useId();
  const online = useSyncExternalStore(subscribe, () => window.navigator.onLine);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Shown | null>(null);
  const resultHeading = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (outcome !== null) resultHeading.current?.focus();
  }, [outcome]);

  // Después de pintar: mientras se revisa, el campo está deshabilitado y no puede recibir el foco.
  useEffect(() => {
    if (fieldError !== null && !busy) input.current?.focus();
  }, [fieldError, busy]);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setFieldError(null);
    setOutcome(null);
    const result = await checkLink(link);
    if (!alive.current) return;
    setBusy(false);
    if (result.kind === 'invalid') {
      setFieldError(result.detail);
    } else {
      setOutcome(result);
    }
  };

  const inputId = `${ids}-link`;
  const errorId = `${ids}-error`;
  const hintId = `${ids}-hint`;

  return (
    <Screen heading="Revisar un enlace" documentTitle="Guía">
      <p className="lead">Antes de abrir un enlace que te mandaron, revisa si es un sitio peligroso conocido.</p>
      <p className="notice notice--info">
        Para revisarlo, el enlace se envía a nuestro servidor y de ahí a Google Safe Browsing. No se guarda en este
        teléfono ni en el servidor. Necesitas internet.
      </p>

      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="field">
          <label className="field__label" htmlFor={inputId}>
            Enlace
          </label>
          <input
            ref={input}
            id={inputId}
            className="field__input"
            type="url"
            inputMode="url"
            autoComplete="off"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={4096}
            placeholder="https://"
            value={link}
            disabled={busy}
            aria-invalid={fieldError !== null}
            aria-describedby={fieldError === null ? hintId : `${errorId} ${hintId}`}
            onChange={(event) => setLink(event.target.value)}
          />
          {fieldError !== null && (
            <p className="field__error" id={errorId} role="alert">
              {fieldError}
            </p>
          )}
          <p className="field__hint" id={hintId}>
            Cópialo del mensaje sin abrirlo: mantén presionado el enlace y elige copiar.
          </p>
        </div>
        <button type="submit" className="btn btn--primary" disabled={busy || !online}>
          {busy ? 'Revisando…' : 'Revisar enlace'}
        </button>
        {!online && <p className="small">Sin internet no se puede revisar. Las guías siguen disponibles.</p>}
      </form>

      {busy && (
        <p className="small" role="status">
          Revisando el enlace…
        </p>
      )}

      {outcome !== null && (
        <section className="stack" aria-labelledby={`${ids}-result`}>
          <h2 className="section-title" id={`${ids}-result`} ref={resultHeading} tabIndex={-1}>
            Resultado
          </h2>
          <Result outcome={outcome} />
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => {
              setLink('');
              setOutcome(null);
              input.current?.focus();
            }}
          >
            Revisar otro enlace
          </button>
          <button type="button" className="btn btn--secondary" onClick={() => appNavigator.go('/a2/2')}>
            Qué hacer ante un perfil falso
          </button>
        </section>
      )}

      <p className="small">
        Ningún revisor detecta todos los sitios peligrosos. Es una ayuda, no una garantía.
      </p>
    </Screen>
  );
}
