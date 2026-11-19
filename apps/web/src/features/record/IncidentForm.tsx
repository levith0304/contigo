/**
 * Formulario de registro (`/#/a5` desbloqueado; RF-05, RF-06, RF-08, D-07, AC-2.1, AC-2.4, AC-2.11).
 *
 * - Fecha, hora y descripción obligatorias. Sin ellas no se guarda (AC-2.1).
 * - La fecha empieza con la hora capturada al tocar "Me están acosando" (RF-01).
 * - Cada imagen se revisa al elegirla. El núcleo vuelve a revisar todo al guardar.
 * - Antes de abrir el selector de archivos se abre una ventana de 120 s para que el autobloqueo
 *   no cierre la sesión mientras se elige la foto (§10.2).
 * - Al guardar: confirmación y aviso de que limpiar los datos del navegador borra el registro.
 * - Lo escrito vive solo en el estado de este componente. Si la sesión se bloquea, el componente
 *   se desmonta y se pierde. No se guarda un borrador.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import {
  checkImage,
  checkUrl,
  MAX_DESCRIPTION_CHARS,
  MAX_EVIDENCES_PER_INCIDENT,
  MAX_IMAGE_BYTES,
  RecordError,
  type EvidenceInput,
  type PersistenceStatus,
} from '../../core/records';
import { accessActions } from '../../services/access';
import { navigator } from '../../services/navigation';
import { createObjectUrl, releaseObjectUrl, vault } from '../../services/records';
import { Screen } from '../../ui/Screen';
import { incidentTime, resetIncidentTime } from '../help/incident-time';
import {
  evidenceCount,
  formatSize,
  fromInputs,
  imageRejection,
  MESSAGES,
  recordErrorMessage,
  toDateInput,
  toTimeInput,
} from './text';

type Field = 'date' | 'time' | 'description' | 'link' | 'evidenceUrl';
type Errors = Partial<Record<Field, string>>;

interface PendingImage {
  readonly key: number;
  readonly name: string;
  readonly bytes: Uint8Array;
  readonly mime: string;
  readonly url: string;
}

interface PendingLink {
  readonly key: number;
  readonly url: string;
}

const FIELD_ORDER: readonly Field[] = ['date', 'time', 'description', 'link', 'evidenceUrl'];

function initialMoment(): Date {
  return incidentTime() ?? new Date();
}

export function IncidentForm() {
  const ids = useId();
  const fieldId = (field: Field | 'platform' | 'username' | 'files') => `${ids}-${field}`;
  const [date, setDate] = useState(() => toDateInput(initialMoment()));
  const [time, setTime] = useState(() => toTimeInput(initialMoment()));
  const [platform, setPlatform] = useState('');
  const [description, setDescription] = useState('');
  const [username, setUsername] = useState('');
  const [link, setLink] = useState('');
  const [images, setImages] = useState<PendingImage[]>([]);
  const [links, setLinks] = useState<PendingLink[]>([]);
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [failure, setFailure] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<PersistenceStatus | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const nextKey = useRef(1);
  const imagesRef = useRef(images);
  imagesRef.current = images;

  // Al salir de la pantalla, revocar las vistas previas que sigan vivas.
  useEffect(
    () => () => {
      for (const image of imagesRef.current) releaseObjectUrl(image.url);
    },
    [],
  );

  const total = images.length + links.length;

  const focusField = (field: Field): void => {
    document.getElementById(fieldId(field))?.focus();
  };

  const describedBy = (field: Field, hint?: string): string | undefined => {
    const parts = [hint, errors[field] === undefined ? undefined : `${fieldId(field)}-error`].filter(
      (part): part is string => part !== undefined,
    );
    return parts.length === 0 ? undefined : parts.join(' ');
  };

  const fieldError = (field: Field) =>
    errors[field] === undefined ? null : (
      <p className="field__error" id={`${fieldId(field)}-error`}>
        {errors[field]}
      </p>
    );

  async function onFiles(list: FileList | null): Promise<void> {
    if (list === null || list.length === 0) return;
    const accepted: PendingImage[] = [];
    const rejected: string[] = [];
    let room = MAX_EVIDENCES_PER_INCIDENT - total;
    for (const file of Array.from(list)) {
      if (room <= 0) {
        rejected.push(MESSAGES.tooMany);
        break;
      }
      try {
        // Antes de leerlo: un video de varios GB no debe cargarse entero en memoria.
        if (file.size > MAX_IMAGE_BYTES) throw new RecordError('too-large', { field: 'evidence.file' });
        const bytes = new Uint8Array(await file.arrayBuffer());
        const mime = checkImage(bytes);
        accepted.push({ key: nextKey.current++, name: file.name, bytes, mime, url: createObjectUrl(bytes, mime) });
        room -= 1;
      } catch (error) {
        rejected.push(imageRejection(error, file.name));
      }
    }
    setImages((current) => [...current, ...accepted]);
    setFileErrors(rejected);
  }

  function addLink(): void {
    if (total >= MAX_EVIDENCES_PER_INCIDENT) {
      setErrors({ ...errors, evidenceUrl: MESSAGES.tooMany });
      return;
    }
    try {
      const url = checkUrl(evidenceUrl, 'evidence.url');
      setLinks([...links, { key: nextKey.current++, url }]);
      setEvidenceUrl('');
      const { evidenceUrl: _cleared, ...rest } = errors;
      setErrors(rest);
    } catch {
      setErrors({ ...errors, evidenceUrl: MESSAGES.badLink });
      focusField('evidenceUrl');
    }
  }

  function removeImage(key: number): void {
    const image = images.find((item) => item.key === key);
    if (image !== undefined) releaseObjectUrl(image.url);
    setImages(images.filter((item) => item.key !== key));
  }

  function validate(): { errors: Errors; occurredAt: Date | null } {
    const found: Errors = {};
    const occurredAt = fromInputs(date, time);
    if (date === '') found.date = MESSAGES.needDate;
    if (time === '') found.time = MESSAGES.needDate;
    if (occurredAt === null && found.date === undefined && found.time === undefined) found.date = MESSAGES.needDate;
    if (occurredAt !== null && occurredAt.getTime() > Date.now() + 60_000) found.date = MESSAGES.futureDate;
    if (description.trim() === '') found.description = MESSAGES.needDescription;
    if (link.trim() !== '') {
      try {
        checkUrl(link, 'aggressor.link');
      } catch {
        found.link = MESSAGES.badLink;
      }
    }
    return { errors: found, occurredAt };
  }

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (saving) return;
    setFailure(null);
    const { errors: found, occurredAt } = validate();
    setErrors(found);
    const first = FIELD_ORDER.find((field) => found[field] !== undefined);
    if (first !== undefined || occurredAt === null) {
      if (first !== undefined) focusField(first);
      return;
    }

    const evidences: EvidenceInput[] = [
      ...images.map((image) => ({ type: 'image' as const, bytes: image.bytes, name: image.name })),
      ...links.map((item) => ({ type: 'link' as const, url: item.url })),
    ];
    setSaving(true);
    try {
      const result = await vault.createIncident(
        {
          occurredAt: occurredAt.toISOString(),
          description,
          ...(platform.trim() === '' ? {} : { platform }),
          ...(username.trim() === '' && link.trim() === ''
            ? {}
            : {
                aggressor: {
                  ...(username.trim() === '' ? {} : { username }),
                  ...(link.trim() === '' ? {} : { link }),
                },
              }),
        },
        evidences,
      );
      for (const image of images) releaseObjectUrl(image.url);
      resetIncidentTime();
      // Ya está cifrado en la base: no conservar el texto ni las fotos originales en memoria.
      clearFields();
      setSaved(result.persistence);
    } catch (error) {
      setFailure(recordErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  function clearFields(): void {
    for (const image of images) image.bytes.fill(0);
    setPlatform('');
    setDescription('');
    setUsername('');
    setLink('');
    setImages([]);
    setLinks([]);
    setEvidenceUrl('');
    setErrors({});
    setFileErrors([]);
  }

  function startOver(): void {
    const now = new Date();
    setDate(toDateInput(now));
    setTime(toTimeInput(now));
    clearFields();
    setSaved(null);
  }

  if (saved !== null) {
    return (
      <Screen heading="Guardado" documentTitle="Nota">
        <p className="notice notice--success" role="status">
          Lo que anotaste quedó guardado en tu expediente, protegido con tu PIN.
        </p>
        <p className={saved === 'granted' ? 'notice notice--info' : 'notice notice--warn'}>
          {saved === 'granted'
            ? 'Recuerda: si borras los datos del navegador o desinstalas la app, también se borra lo que guardaste.'
            : 'Importante: si borras los datos del navegador o desinstalas la app, también se borra lo que guardaste. Para protegerlo mejor, instala la app en tu pantalla de inicio.'}
        </p>
        <button type="button" className="btn btn--primary" onClick={() => navigator.go('/d1')}>
          Ver mi expediente
        </button>
        <button type="button" className="btn btn--secondary" onClick={startOver}>
          Anotar otra cosa
        </button>
      </Screen>
    );
  }

  return (
    <Screen heading="Anotar lo que pasó" documentTitle="Nota">
      <p className="lead">Se guarda cifrado en este teléfono, protegido con tu PIN. No se envía a ningún lado.</p>

      <form className="stack" noValidate onSubmit={(event) => void onSubmit(event)}>
        <fieldset className="fieldset">
          <legend className="field__label">¿Cuándo pasó?</legend>
          <div className="field">
            <label className="field__label" htmlFor={fieldId('date')}>
              Fecha
            </label>
            <input
              id={fieldId('date')}
              className="field__input"
              type="date"
              required
              value={date}
              max={toDateInput(new Date())}
              aria-invalid={errors.date !== undefined}
              aria-describedby={describedBy('date')}
              onChange={(event) => setDate(event.target.value)}
            />
            {fieldError('date')}
          </div>
          <div className="field">
            <label className="field__label" htmlFor={fieldId('time')}>
              Hora
            </label>
            <input
              id={fieldId('time')}
              className="field__input"
              type="time"
              required
              value={time}
              aria-invalid={errors.time !== undefined}
              aria-describedby={describedBy('time')}
              onChange={(event) => setTime(event.target.value)}
            />
            {fieldError('time')}
          </div>
        </fieldset>

        <div className="field">
          <label className="field__label" htmlFor={fieldId('description')}>
            ¿Qué pasó?
          </label>
          <p className="field__hint" id={`${fieldId('description')}-hint`}>
            Con tus palabras. Si puedes, copia los mensajes exactos.
          </p>
          <textarea
            id={fieldId('description')}
            className="field__input field__input--area"
            required
            maxLength={MAX_DESCRIPTION_CHARS}
            value={description}
            aria-invalid={errors.description !== undefined}
            aria-describedby={describedBy('description', `${fieldId('description')}-hint`)}
            onChange={(event) => setDescription(event.target.value)}
          />
          {fieldError('description')}
        </div>

        <div className="field">
          <label className="field__label" htmlFor={fieldId('platform')}>
            ¿Dónde pasó? <span className="field__optional">(opcional)</span>
          </label>
          <p className="field__hint" id={`${fieldId('platform')}-hint`}>
            Por ejemplo: WhatsApp, Instagram, Facebook o TikTok.
          </p>
          <input
            id={fieldId('platform')}
            className="field__input"
            type="text"
            maxLength={100}
            autoComplete="off"
            value={platform}
            aria-describedby={`${fieldId('platform')}-hint`}
            onChange={(event) => setPlatform(event.target.value)}
          />
        </div>

        <fieldset className="fieldset">
          <legend className="field__label">
            ¿Quién lo hizo? <span className="field__optional">(opcional)</span>
          </legend>
          <div className="field">
            <label className="field__label" htmlFor={fieldId('username')}>
              Usuario o nombre
            </label>
            <input
              id={fieldId('username')}
              className="field__input"
              type="text"
              maxLength={200}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
            />
          </div>
          <div className="field">
            <label className="field__label" htmlFor={fieldId('link')}>
              Enlace a su perfil
            </label>
            <input
              id={fieldId('link')}
              className="field__input"
              type="url"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={link}
              aria-invalid={errors.link !== undefined}
              aria-describedby={describedBy('link')}
              onChange={(event) => setLink(event.target.value)}
            />
            {fieldError('link')}
          </div>
        </fieldset>

        <fieldset className="fieldset">
          <legend className="field__label">
            Evidencias <span className="field__optional">(opcional)</span>
          </legend>
          <p className="field__hint" id={`${fieldId('files')}-hint`}>
            Fotos o capturas en JPG, PNG o WebP, de hasta 5 MB cada una. {evidenceCount(total)}.
          </p>
          <input
            ref={fileInput}
            id={fieldId('files')}
            className="visually-hidden"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => {
              const input = event.currentTarget;
              void onFiles(input.files).finally(() => {
                input.value = '';
              });
            }}
          />
          <button
            type="button"
            className="btn btn--secondary"
            aria-describedby={`${fieldId('files')}-hint`}
            onClick={() => {
              accessActions.allowFilePicker();
              fileInput.current?.click();
            }}
          >
            Agregar foto o captura
          </button>
          {fileErrors.length > 0 && (
            <div className="notice notice--warn" role="alert">
              {fileErrors.map((message) => (
                <p key={message}>{message}</p>
              ))}
            </div>
          )}
          {images.length > 0 && (
            <ul className="evidence-list" aria-label="Fotos y capturas elegidas">
              {images.map((image) => (
                <li className="evidence-list__item" key={image.key}>
                  <img className="evidence-list__thumb" src={image.url} alt="" />
                  <span className="evidence-list__text">
                    {image.name}
                    <span className="list__desc">{formatSize(image.bytes.byteLength)}</span>
                  </span>
                  <button
                    type="button"
                    className="btn btn--secondary btn--inline"
                    aria-label={`Quitar ${image.name}`}
                    onClick={() => removeImage(image.key)}
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="field">
            <label className="field__label" htmlFor={fieldId('evidenceUrl')}>
              Enlace a una publicación o mensaje
            </label>
            <input
              id={fieldId('evidenceUrl')}
              className="field__input"
              type="url"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              value={evidenceUrl}
              aria-invalid={errors.evidenceUrl !== undefined}
              aria-describedby={describedBy('evidenceUrl')}
              onChange={(event) => setEvidenceUrl(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  addLink();
                }
              }}
            />
            {fieldError('evidenceUrl')}
          </div>
          <button type="button" className="btn btn--secondary" onClick={addLink}>
            Agregar enlace
          </button>
          {links.length > 0 && (
            <ul className="evidence-list" aria-label="Enlaces agregados">
              {links.map((item) => (
                <li className="evidence-list__item" key={item.key}>
                  <span className="evidence-list__text evidence-list__url">{item.url}</span>
                  <button
                    type="button"
                    className="btn btn--secondary btn--inline"
                    aria-label={`Quitar el enlace ${item.url}`}
                    onClick={() => setLinks(links.filter((entry) => entry.key !== item.key))}
                  >
                    Quitar
                  </button>
                </li>
              ))}
            </ul>
          )}
        </fieldset>

        {failure !== null && (
          <p className="notice notice--warn" role="alert">
            {failure}
          </p>
        )}
        {saving && (
          <p className="lead" role="status">
            Guardando…
          </p>
        )}
        <button type="submit" className="btn btn--primary" disabled={saving}>
          Guardar
        </button>
      </form>
    </Screen>
  );
}
