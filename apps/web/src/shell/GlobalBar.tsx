/** Barra global (RF-04, RF-19; fase-1-pantallas.md §4). En todas las rutas. Salir avisa a las demás pestañas. */
import { IconBack, IconExit, IconHome, IconInfo } from '../ui/icons';
import { accessActions } from '../services/access';
import { navigator } from '../services/navigation';
import { notifyOtherTabs } from './other-tabs';
import { quickExit } from './quick-exit';

interface GlobalBarProps {
  readonly title: string;
  readonly showBack: boolean;
}

export function GlobalBar({ title, showBack }: GlobalBarProps) {
  return (
    <header className="bar">
      <nav aria-label="Barra principal" className="bar__actions-start">
        {showBack && (
          <>
            <button type="button" className="icon-btn" aria-label="Atrás" onClick={() => navigator.back()}>
              <IconBack />
            </button>
            {/* Un toque para volver al inicio desde cualquier pantalla (sin retroceder paso a paso). */}
            <a
              className="icon-btn"
              href="#/"
              aria-label="Inicio"
              onClick={(event) => {
                event.preventDefault();
                navigator.go('/');
              }}
            >
              <IconHome />
            </a>
          </>
        )}
      </nav>
      <span className="bar__title">{title}</span>
      <div className="bar__actions">
        <a
          className="icon-btn icon-btn--labeled"
          href="#/i1"
          aria-label="Privacidad"
          onClick={(event) => {
            event.preventDefault();
            navigator.go('/i1');
          }}
        >
          <IconInfo />
          <span className="icon-btn__label">Privacidad</span>
        </a>
        <button
          type="button"
          className="exit-btn"
          aria-label="Salir ahora. Oculta todo al instante."
          onClick={() => {
            // Primero las demás pestañas: esta deja de ejecutar código al salir.
            notifyOtherTabs('exit');
            quickExit(accessActions.lock);
          }}
        >
          <IconExit small />
          <span>Salir</span>
        </button>
      </div>
    </header>
  );
}
