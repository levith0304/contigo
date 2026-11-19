/**
 * Frontera del PIN (RF-16, D-01, SEC-09). Solo envuelve Expediente y Contactos de confianza.
 * Con la app bloqueada no se pinta contenido protegido: sin credencial → Crear PIN; con
 * credencial → Ingresar PIN. Redirige por reemplazo para no agregar pasos al Atrás (§2) y
 * recuerda en memoria a qué sección volver.
 */
import { useEffect, type ReactNode } from 'react';
import type { RouteId } from '../../app/routes';
import { useAccess } from '../../services/access';
import { navigator } from '../../services/navigation';
import { Screen } from '../../ui/Screen';
import { rememberTarget } from './access-target';

interface ProtectedGateProps {
  readonly route: RouteId;
  readonly children: ReactNode;
}

export function ProtectedGate({ route, children }: ProtectedGateProps) {
  const { phase } = useAccess();

  useEffect(() => {
    if (phase !== 'no-credential' && phase !== 'locked') return;
    rememberTarget(route);
    navigator.go(phase === 'no-credential' ? '/p1' : '/p2', { replace: true });
  }, [phase, route]);

  if (phase === 'unlocked') return <>{children}</>;
  if (phase === 'unavailable') {
    return (
      <Screen heading="No pudimos abrir esta sección." documentTitle="Inicio">
        <p>Las guías y las líneas de ayuda funcionan igual.</p>
        <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/')}>
          Ir al inicio
        </button>
      </Screen>
    );
  }
  // loading, checking, creating o a punto de redirigir: fondo liso, sin contenido.
  return <main className="page" aria-busy="true" />;
}
