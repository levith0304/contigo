/**
 * Guía inmediata (`/#/a1`, RF-01), selector de tipo (`/#/a2`) y guías por tipo (`/#/a2/1..4`,
 * RF-03). Contenido del paquete base empaquetado: funciona sin conexión. Sin PIN (D-01).
 */
import type { RouteId } from '../../app/routes';
import { BASELINE_CONTENT, findGuide, IMMEDIATE_GUIDE_KEY, RECORD_GUIDE_KEY, typeGuides } from '../../content/baseline';
import type { Guide } from '../../core/storage';
import { navigator } from '../../services/navigation';
import { EmergencyCall } from '../../ui/EmergencyCall';
import { IconChevron } from '../../ui/icons';
import { Screen } from '../../ui/Screen';
import { ContentMark } from './ContentMark';
import { captureIncidentTime, formatIncidentTime, incidentTime } from './incident-time';

/** Ruta de cada guía por posición (claves opacas, §2). */
const GUIDE_ROUTES: readonly RouteId[] = ['/a2/1', '/a2/2', '/a2/3', '/a2/4'];
/** La guía de Amenazas lleva el botón de emergencia (decisión del responsable). */
const THREATS_KEY = 'g4';

function Steps({ guide }: { readonly guide: Guide }) {
  return (
    <ol className="steps">
      {guide.steps.map((step, index) => (
        <li className="steps__item" key={index}>
          <span className="steps__verb">{step.verb}</span>
          <span className="steps__detail">{step.detail}</span>
        </li>
      ))}
    </ol>
  );
}

function TypeList({ withDescriptions }: { readonly withDescriptions: boolean }) {
  return (
    <ul className="list">
      {typeGuides(BASELINE_CONTENT).map((guide, index) => {
        const route = GUIDE_ROUTES[index];
        if (route === undefined) return null;
        return (
          <li className="list__item" key={guide.key}>
            <a
              className="list__link"
              href={`#${route}`}
              onClick={(event) => {
                event.preventDefault();
                navigator.go(route);
              }}
            >
              <span className="list__text">
                {guide.title}
                {withDescriptions && <span className="list__desc">{guide.description}</span>}
              </span>
              <IconChevron small />
            </a>
          </li>
        );
      })}
    </ul>
  );
}

function CallLineButton() {
  return (
    <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/a4')}>
      Llamar a una línea de ayuda
    </button>
  );
}

export function ImmediateGuide() {
  // §6.5: si se llega sin hora (por ejemplo, tras recargar), se captura ahora.
  captureIncidentTime();
  const time = incidentTime();
  const guide = findGuide(IMMEDIATE_GUIDE_KEY);

  return (
    <Screen heading="Respira. Vamos paso a paso." documentTitle="Guía" chat>
      {/* Rediseño "Conversación de confianza": la hora es una nota del sistema, como la fecha en un chat. */}
      <section className="chat-note" role="group" aria-label="Hora anotada">
        <p className="chat-note__label">Hora anotada</p>
        {time !== null && (
          <time className="chat-note__value" dateTime={time.toISOString()}>
            {formatIncidentTime(time)}
          </time>
        )}
        <p className="chat-note__hint">Aún no se guarda. Se pierde si sales o cierras.</p>
      </section>

      <h2 className="group__title">Qué hacer ahora</h2>
      {guide !== undefined && <Steps guide={guide} />}

      <div className="chat">
        <EmergencyCall />
      </div>
      <CallLineButton />

      <h2 className="group__title">¿Qué está pasando?</h2>
      <TypeList withDescriptions={false} />

      {/* Cierre de la guía (AC-1.1): Inicio → guía → anotar = 2 toques. */}
      <button type="button" className="btn btn--primary" onClick={() => navigator.go('/a5')}>
        Anotar lo que pasó
      </button>
      {guide !== undefined && <ContentMark guide={guide} />}
    </Screen>
  );
}

/**
 * "Anotar lo que pasó" (`/#/a5`, RF-01; fase-1-pantallas §7) con el expediente BLOQUEADO.
 * Orientación pública: sin campos y sin PIN (AC-1.1). Muestra la hora del registro iniciado
 * (solo memoria). Con la sesión abierta, esta ruta muestra el formulario de RF-05
 * (`features/record/RecordEntry.tsx`). "Guardar en mi expediente" pide el PIN (D-02) y vuelve aquí.
 */
export function RecordGuidance({ onSave }: { readonly onSave: () => void }) {
  captureIncidentTime();
  const time = incidentTime();
  const guide = findGuide(RECORD_GUIDE_KEY);

  return (
    <Screen heading="Anotar lo que pasó" documentTitle="Nota">
      <section className="card" role="group" aria-label="Hora anotada">
        <p className="card__label">Hora anotada</p>
        {time !== null && (
          <time className="card__value" dateTime={time.toISOString()}>
            {formatIncidentTime(time)}
          </time>
        )}
        <p className="card__note">Aún no se guarda. Se pierde si sales o cierras.</p>
      </section>

      <p className="lead">
        Puedes guardarlo en tu expediente, cifrado en este teléfono y protegido con un PIN. Las guías y las líneas de
        ayuda nunca lo piden.
      </p>
      <button type="button" className="btn btn--primary" onClick={onSave}>
        Guardar en mi expediente
      </button>

      {guide !== undefined && (
        <>
          <h2 className="section-title">{guide.title}</h2>
          {guide.intro !== undefined && <p className="intro">{guide.intro}</p>}
          <Steps guide={guide} />
          {guide.note !== undefined && <p className="lead small">{guide.note}</p>}
        </>
      )}

      <EmergencyCall />
      <CallLineButton />
      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/a1')}>
        Volver a qué hacer
      </button>
      {guide !== undefined && <ContentMark guide={guide} />}
    </Screen>
  );
}

export function GuideSelector() {
  return (
    <Screen heading="¿Qué está pasando?" documentTitle="Guía">
      <p className="lead">Elige lo que más se parezca. Puedes ver más de una.</p>
      <TypeList withDescriptions />
    </Screen>
  );
}

export function GuideView({ route }: { readonly route: RouteId }) {
  const guide = typeGuides(BASELINE_CONTENT)[GUIDE_ROUTES.indexOf(route)];
  if (guide === undefined) {
    return (
      <Screen heading="No pudimos abrir esta guía." documentTitle="Guía">
        <p>Puedes llamar a una línea de ayuda.</p>
        <CallLineButton />
      </Screen>
    );
  }
  return (
    <Screen heading={guide.title} documentTitle="Guía">
      {guide.key === THREATS_KEY && <EmergencyCall />}
      {guide.intro !== undefined && <p className="intro">{guide.intro}</p>}
      <Steps guide={guide} />
      <CallLineButton />
      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/a5')}>
        Anotar lo que pasó
      </button>
      {guide.note !== undefined && <p className="lead small">{guide.note}</p>}
      <ContentMark guide={guide} />
    </Screen>
  );
}
