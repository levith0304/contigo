/**
 * Cómo denunciar (`/#/a6` y `/#/a6/1..6`, RF-11). Pública, sin PIN y sin conexión.
 * Contenido en `content/report-guides.ts`, en borrador hasta la revisión de D-18.
 */
import type { RouteId } from '../../app/routes';
import { REPORT_GUIDES, reportGuideAt } from '../../content/report-guides';
import { navigator } from '../../services/navigation';
import { IconChevron } from '../../ui/icons';
import { Screen } from '../../ui/Screen';
import { ContentMark } from './ContentMark';

export function ReportGuideSelector() {
  return (
    <Screen heading="Cómo denunciar" documentTitle="Guía">
      <p className="lead">Elige dónde quieres reportar. Puedes hacer más de una cosa a la vez.</p>
      <ul className="list">
        {REPORT_GUIDES.map((guide) => {
          const route = `/a6/${guide.position}` as RouteId;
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
                  <span className="list__desc">{guide.description}</span>
                </span>
                <IconChevron small />
              </a>
            </li>
          );
        })}
      </ul>
    </Screen>
  );
}

export function ReportGuideView({ route }: { readonly route: RouteId }) {
  const guide = reportGuideAt(Number(route.split('/')[2]));
  if (guide === undefined) {
    return (
      <Screen heading="No pudimos abrir esta guía." documentTitle="Guía">
        <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/a6')}>
          Ver todas las guías
        </button>
      </Screen>
    );
  }
  return (
    <Screen heading={guide.title} documentTitle="Guía">
      {guide.intro !== undefined && <p className="intro">{guide.intro}</p>}
      <ol className="steps">
        {guide.steps.map((step) => (
          <li className="steps__item" key={step.verb}>
            <span className="steps__verb">{step.verb}</span>
            <span className="steps__detail">{step.detail}</span>
          </li>
        ))}
      </ol>
      {guide.note !== undefined && <p className="lead small">{guide.note}</p>}
      {guide.key === 'r1' && (
        <button type="button" className="btn btn--primary" onClick={() => navigator.go('/d6')}>
          Preparar mi denuncia
        </button>
      )}
      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/a4')}>
        Llamar a una línea de ayuda
      </button>
      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/a6')}>
        Ver otras guías
      </button>
      <p className="card__note">Última verificación de los pasos: sin verificar.</p>
      <ContentMark guide={guide} />
    </Screen>
  );
}
