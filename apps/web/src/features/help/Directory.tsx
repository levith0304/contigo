/**
 * Directorio (`/#/a4`, RF-02). Llamar con un toque mediante `tel:` (el marcador del sistema).
 * El 911 encabeza la lista, sin etiqueta (excepción a D-18). Las demás líneas muestran su fecha
 * de verificación o "sin verificar" (D-18). "Escribir" solo si hay un canal con fuente: hoy
 * ninguno, así que no se dibuja.
 */
import { telHref } from '../../content/phone';
import { useContent } from '../../services/content';
import type { HelpDirectoryEntry } from '../../core/storage';
import { EmergencyCall } from '../../ui/EmergencyCall';
import { Screen } from '../../ui/Screen';

export function verificationText(entry: Pick<HelpDirectoryEntry, 'source' | 'lastVerifiedAt'>): string {
  return entry.lastVerifiedAt !== null && entry.source !== null
    ? `Última verificación: ${entry.lastVerifiedAt}. Fuente: ${entry.source}.`
    : 'Última verificación: sin verificar';
}

function LineCard({ entry }: { readonly entry: HelpDirectoryEntry }) {
  if (entry.phone === undefined) return null;
  const id = `linea-${entry.key}`;
  return (
    <article className="card" aria-labelledby={id}>
      <h2 className="card__title" id={id}>
        {entry.name}
      </h2>
      <p className="card__phone">{entry.phone}</p>
      <a className="btn btn--primary" href={telHref(entry.phone)} aria-label={`Llamar a ${entry.name}, ${entry.phone}`}>
        Llamar
      </a>
      <p className="card__note">{verificationText(entry)}</p>
    </article>
  );
}

export function Directory() {
  // Contenido vigente: el publicado desde el panel (RF-37) o el del build.
  const lines = [...useContent().helpDirectory].sort((a, b) => a.position - b.position);
  return (
    <Screen heading="Líneas de ayuda" documentTitle="Teléfonos">
      <p className="lead">Toca para llamar. La llamada no necesita internet.</p>
      <EmergencyCall />
      {lines.map((entry) => (
        <LineCard entry={entry} key={entry.key} />
      ))}
      <p className="notice notice--info">
        Todavía estamos revisando estos números. Puedes llamar. Si no te contestan, prueba con otra línea.
      </p>
      <p className="lead small">La llamada queda en el registro de llamadas de tu teléfono.</p>
    </Screen>
  );
}
