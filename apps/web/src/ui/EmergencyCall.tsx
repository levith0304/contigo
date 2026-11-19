/**
 * "Llamar al 911" (decisión del responsable, Bloque 3). Enlace `tel:` que abre el marcador del
 * sistema con el número listo: la app nunca llama sola. Muy visible pero sin alarma (sin rojo ni
 * parpadeo, direccion-visual §1.2). Sin etiqueta de verificación: excepción a D-18.
 */
import { EMERGENCY_HREF, EMERGENCY_NUMBER } from '../content/phone';
import { IconPhone } from './icons';

export function EmergencyCall() {
  return (
    <a className="btn btn--emergency" href={EMERGENCY_HREF} aria-label={`Llamar al ${EMERGENCY_NUMBER}, emergencias`}>
      <IconPhone />
      <span>Llamar al {EMERGENCY_NUMBER}</span>
    </a>
  );
}
