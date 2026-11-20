/**
 * Preguntas frecuentes (`/#/h1`, RF-34). Pública, sin PIN, sin conexión: son <details> nativos.
 */
import { FAQ } from '../../content/faq';
import { Screen } from '../../ui/Screen';

export function Faq() {
  return (
    <Screen heading="Preguntas frecuentes" documentTitle="Preguntas frecuentes">
      <p>Respuestas cortas, en lenguaje sencillo. Funcionan sin internet.</p>
      <div className="list">
        {FAQ.map((item) => (
          <details className="list__item" key={item.id}>
            <summary className="option__label">{item.question}</summary>
            {item.answer.map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </details>
        ))}
      </div>
      <p>
        <a href="#/c1">Volver a Ajustes</a>
      </p>
    </Screen>
  );
}
