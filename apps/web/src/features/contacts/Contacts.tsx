/**
 * Contactos de confianza (`/#/d2`, RF-13, C-12). Solo desbloqueado (`ProtectedGate`).
 * De 0 a 3 personas; se recomiendan 2 o 3. Agregar, editar y quitar (con confirmación).
 * Nombre y teléfono se guardan cifrados.
 *
 * Avisar (RF-14, D-06, C-04): abre WhatsApp o la app de mensajes con un texto editable. La app no
 * envía nada: la persona decide en la otra app. El texto no se guarda.
 */
import { useEffect, useId, useState, type FormEvent } from 'react';
import {
  alertLinks,
  DEFAULT_ALERT_MESSAGE,
  formatPhone,
  MAX_ALERT_CHARS,
  MAX_CONTACT_NAME_CHARS,
  MAX_CONTACTS,
  normalizePhone,
  type Contact,
} from '../../core/records';
import { accessActions } from '../../services/access';
import { contactsBook } from '../../services/records';
import { Screen } from '../../ui/Screen';
import { MESSAGES, recordErrorMessage } from '../record/text';

type Editing = null | 'new' | string;

/** Mensaje editable y enlaces a WhatsApp y SMS. Nada sale de la app hasta que la persona envía. */
function AlertComposer({ contact, onClose }: { readonly contact: Contact; readonly onClose: () => void }) {
  const ids = useId();
  const [message, setMessage] = useState(DEFAULT_ALERT_MESSAGE);
  const links = alertLinks(contact.phone, message.trim() === '' ? DEFAULT_ALERT_MESSAGE : message);

  return (
    <div className="confirm alert-composer" role="group" aria-label={`Avisar a ${contact.name}`}>
      <div className="field">
        <label className="field__label" htmlFor={`${ids}-message`}>
          Mensaje para {contact.name}
        </label>
        <p className="field__hint" id={`${ids}-hint`}>
          Puedes cambiarlo. Se envía solo si tú lo confirmas en la otra app, y queda en su historial.
        </p>
        <textarea
          id={`${ids}-message`}
          className="field__input field__input--area"
          maxLength={MAX_ALERT_CHARS}
          value={message}
          aria-describedby={`${ids}-hint`}
          onChange={(event) => setMessage(event.target.value)}
        />
      </div>
      {/*
        `whatsapp://` (opción B): el sistema abre la app sin que el navegador navegue, como con `sms:`.
        No deja la dirección en el historial ni pasa por la web de WhatsApp.
      */}
      <a className="btn btn--primary" href={links.whatsapp} onClick={() => accessActions.allowExternalApp()}>
        Abrir WhatsApp
      </a>
      <p className="field__hint">Si no tienes WhatsApp instalado, usa mensajes (SMS).</p>
      <a className="btn btn--secondary" href={links.sms} onClick={() => accessActions.allowExternalApp()}>
        Abrir mensajes (SMS)
      </a>
      <button type="button" className="btn btn--secondary" onClick={onClose}>
        Cancelar
      </button>
    </div>
  );
}

export function Contacts() {
  const ids = useId();
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [unreadable, setUnreadable] = useState(0);
  const [editing, setEditing] = useState<Editing>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [alerting, setAlerting] = useState<string | null>(null);

  async function reload(): Promise<void> {
    try {
      const result = await contactsBook.list();
      setContacts(result.contacts);
      setUnreadable(result.unreadable);
    } catch (error) {
      setFailure(recordErrorMessage(error));
    }
  }

  useEffect(() => {
    void reload();
  }, []);

  function startEditing(target: Editing, contact?: Contact): void {
    setEditing(target);
    setName(contact?.name ?? '');
    setPhone(contact?.phone ?? '');
    setErrors({});
    setFailure(null);
    setStatus(null);
  }

  async function save(event: FormEvent): Promise<void> {
    event.preventDefault();
    const found: { name?: string; phone?: string } = {};
    if (name.trim() === '' || name.trim().length > MAX_CONTACT_NAME_CHARS) found.name = MESSAGES.contactName;
    if (normalizePhone(phone) === null) found.phone = MESSAGES.contactPhone;
    setErrors(found);
    if (found.name !== undefined || found.phone !== undefined) {
      document.getElementById(`${ids}-${found.name !== undefined ? 'name' : 'phone'}`)?.focus();
      return;
    }
    setBusy(true);
    try {
      if (editing === 'new') await contactsBook.add({ name, phone });
      else if (editing !== null) await contactsBook.update(editing, { name, phone });
      setStatus(editing === 'new' ? 'Contacto guardado.' : 'Cambios guardados.');
      setEditing(null);
      setName('');
      setPhone('');
      await reload();
    } catch (error) {
      setFailure(recordErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string): Promise<void> {
    setBusy(true);
    try {
      await contactsBook.remove(id);
      setConfirming(null);
      setStatus('Contacto quitado.');
      await reload();
    } catch (error) {
      setFailure(recordErrorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const form = (
    <form className="stack card" noValidate onSubmit={(event) => void save(event)} aria-labelledby={`${ids}-form-title`}>
      <h2 className="card__title" id={`${ids}-form-title`}>
        {editing === 'new' ? 'Nuevo contacto' : 'Editar contacto'}
      </h2>
      <div className="field">
        <label className="field__label" htmlFor={`${ids}-name`}>
          Nombre
        </label>
        <input
          id={`${ids}-name`}
          className="field__input"
          type="text"
          autoComplete="off"
          maxLength={MAX_CONTACT_NAME_CHARS}
          value={name}
          aria-invalid={errors.name !== undefined}
          aria-describedby={errors.name === undefined ? undefined : `${ids}-name-error`}
          onChange={(event) => setName(event.target.value)}
        />
        {errors.name !== undefined && (
          <p className="field__error" id={`${ids}-name-error`}>
            {errors.name}
          </p>
        )}
      </div>
      <div className="field">
        <label className="field__label" htmlFor={`${ids}-phone`}>
          Teléfono
        </label>
        <p className="field__hint" id={`${ids}-phone-hint`}>
          10 dígitos; agregamos la clave de México (+52). Si es de otro país, empieza con +.
        </p>
        <input
          id={`${ids}-phone`}
          className="field__input"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          value={phone}
          aria-invalid={errors.phone !== undefined}
          aria-describedby={[`${ids}-phone-hint`, errors.phone === undefined ? '' : `${ids}-phone-error`].join(' ').trim()}
          onChange={(event) => setPhone(event.target.value)}
        />
        {errors.phone !== undefined && (
          <p className="field__error" id={`${ids}-phone-error`}>
            {errors.phone}
          </p>
        )}
      </div>
      <button type="submit" className="btn btn--primary" disabled={busy}>
        Guardar
      </button>
      <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => setEditing(null)}>
        Cancelar
      </button>
    </form>
  );

  return (
    <Screen heading="Contactos" documentTitle="Contactos">
      <p className="lead">Personas a quienes puedes avisar si necesitas ayuda. Te recomendamos 2 o 3.</p>
      <p className="lead small">Se guardan cifrados en este teléfono, protegidos con tu PIN.</p>

      {status !== null && (
        <p className="notice notice--info" role="status">
          {status}
        </p>
      )}
      {failure !== null && (
        <p className="notice notice--warn" role="alert">
          {failure}
        </p>
      )}

      {contacts === null ? (
        failure === null && (
          <p className="lead" role="status">
            Abriendo…
          </p>
        )
      ) : (
        <>
          {contacts.length === 0 && editing === null && (
            <p className="lead">Todavía no agregas a nadie.</p>
          )}
          {contacts.length > 0 && (
            <ul className="evidence-cards" aria-label="Tus contactos">
              {contacts.map((contact) =>
                editing === contact.id ? (
                  <li key={contact.id}>{form}</li>
                ) : (
                  <li className="card contact" key={contact.id}>
                    <h2 className="card__title">{contact.name}</h2>
                    <p className="card__phone">{formatPhone(contact.phone)}</p>
                    {alerting === contact.id ? (
                      <AlertComposer contact={contact} onClose={() => setAlerting(null)} />
                    ) : confirming === contact.id ? (
                      <div className="confirm" role="group" aria-label={`Quitar a ${contact.name}`}>
                        <p>¿Quitar a {contact.name} de tus contactos?</p>
                        <button type="button" className="btn btn--danger" disabled={busy} onClick={() => void remove(contact.id)}>
                          Sí, quitar
                        </button>
                        <button type="button" className="btn btn--secondary" onClick={() => setConfirming(null)}>
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn--primary"
                          onClick={() => {
                            setConfirming(null);
                            setAlerting(contact.id);
                          }}
                        >
                          Avisar a {contact.name}
                        </button>
                        <button
                          type="button"
                          className="btn btn--secondary"
                          aria-label={`Editar a ${contact.name}`}
                          onClick={() => startEditing(contact.id, contact)}
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          className="btn btn--secondary"
                          aria-label={`Quitar a ${contact.name}`}
                          onClick={() => setConfirming(contact.id)}
                        >
                          Quitar
                        </button>
                      </>
                    )}
                  </li>
                ),
              )}
            </ul>
          )}
          {unreadable > 0 && (
            <p className="notice notice--warn">
              Hay {unreadable === 1 ? '1 contacto que no pudimos abrir' : `${unreadable} contactos que no pudimos abrir`}.
            </p>
          )}

          {editing === 'new' && form}
          {editing === null &&
            (contacts.length < MAX_CONTACTS ? (
              <button type="button" className="btn btn--primary" onClick={() => startEditing('new')}>
                Agregar contacto
              </button>
            ) : (
              <p className="notice notice--info">Ya tienes 3 contactos, el máximo. Para agregar a otra persona, quita a alguien.</p>
            ))}
        </>
      )}
    </Screen>
  );
}
