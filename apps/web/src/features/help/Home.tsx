/**
 * Inicio (RF-01, RNF-6; fase-1-pantallas.md §5). La ayuda está a un toque, sin cuenta ni PIN.
 *
 * Rediseño "Conversación de confianza" (2026-11-18): Contigo saluda como un mensaje; "Me están
 * acosando" es la respuesta rápida; el resto va en tres grupos fijados en lugar de 9 filas iguales.
 * Mismos destinos, mismos textos y mismos nombres accesibles que antes.
 */
import type { ComponentType } from 'react';
import type { RouteId } from '../../app/routes';
import { navigator } from '../../services/navigation';
import {
  IconBook,
  IconChevron,
  IconDocument,
  IconFolder,
  IconLink,
  IconLock,
  IconPeople,
  IconPhone,
  IconProfileCheck,
  IconSignpost,
  IconSliders,
} from '../../ui/icons';
import { EmergencyCall } from '../../ui/EmergencyCall';
import { Screen } from '../../ui/Screen';
import { captureIncidentTime } from './incident-time';

interface Entry {
  readonly to: RouteId;
  readonly label: string;
  readonly icon: ComponentType<{ small?: boolean }>;
  readonly locked?: boolean;
}

interface Group {
  readonly id: string;
  readonly title: string;
  readonly entries: readonly Entry[];
}

const GROUPS: readonly Group[] = [
  {
    id: 'ayuda',
    title: 'Ayuda ahora',
    entries: [
      { to: '/a4', label: 'Líneas de ayuda', icon: IconPhone },
      { to: '/a2', label: 'Qué hacer según lo que pasa', icon: IconSignpost },
      // RF-11 (Fase 3).
      { to: '/a6', label: 'Cómo denunciar', icon: IconDocument },
    ],
  },
  {
    id: 'herramientas',
    title: 'Herramientas',
    entries: [
      // RF-23 y RF-24 (Fase 4).
      { to: '/a7', label: 'Revisar un perfil sospechoso', icon: IconProfileCheck },
      { to: '/a8', label: 'Revisar un enlace', icon: IconLink },
    ],
  },
  {
    id: 'para-ti',
    title: 'Para ti',
    entries: [
      // RF-20 (Fase 4).
      { to: '/e1', label: 'Aprender', icon: IconBook },
      { to: '/d1', label: 'Mi expediente', icon: IconFolder, locked: true },
      { to: '/d2', label: 'Contactos', icon: IconPeople, locked: true },
      // RF-15 (D-05): elegir cómo se ve la app y cómo instalarla.
      { to: '/c1', label: 'Ajustes e instalación', icon: IconSliders },
    ],
  },
];

export function Home() {
  return (
    <Screen heading="Hola. Aquí tienes apoyo." documentTitle="Inicio" chat>
      <div className="chat">
        <p className="bubble">Sin cuenta y sin costo.</p>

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
      </div>

      {GROUPS.map((group) => (
        <section className="group" key={group.id} aria-labelledby={`grupo-${group.id}`}>
          <h2 className="group__title" id={`grupo-${group.id}`}>
            {group.title}
          </h2>
          <ul className="pinned">
            {group.entries.map((entry) => (
              <li className="pinned__item" key={entry.to}>
                <a
                  className="pinned__link"
                  href={`#${entry.to}`}
                  aria-label={entry.locked === true ? `${entry.label}, pide PIN` : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    navigator.go(entry.to);
                  }}
                >
                  <span className="avatar" aria-hidden="true">
                    <entry.icon small />
                  </span>
                  <span className="pinned__text">{entry.label}</span>
                  {entry.locked === true && (
                    <span className="pinned__meta">
                      <IconLock small />
                    </span>
                  )}
                  <IconChevron small />
                </a>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <details className="quiet-details">
        <summary>Cómo funciona Salir</summary>
        <p>
          Salir oculta todo al instante y cierra lo que tengas abierto. Para volver, cierra la
          app por completo y ábrela otra vez.
        </p>
      </details>
    </Screen>
  );
}
