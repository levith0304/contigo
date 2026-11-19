/**
 * Mi expediente (`/#/d1`, RF-07). Solo se pinta desbloqueado (`ProtectedGate`).
 * Orden cronológico por fecha del incidente (de lo más antiguo a lo más reciente), para ver si
 * se repite o escala. Descifra SOLO los incidentes; las evidencias se abren en el detalle.
 */
import { useEffect, useState } from 'react';
import type { IncidentListing, PersistenceStatus } from '../../core/records';
import { navigator } from '../../services/navigation';
import { selectIncident, storageStatus, vault } from '../../services/records';
import { IconChevron } from '../../ui/icons';
import { Screen } from '../../ui/Screen';
import { formatIncidentTime } from '../help/incident-time';
import { evidenceCount, recordErrorMessage } from './text';

const EXCERPT_CHARS = 120;

const excerpt = (text: string): string =>
  text.length <= EXCERPT_CHARS ? text : `${text.slice(0, EXCERPT_CHARS).trimEnd()}…`;

type State =
  | { status: 'loading' }
  | { status: 'ready'; listing: IncidentListing; storage: PersistenceStatus }
  | { status: 'error'; message: string };

export function Timeline() {
  const [state, setState] = useState<State>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    Promise.all([vault.listIncidents(), storageStatus()])
      .then(([listing, storage]) => {
        if (active) setState({ status: 'ready', listing, storage });
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', message: recordErrorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <Screen heading="Mi expediente" documentTitle="Mis datos">
      <button type="button" className="btn btn--primary" onClick={() => navigator.go('/a5')}>
        Anotar lo que pasó
      </button>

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

      {state.status === 'ready' && (
        <>
          {state.listing.incidents.length === 0 ? (
            <p className="lead">Todavía no hay nada aquí. Cuando anotes lo que pasó, aparecerá en orden de fecha.</p>
          ) : (
            <>
              <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/d5')}>
                Exportar PDF
              </button>
              <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/d6')}>
                Preparar denuncia
              </button>
              <h2 className="section-title">Línea de tiempo</h2>
              <p className="lead small">De lo más antiguo a lo más reciente.</p>
              <ol className="list timeline">
                {state.listing.incidents.map((incident) => (
                  <li className="list__item" key={incident.id}>
                    <a
                      className="list__link"
                      href="#/d3"
                      onClick={(event) => {
                        event.preventDefault();
                        selectIncident(incident.id);
                        navigator.go('/d3');
                      }}
                    >
                      <span className="list__text">
                        <time className="timeline__date" dateTime={incident.occurredAt}>
                          {formatIncidentTime(new Date(incident.occurredAt))}
                        </time>
                        <span className="timeline__text">{excerpt(incident.description)}</span>
                        <span className="list__desc">
                          {[incident.platform, evidenceCount(incident.evidenceIds.length)]
                            .filter((part) => part !== undefined)
                            .join(' · ')}
                        </span>
                      </span>
                      <IconChevron small />
                    </a>
                  </li>
                ))}
              </ol>
            </>
          )}

          {state.listing.unreadable > 0 && (
            <p className="notice notice--warn">
              {state.listing.unreadable === 1
                ? 'Hay 1 registro que no pudimos abrir. Puede estar dañado. No lo borramos.'
                : `Hay ${state.listing.unreadable} registros que no pudimos abrir. Pueden estar dañados. No los borramos.`}
            </p>
          )}
          {state.listing.needsUpdate > 0 && (
            <p className="notice notice--warn">Hay registros de una versión más nueva de la app. Actualízala para verlos.</p>
          )}

          <p className={state.storage === 'granted' ? 'lead small' : 'notice notice--warn'}>
            Si borras los datos del navegador o desinstalas la app, también se borra lo que guardaste aquí.
            {state.storage === 'granted' ? '' : ' Para protegerlo mejor, instala la app en tu pantalla de inicio.'}
          </p>
        </>
      )}

      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/d4')}>
        Borrar mis datos
      </button>
    </Screen>
  );
}
