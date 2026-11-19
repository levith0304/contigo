/**
 * Pantallas de la Fase 1 cuya implementación llega en la Etapa 3. Texto honesto: no promete
 * funciones que todavía no existen y siempre ofrece volver.
 */
import { navigator } from '../services/navigation';
import { Screen } from '../ui/Screen';

interface PendingProps {
  readonly heading: string;
  readonly documentTitle: string;
}

export function Pending({ heading, documentTitle }: PendingProps) {
  return (
    <Screen heading={heading} documentTitle={documentTitle}>
      <p className="notice notice--info">Esta sección se está preparando.</p>
      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/')}>
        Ir al inicio
      </button>
    </Screen>
  );
}

export function NotFound() {
  return (
    <Screen heading="No encontramos esta pantalla." documentTitle="Inicio">
      <button type="button" className="btn btn--primary" onClick={() => navigator.go('/', { replace: true })}>
        Ir al inicio
      </button>
    </Screen>
  );
}
