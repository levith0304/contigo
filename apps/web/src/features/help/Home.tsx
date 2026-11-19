/** Inicio (RF-01, RNF-6; fase-1-pantallas.md §5). La ayuda está a un toque, sin cuenta ni PIN. */
import type { RouteId } from '../../app/routes';
import { navigator } from '../../services/navigation';
import { IconChevron, IconLock } from '../../ui/icons';
import { EmergencyCall } from '../../ui/EmergencyCall';
import { Screen } from '../../ui/Screen';
import { captureIncidentTime } from './incident-time';

interface Entry {
  readonly to: RouteId;
  readonly label: string;
  readonly locked?: boolean;
}

const ENTRIES: readonly Entry[] = [
  { to: '/a4', label: 'Líneas de ayuda' },
  { to: '/a2', label: 'Qué hacer según lo que pasa' },
  // RF-11 (Fase 3).
  { to: '/a6', label: 'Cómo denunciar' },
  // RF-23, RF-24 y RF-20 (Fase 4).
  { to: '/a7', label: 'Revisar un perfil sospechoso' },
  { to: '/a8', label: 'Revisar un enlace' },
  { to: '/e1', label: 'Aprender' },
  { to: '/d1', label: 'Mi expediente', locked: true },
  { to: '/d2', label: 'Contactos', locked: true },
  // RF-15 (D-05): elegir cómo se ve la app y cómo instalarla.
  { to: '/c1', label: 'Ajustes e instalación' },
];

export function Home() {
  return (
    <Screen heading="Hola. Aquí tienes apoyo." documentTitle="Inicio">
      <p className="lead">Sin cuenta y sin costo.</p>

      <button
        type="button"
        className="help-btn"
        onClick={() => {
          // RF-01: el registro queda iniciado con la hora de ESTE toque (solo en memoria).
          captureIncidentTime();
          navigator.go('/a1');
        }}
      >
        <span className="help-btn__label">Me están acosando</span>
        <span className="help-btn__hint">Te guío paso a paso. Es gratis.</span>
      </button>

      <EmergencyCall />

      <ul className="list">
        {ENTRIES.map((entry) => (
          <li className="list__item" key={entry.to}>
            <a
              className="list__link"
              href={`#${entry.to}`}
              aria-label={entry.locked === true ? `${entry.label}, pide PIN` : undefined}
              onClick={(event) => {
                event.preventDefault();
                navigator.go(entry.to);
              }}
            >
              <span className="list__text">{entry.label}</span>
              {entry.locked === true && (
                <span className="list__meta">
                  <IconLock small />
                </span>
              )}
              <IconChevron small />
            </a>
          </li>
        ))}
      </ul>

      <details>
        <summary>Cómo funciona Salir</summary>
        <p>
          Salir oculta todo al instante y cierra lo que tengas abierto. Para volver, cierra la
          app por completo y ábrela otra vez.
        </p>
      </details>
    </Screen>
  );
}
