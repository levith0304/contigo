/**
 * Preparar denuncia (`/#/d6`, RF-10, RF-12, D-11, C-29, AC-3.1). Solo desbloqueado (`ProtectedGate`).
 *
 * - Se genera en el teléfono, sin conexión y sin cuenta. El generador se carga solo aquí.
 * - Tres formatos gratuitos con el mismo texto; solo cambia la presentación. El neutro no lleva marca.
 * - Fase 5 (RF-27, AC-5.6): también los formatos desbloqueados con monedas, con el mismo texto.
 * - Datos de quien denuncia (nombre, teléfono, correo): opcionales, SOLO en el estado de esta
 *   pantalla (C-29). Se vacían al crear el PDF y al salir. Nunca se escriben en IndexedDB.
 * - Vista previa: el mismo contenido que tendrá el PDF (sin las imágenes del anexo).
 */
import { useEffect, useId, useState } from 'react';
import type { Block, ComplaintFormat, ComplaintTarget, ReportIncident } from '../../core/export';
import type { Incident } from '../../core/records';
import { FREE_FORMAT_OPTIONS, PAID_FORMATS } from '../../content/formats';
import { useCoins } from '../../services/coins';
import { formatText } from '../../services/content';
import { navigator } from '../../services/navigation';
import { toPdfJpeg } from '../../services/pdf-images';
import { createBlobUrl, releaseObjectUrl, vault } from '../../services/records';
import { Screen } from '../../ui/Screen';
import { formatIncidentTime } from '../help/incident-time';
import { evidenceCount, recordErrorMessage, toDateInput } from './text';

const loadExport = () => import('../../core/export');

const TARGETS: ReadonlyArray<{ value: ComplaintTarget; label: string; detail: string }> = [
  { value: 'authority', label: 'Una autoridad', detail: 'Policía Cibernética, Fiscalía o Ministerio Público.' },
  { value: 'platform', label: 'Una plataforma', detail: 'Para pedir que retiren el contenido y revisen la cuenta.' },
];


type Ready = { url: string; fileName: string; pages: number; count: number; imagesFailed: number };

function Preview({ blocks }: { readonly blocks: readonly Block[] }) {
  return (
    <section className="card preview" aria-label="Vista previa del texto">
      {/* h2 propio: la vista previa usa h3 y h4 sin saltar niveles (axe heading-order). */}
      <h2 className="card__label">Vista previa</h2>
      {blocks.map((block, index) => {
        switch (block.type) {
          case 'title':
            return (
              <h3 className="preview__title" key={index}>
                {block.text}
              </h3>
            );
          case 'heading':
            return (
              <h4 className="preview__heading" key={index}>
                {block.text}
              </h4>
            );
          case 'paragraph':
            return (
              <p
                key={index}
                className={[block.small === true ? 'small' : '', block.bold === true ? 'preview__strong' : '', 'record-text'].join(' ').trim()}
              >
                {block.text}
              </p>
            );
          case 'field':
            return (
              <p className="record-text" key={index}>
                <strong>{block.label}</strong> {block.value}
              </p>
            );
          case 'rule':
            return <hr key={index} />;
          case 'image':
            return null;
        }
      })}
    </section>
  );
}

export function Complaint() {
  const ids = useId();
  const [incidents, setIncidents] = useState<Incident[] | null>(null);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState<ComplaintTarget>('authority');
  const [format, setFormat] = useState<ComplaintFormat>('formal');
  const wallet = useCoins();
  // Nombres y descripciones del contenido vigente (editables en el panel, RF-37); la presentación es del código.
  const formats = [
    ...FREE_FORMAT_OPTIONS.map((option) => ({ ...option, ...formatText(option.style, option) })),
    ...PAID_FORMATS.filter((option) => wallet.unlocked.has(option.key)).map((option) => ({
      ...option,
      ...formatText(option.key, option),
    })),
  ];
  const [includeImages, setIncludeImages] = useState(true);
  const [person, setPerson] = useState({ name: '', phone: '', email: '' });
  const [previewData, setPreviewData] = useState<ReportIncident[] | null>(null);
  const [preview, setPreview] = useState<Block[] | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [ready, setReady] = useState<Ready | null>(null);

  useEffect(() => {
    void loadExport().catch(() => undefined);
    let active = true;
    vault
      .listIncidents()
      .then(({ incidents: list }) => {
        if (!active) return;
        setIncidents(list);
        setSelected(new Set(list.map((incident) => incident.id)));
      })
      .catch((error: unknown) => {
        if (active) setMessage(recordErrorMessage(error));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (ready !== null) releaseObjectUrl(ready.url);
    },
    [ready],
  );

  // La vista previa se rehace sola al cambiar destinatario o datos: el texto no depende del formato.
  useEffect(() => {
    if (previewData === null) return;
    let active = true;
    void loadExport().then(({ complaintBlocks }) => {
      if (!active) return;
      setPreview(
        complaintBlocks(
          { generatedAt: new Date(), target, complainant: person, incidents: previewData },
          formatIncidentTime,
        ),
      );
    });
    return () => {
      active = false;
    };
  }, [previewData, target, person]);

  async function showPreview(): Promise<void> {
    if (selected.size === 0) {
      setMessage('Elige al menos un registro.');
      return;
    }
    setMessage(null);
    setWorking('Preparando la vista previa…');
    try {
      const { collectIncidents } = await loadExport();
      const collected = await collectIncidents({ vault, ids: selected, includeImages: false, convertImage: toPdfJpeg });
      setPreviewData(collected.incidents);
    } catch (error) {
      setMessage(recordErrorMessage(error));
    } finally {
      setWorking(null);
    }
  }

  async function create(): Promise<void> {
    if (selected.size === 0) {
      setMessage('Elige al menos un registro.');
      return;
    }
    setMessage(null);
    setWorking('Preparando la denuncia…');
    try {
      const { exportComplaint } = await loadExport();
      const now = new Date();
      const result = await exportComplaint({
        vault,
        ids: selected,
        includeImages,
        convertImage: toPdfJpeg,
        formatDate: formatIncidentTime,
        now: () => now,
        target,
        format,
        complainant: person,
        onProgress: (done, total) => setWorking(total === 0 ? 'Preparando la denuncia…' : `Preparando… ${done} de ${total} evidencias`),
      });
      // C-29: los datos personales solo servían para este documento.
      setPerson({ name: '', phone: '', email: '' });
      setPreview(null);
      setPreviewData(null);
      setReady({
        url: createBlobUrl(new Blob(result.parts as BlobPart[], { type: 'application/pdf' })),
        fileName: `documento-${toDateInput(now)}.pdf`,
        pages: result.pages,
        count: result.incidents,
        imagesFailed: result.imagesFailed,
      });
    } catch (error) {
      setMessage(recordErrorMessage(error));
    } finally {
      setWorking(null);
    }
  }

  if (ready !== null) {
    return (
      <Screen heading="Tu denuncia está lista" documentTitle="Mis datos">
        <p className="notice notice--success" role="status">
          {ready.count === 1 ? 'Incluye 1 registro' : `Incluye ${ready.count} registros`} en{' '}
          {ready.pages === 1 ? '1 página' : `${ready.pages} páginas`}.
        </p>
        {ready.imagesFailed > 0 && (
          <p className="notice notice--warn">Algunas imágenes no se pudieron incluir. Siguen guardadas en la app.</p>
        )}
        <a className="btn btn--primary" href={ready.url} download={ready.fileName}>
          Guardar la denuncia
        </a>
        <p className="notice notice--warn">
          El PDF no está cifrado y puede llevar tus datos. Guárdalo donde solo tú puedas verlo. Revísalo antes de
          presentarlo: es un documento orientativo, no asesoría legal.
        </p>
        <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/a6/1')}>
          Ver cómo denunciar ante una autoridad
        </button>
        <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/d1')}>
          Volver a mi expediente
        </button>
      </Screen>
    );
  }

  const busy = working !== null;

  return (
    <Screen heading="Preparar denuncia" documentTitle="Mis datos">
      <p className="lead">Convierte tu expediente en un escrito para presentar. Se hace en el teléfono, sin internet y gratis.</p>

      {incidents === null && message === null && (
        <p className="lead" role="status">
          Abriendo…
        </p>
      )}
      {incidents !== null && incidents.length === 0 && (
        <p className="lead">Todavía no hay registros. Primero anota lo que pasó en tu expediente.</p>
      )}

      {incidents !== null && incidents.length > 0 && (
        <form
          className="stack"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void create();
          }}
        >
          <fieldset className="fieldset">
            <legend className="field__label">¿Para quién es?</legend>
            {TARGETS.map((option) => (
              <label className="check option" key={option.value}>
                <input
                  type="radio"
                  name={`${ids}-target`}
                  checked={target === option.value}
                  disabled={busy}
                  onChange={() => setTarget(option.value)}
                />
                <span>
                  <span className="option__label">{option.label}</span>
                  <span className="list__desc">{option.detail}</span>
                </span>
              </label>
            ))}
          </fieldset>

          <fieldset className="fieldset">
            <legend className="field__label">Formato</legend>
            {formats.map((option) => (
              <label className="check option" key={option.style}>
                <input
                  type="radio"
                  name={`${ids}-format`}
                  checked={format === option.style}
                  disabled={busy}
                  onChange={() => setFormat(option.style)}
                />
                <span>
                  <span className="option__label">{option.label}</span>
                  <span className="list__desc">{option.detail}</span>
                </span>
              </label>
            ))}
            <p className="field__hint">
              {formats.length > FREE_FORMAT_OPTIONS.length
                ? 'Todos dicen lo mismo. Solo cambia cómo se ven. Formal, Sencillo y Neutro siempre son gratis.'
                : 'Los tres son gratis y dicen lo mismo. Solo cambia cómo se ven.'}
            </p>
          </fieldset>

          <fieldset className="fieldset">
            <legend className="field__label">¿Qué registros incluir?</legend>
            {incidents.map((incident) => (
              <label className="check" key={incident.id}>
                <input
                  type="checkbox"
                  checked={selected.has(incident.id)}
                  disabled={busy}
                  onChange={(event) => {
                    const next = new Set(selected);
                    if (event.target.checked) next.add(incident.id);
                    else next.delete(incident.id);
                    setSelected(next);
                    setPreviewData(null);
                    setPreview(null);
                  }}
                />
                <span>
                  <span className="timeline__date">{formatIncidentTime(new Date(incident.occurredAt))}</span>
                  <span className="list__desc">
                    {[incident.platform, evidenceCount(incident.evidenceIds.length)].filter((part) => part !== undefined).join(' · ')}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <label className="check">
            <input type="checkbox" checked={includeImages} disabled={busy} onChange={(event) => setIncludeImages(event.target.checked)} />
            <span>
              Incluir las fotos y capturas en un anexo
              <span className="list__desc">Se les quitan los metadatos, como la ubicación.</span>
            </span>
          </label>

          <fieldset className="fieldset" aria-describedby={`${ids}-person-hint`}>
            <legend className="field__label">
              Tus datos <span className="field__optional">(opcional)</span>
            </legend>
            <p className="field__hint" id={`${ids}-person-hint`}>
              Solo se usan para crear este documento. La app no los guarda.
            </p>
            {(
              [
                ['name', 'Nombre completo', 'text', 'off'],
                ['phone', 'Teléfono', 'tel', 'off'],
                ['email', 'Correo', 'email', 'off'],
              ] as const
            ).map(([field, label, type, autoComplete]) => (
              <div className="field" key={field}>
                <label className="field__label" htmlFor={`${ids}-${field}`}>
                  {label}
                </label>
                <input
                  id={`${ids}-${field}`}
                  className="field__input"
                  type={type}
                  autoComplete={autoComplete}
                  maxLength={120}
                  value={person[field]}
                  disabled={busy}
                  onChange={(event) => setPerson({ ...person, [field]: event.target.value })}
                />
              </div>
            ))}
          </fieldset>

          <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void showPreview()}>
            Ver vista previa
          </button>
          {preview !== null && <Preview blocks={preview} />}

          <div className="notice notice--warn">
            <p>
              <strong>El PDF no está cifrado</strong> y puede llevar tus datos. Cualquiera que lo abra podrá leerlo.
            </p>
            <p>Es un documento orientativo, no asesoría legal. Revísalo antes de presentarlo.</p>
          </div>

          {message !== null && (
            <p className="notice notice--warn" role="alert">
              {message}
            </p>
          )}
          {working !== null && (
            <p className="lead" role="status">
              {working}
            </p>
          )}
          <button type="submit" className="btn btn--primary" disabled={busy}>
            Entiendo. Crear la denuncia
          </button>
        </form>
      )}

      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/d1')}>
        Volver a mi expediente
      </button>
    </Screen>
  );
}
