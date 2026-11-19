/**
 * Aviso de privacidad (`/#/i1`, RF-19, AC-2.10). Público, sin PIN y sin red. Se llega desde la barra
 * global, que está en todas las rutas de la app. El texto vive en `privacy-text.ts`.
 * No menciona la marca: en modo calculadora ningún texto visible la dice (ADR-004).
 */
import { navigator } from '../../services/navigation';
import { Screen } from '../../ui/Screen';
import { PRIVACY_SECTIONS, PRIVACY_STATUS, PRIVACY_SUMMARY, PRIVACY_VERSION } from './privacy-text';

export function PrivacyNotice() {
  return (
    <Screen heading="Privacidad" documentTitle="Privacidad">
      <section className="card" aria-labelledby="privacidad-resumen">
        <h2 className="card__title" id="privacidad-resumen">
          En pocas palabras
        </h2>
        <ul className="plain-list">
          {PRIVACY_SUMMARY.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>

      {PRIVACY_SECTIONS.map((section) => (
        <section className="stack privacy-section" key={section.id} aria-labelledby={`privacidad-${section.id}`}>
          <h2 className="section-title" id={`privacidad-${section.id}`}>
            {section.title}
          </h2>
          {section.paragraphs?.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {section.items !== undefined && (
            <ul className="plain-list">
              {section.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          )}
          {section.id === 'borrar' && (
            <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/d4')}>
              Borrar mis datos
            </button>
          )}
        </section>
      ))}

      <footer className="content-mark">
        <p>Versión del {PRIVACY_VERSION}.</p>
        {PRIVACY_STATUS === 'draft' && <p>Borrador. Falta la revisión jurídica.</p>}
      </footer>
    </Screen>
  );
}
