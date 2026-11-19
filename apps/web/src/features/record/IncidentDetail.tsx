/**
 * Detalle de un registro (`/#/d3`, RF-05, RF-06, RF-07). Solo desbloqueado (`ProtectedGate`).
 *
 * - El incidente elegido viene de la memoria (`selectIncident`), nunca de la URL. Sin selección
 *   (por ejemplo, tras recargar) vuelve al expediente.
 * - Cada evidencia se descifra solo al tocar "Ver" (descifrado bajo demanda, aprobado).
 * - Las imágenes se muestran con una URL `blob:` que se revoca al ocultarla, al salir y al bloquear.
 * - Los enlaces se muestran como texto, sin abrirlos: abrir otro sitio deja rastro en el historial.
 * - Borrar pide confirmación y no se puede deshacer. No hay edición (decisión del responsable).
 */
import { useEffect, useState } from 'react';
import type { Evidence, Incident } from '../../core/records';
import { navigator } from '../../services/navigation';
import { createObjectUrl, releaseObjectUrl, selectedIncident, vault } from '../../services/records';
import { Screen } from '../../ui/Screen';
import { formatIncidentTime } from '../help/incident-time';
import { formatSize, recordErrorMessage } from './text';

type State =
  | { status: 'loading' }
  | { status: 'ready'; incident: Incident }
  | { status: 'error'; message: string };

function EvidenceItem({
  id,
  position,
  onRemove,
}: {
  readonly id: string;
  readonly position: number;
  readonly onRemove: () => Promise<void>;
}) {
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(
    () => () => {
      if (url !== null) releaseObjectUrl(url);
    },
    [url],
  );

  async function show(): Promise<void> {
    setBusy(true);
    setMessage(null);
    try {
      const opened = await vault.readEvidence(id);
      setEvidence(opened);
      if (opened.bytes !== undefined && opened.mime !== undefined) setUrl(createObjectUrl(opened.bytes, opened.mime));
    } catch (error) {
      setMessage(recordErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function hide(): void {
    setEvidence(null);
    setUrl(null);
  }

  const label = `Evidencia ${position}`;

  return (
    <li className="card evidence">
      <h3 className="card__title">{label}</h3>
      {evidence === null ? (
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void show()}>
          {busy ? 'Abriendo…' : `Ver ${label.toLowerCase()}`}
        </button>
      ) : (
        <>
          {evidence.type === 'image' && url !== null && (
            <img className="evidence__image" src={url} alt={`${label}${evidence.name === undefined ? '' : `: ${evidence.name}`}`} />
          )}
          {evidence.type === 'image' && (
            <p className="card__note">
              {[evidence.name, evidence.sizeBytes === undefined ? undefined : formatSize(evidence.sizeBytes)]
                .filter((part) => part !== undefined)
                .join(' · ')}
            </p>
          )}
          {evidence.type === 'link' && (
            <>
              <p className="card__label">Enlace</p>
              <p className="evidence-list__url">{evidence.url}</p>
            </>
          )}
          <p className="card__note">Agregada el {formatIncidentTime(new Date(evidence.addedAt))}</p>
          <button type="button" className="btn btn--secondary" onClick={hide}>
            Ocultar
          </button>
        </>
      )}
      {message !== null && (
        <p className="notice notice--warn" role="alert">
          {message}
        </p>
      )}
      {confirming ? (
        <div className="confirm" role="group" aria-label={`Quitar ${label.toLowerCase()}`}>
          <p>¿Quitar esta evidencia? No se puede deshacer.</p>
          <button
            type="button"
            className="btn btn--danger"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onRemove().catch((error: unknown) => {
                setMessage(recordErrorMessage(error));
                setBusy(false);
                setConfirming(false);
              });
            }}
          >
            Sí, quitar
          </button>
          <button type="button" className="btn btn--secondary" onClick={() => setConfirming(false)}>
            Cancelar
          </button>
        </div>
      ) : (
        <button type="button" className="btn btn--secondary" onClick={() => setConfirming(true)}>
          Quitar {label.toLowerCase()}
        </button>
      )}
    </li>
  );
}

export function IncidentDetail() {
  const id = selectedIncident();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (id === null) {
      navigator.go('/d1', { replace: true });
      return undefined;
    }
    let active = true;
    vault
      .readIncident(id)
      .then((incident) => {
        if (active) setState({ status: 'ready', incident });
      })
      .catch((error: unknown) => {
        if (active) setState({ status: 'error', message: recordErrorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [id]);

  async function removeEvidence(evidenceId: string): Promise<void> {
    if (id === null) return;
    await vault.removeEvidence(id, evidenceId);
    setState({ status: 'ready', incident: await vault.readIncident(id) });
    setMessage('Evidencia quitada.');
  }

  async function deleteIncident(): Promise<void> {
    if (id === null) return;
    setDeleting(true);
    try {
      await vault.deleteIncident(id);
      navigator.go('/d1', { replace: true });
    } catch (error) {
      setMessage(recordErrorMessage(error));
      setDeleting(false);
      setConfirming(false);
    }
  }

  const deleteControls = confirming ? (
    <div className="confirm" role="group" aria-label="Borrar este registro">
      <p className="notice notice--warn">
        ¿Borrar este registro y sus evidencias? No se puede deshacer. Si exportaste un PDF, ese archivo no se borra.
      </p>
      <button type="button" className="btn btn--danger" disabled={deleting} onClick={() => void deleteIncident()}>
        Sí, borrar
      </button>
      <button type="button" className="btn btn--secondary" disabled={deleting} onClick={() => setConfirming(false)}>
        Cancelar
      </button>
    </div>
  ) : (
    <button type="button" className="btn btn--secondary" onClick={() => setConfirming(true)}>
      Borrar este registro
    </button>
  );

  if (state.status !== 'ready') {
    return (
      <Screen heading="Registro" documentTitle="Mis datos">
        {state.status === 'loading' ? (
          <p className="lead" role="status">
            Abriendo…
          </p>
        ) : (
          <>
            <p className="notice notice--warn" role="alert">
              {state.message}
            </p>
            {id !== null && deleteControls}
          </>
        )}
        <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/d1')}>
          Volver a mi expediente
        </button>
      </Screen>
    );
  }

  const { incident } = state;
  return (
    <Screen heading="Registro" documentTitle="Mis datos">
      <section className="card" role="group" aria-label="Cuándo pasó">
        <p className="card__label">Cuándo pasó</p>
        <time className="card__value" dateTime={incident.occurredAt}>
          {formatIncidentTime(new Date(incident.occurredAt))}
        </time>
        <p className="card__note">Guardado el {formatIncidentTime(new Date(incident.createdAt))}</p>
      </section>

      <h2 className="section-title">Qué pasó</h2>
      <p className="record-text">{incident.description}</p>

      {incident.platform !== undefined && (
        <>
          <h2 className="section-title">Dónde pasó</h2>
          <p>{incident.platform}</p>
        </>
      )}

      {incident.aggressor !== undefined && (
        <>
          <h2 className="section-title">Quién lo hizo</h2>
          {incident.aggressor.username !== undefined && <p>{incident.aggressor.username}</p>}
          {incident.aggressor.link !== undefined && <p className="evidence-list__url">{incident.aggressor.link}</p>}
        </>
      )}

      <h2 className="section-title">Evidencias</h2>
      {message !== null && (
        <p className="notice notice--info" role="status">
          {message}
        </p>
      )}
      {incident.evidenceIds.length === 0 ? (
        <p className="lead">Este registro no tiene evidencias.</p>
      ) : (
        <ul className="evidence-cards">
          {incident.evidenceIds.map((evidenceId, index) => (
            <EvidenceItem
              key={evidenceId}
              id={evidenceId}
              position={index + 1}
              onRemove={() => removeEvidence(evidenceId)}
            />
          ))}
        </ul>
      )}

      {deleteControls}
      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/d1')}>
        Volver a mi expediente
      </button>
    </Screen>
  );
}
