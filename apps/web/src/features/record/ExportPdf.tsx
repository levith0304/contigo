/**
 * Exportar PDF (`/#/d5`, RF-09, D-10, AC-2.7). Solo desbloqueado (`ProtectedGate`).
 *
 * - Se eligen los incidentes (todos marcados al entrar) y si se incluyen las imágenes.
 * - D-10: antes de crear el archivo se avisa que el PDF NO está cifrado y que no se puede
 *   reimportar. El botón dice "Entiendo".
 * - Se genera en el teléfono, sin red. El generador se carga solo aquí (`import()`).
 * - El archivo se ofrece con un enlace de descarga (`blob:`) que se revoca al salir o al bloquear.
 *   El nombre es neutro.
 */
import { useEffect, useId, useState } from 'react';
import type { Incident } from '../../core/records';
import { navigator } from '../../services/navigation';
import { toPdfJpeg } from '../../services/pdf-images';
import { createBlobUrl, releaseObjectUrl, vault } from '../../services/records';
import { Screen } from '../../ui/Screen';
import { formatIncidentTime } from '../help/incident-time';
import { evidenceCount, recordErrorMessage, toDateInput } from './text';

type State =
  | { status: 'loading' }
  | { status: 'choose'; incidents: Incident[] }
  | { status: 'working'; incidents: Incident[]; done: number; total: number }
  | { status: 'ready'; url: string; fileName: string; pages: number; count: number; imagesFailed: number }
  | { status: 'error'; message: string; incidents: Incident[] | null };

export function ExportPdf() {
  const ids = useId();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [includeImages, setIncludeImages] = useState(true);
  const [needSelection, setNeedSelection] = useState(false);
  const readyUrl = state.status === 'ready' ? state.url : null;

  useEffect(() => {
    // Precarga el generador al abrir la pantalla: así crear el PDF nunca espera a la red, aunque
    // el service worker aún no lo tenga (AC-2.7: se genera sin conexión).
    void import('../../core/export').catch(() => undefined);
    let active = true;
    vault
      .listIncidents()
      .then(({ incidents }) => {
        if (!active) return;
        setSelected(new Set(incidents.map((incident) => incident.id)));
        setState({ status: 'choose', incidents });
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', message: recordErrorMessage(error), incidents: null });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (readyUrl !== null) releaseObjectUrl(readyUrl);
    },
    [readyUrl],
  );

  async function create(incidents: Incident[]): Promise<void> {
    if (selected.size === 0) {
      setNeedSelection(true);
      return;
    }
    setState({ status: 'working', incidents, done: 0, total: 0 });
    try {
      const { exportReport } = await import('../../core/export');
      const now = new Date();
      const result = await exportReport({
        vault,
        ids: selected,
        includeImages,
        convertImage: toPdfJpeg,
        formatDate: formatIncidentTime,
        now: () => now,
        onProgress: (done, total) => setState({ status: 'working', incidents, done, total }),
      });
      const blob = new Blob(result.parts as BlobPart[], { type: 'application/pdf' });
      setState({
        status: 'ready',
        url: createBlobUrl(blob),
        fileName: `documento-${toDateInput(now)}.pdf`,
        pages: result.pages,
        count: result.incidents,
        imagesFailed: result.imagesFailed,
      });
    } catch (error) {
      setState({ status: 'error', message: recordErrorMessage(error), incidents });
    }
  }

  if (state.status === 'ready') {
    return (
      <Screen heading="Tu PDF está listo" documentTitle="Mis datos">
        <p className="notice notice--success" role="status">
          {state.count === 1 ? 'Incluye 1 registro' : `Incluye ${state.count} registros`} en{' '}
          {state.pages === 1 ? '1 página' : `${state.pages} páginas`}.
        </p>
        {state.imagesFailed > 0 && (
          <p className="notice notice--warn">
            {state.imagesFailed === 1
              ? '1 imagen no se pudo incluir. Sigue guardada en la app.'
              : `${state.imagesFailed} imágenes no se pudieron incluir. Siguen guardadas en la app.`}
          </p>
        )}
        <a className="btn btn--primary" href={state.url} download={state.fileName}>
          Guardar el PDF
        </a>
        <p className="notice notice--warn">
          Recuerda: el PDF no está cifrado. Guárdalo donde solo tú puedas verlo y piensa bien con quién lo compartes.
        </p>
        <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/d1')}>
          Volver a mi expediente
        </button>
      </Screen>
    );
  }

  const incidents = state.status === 'choose' || state.status === 'working' ? state.incidents : state.status === 'error' ? state.incidents : null;
  const working = state.status === 'working';

  return (
    <Screen heading="Exportar PDF" documentTitle="Mis datos">
      {state.status === 'loading' && (
        <p className="lead" role="status">
          Abriendo…
        </p>
      )}
      {state.status === 'error' && (
        <p className="notice notice--warn" role="alert">
          {state.message}
        </p>
      )}

      {incidents !== null && incidents.length === 0 && (
        <p className="lead">Todavía no hay registros para exportar.</p>
      )}

      {incidents !== null && incidents.length > 0 && (
        <form
          className="stack"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void create(incidents);
          }}
        >
          <fieldset className="fieldset" aria-describedby={needSelection ? `${ids}-none` : undefined}>
            <legend className="field__label">¿Qué registros incluir?</legend>
            {incidents.map((incident) => (
              <label className="check" key={incident.id}>
                <input
                  type="checkbox"
                  checked={selected.has(incident.id)}
                  disabled={working}
                  onChange={(event) => {
                    const next = new Set(selected);
                    if (event.target.checked) next.add(incident.id);
                    else next.delete(incident.id);
                    setSelected(next);
                    setNeedSelection(false);
                  }}
                />
                <span>
                  <span className="timeline__date">{formatIncidentTime(new Date(incident.occurredAt))}</span>
                  <span className="list__desc">
                    {[incident.platform, evidenceCount(incident.evidenceIds.length)]
                      .filter((part) => part !== undefined)
                      .join(' · ')}
                  </span>
                </span>
              </label>
            ))}
            {needSelection && (
              <p className="field__error" id={`${ids}-none`} role="alert">
                Elige al menos un registro.
              </p>
            )}
          </fieldset>

          <label className="check">
            <input
              type="checkbox"
              checked={includeImages}
              disabled={working}
              onChange={(event) => setIncludeImages(event.target.checked)}
            />
            <span>
              Incluir las fotos y capturas
              <span className="list__desc">Se les quitan los metadatos, como la ubicación.</span>
            </span>
          </label>

          <div className="notice notice--warn">
            <p>
              <strong>El PDF no está cifrado.</strong> Cualquiera que lo abra o lo reciba podrá leerlo, aunque no tenga tu
              PIN.
            </p>
            <p>Tampoco se puede volver a cargar en la app: es una copia para guardar o entregar.</p>
          </div>

          {state.status === 'working' && (
            <p className="lead" role="status">
              {state.total === 0 ? 'Preparando el PDF…' : `Preparando… ${state.done} de ${state.total} evidencias`}
            </p>
          )}
          <button type="submit" className="btn btn--primary" disabled={working}>
            Entiendo. Crear el PDF
          </button>
        </form>
      )}

      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/d1')}>
        Volver a mi expediente
      </button>
    </Screen>
  );
}
