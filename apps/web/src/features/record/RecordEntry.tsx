/**
 * `/#/a5` (RF-01, RF-05, D-01, D-02). La ruta es PÚBLICA (AC-1.1: anotar a 2 toques, sin PIN):
 * - Sesión abierta: formulario de registro.
 * - Bloqueado o sin PIN: orientación. "Guardar en mi expediente" pide crear o ingresar el PIN y
 *   vuelve aquí (el destino se recuerda en memoria).
 * Si la sesión se bloquea con el formulario abierto, el formulario se desmonta: lo escrito se pierde
 * y no queda nada en pantalla.
 */
import { useAccess } from '../../services/access';
import { navigator } from '../../services/navigation';
import { RecordGuidance } from '../help/GuideScreens';
import { rememberTarget } from '../privacy/access-target';
import { IncidentForm } from './IncidentForm';

export function RecordEntry() {
  const { phase } = useAccess();
  if (phase === 'unlocked') return <IncidentForm />;
  return (
    <RecordGuidance
      onSave={() => {
        rememberTarget('/a5');
        navigator.go(phase === 'no-credential' ? '/p1' : '/p2');
      }}
    />
  );
}
