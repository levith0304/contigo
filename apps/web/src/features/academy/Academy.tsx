/**
 * Academia (RF-20 a RF-22; `fase-4-decisiones.md`). Pública, sin cuenta, sin PIN y sin conexión
 * (D-16). Contenido en `content/academy.ts`, en borrador hasta la revisión de D-18.
 *
 * - `/e1`: módulos. `/e1/N`: lecciones y evaluación del módulo N.
 * - `/e1/N/L`: lección, UNA sección a la vez. Una sección cuenta como vista al mostrarse; la
 *   lección queda leída cuando se vieron todas (RF-22, AC-4.3).
 * - `/e1/N/q`: evaluación con puntaje y explicación por pregunta (RF-21, AC-4.2; D-13: 70 %).
 */
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { isRouteId, type RouteId } from '../../app/routes';
import { lessonState, moduleSummary, parseBody, scoreQuiz, type QuizScore } from '../../core/academy';
import type { ContentModule } from '../../core/storage';
import { ACADEMY_REVIEW } from '../../content/academy';
import { academyStore, useAcademyData } from '../../services/academy';
import { currentContent, useContent } from '../../services/content';
import { coins, useCoins } from '../../services/coins';
import { navigator } from '../../services/navigation';
import { IconChevron, IconQuiz } from '../../ui/icons';
import { Screen } from '../../ui/Screen';

const DOCUMENT_TITLE = 'Aprender';

function go(route: string): void {
  navigator.go(route as RouteId);
}

/**
 * Módulos del contenido vigente (el publicado desde el panel o el del build, RF-37) que tienen
 * pantalla en esta versión de la app: un módulo nuevo sin ruta `/e1/N` no se muestra.
 */
function useModules(): readonly ContentModule[] {
  return useContent().modules.filter((module) => isRouteId(`/e1/${module.position}`));
}

function useModuleAt(position: number): ContentModule | undefined {
  return useModules().find((module) => module.position === position);
}

/**
 * Tira de etapas (refuerzo del contrato, del folio botánico): segmentos de la misma escala, uno por
 * parte, lección o evaluación. Solo dibujo: el avance también va escrito en el texto (accesible).
 */
export function StageStrip({ done, total, current }: { readonly done: number; readonly total: number; readonly current?: number }) {
  return (
    <span className="strip" aria-hidden="true">
      {Array.from({ length: total }, (_, index) => (
        <span
          key={index}
          className={index < done ? 'strip__seg strip__seg--done' : index === current ? 'strip__seg strip__seg--current' : 'strip__seg'}
        />
      ))}
    </span>
  );
}

interface LinkItemProps {
  to: string;
  label: string;
  detail?: string | undefined;
  meta?: string | undefined;
  /** Número fijo o sticker, en el cuadro de la izquierda (decorativo: el nombre accesible no cambia). */
  badge?: ReactNode;
  badgeKind?: 'number' | 'sticker';
  strip?: { done: number; total: number } | undefined;
}

function LinkItem({ to, label, detail, meta, badge, badgeKind = 'number', strip }: LinkItemProps) {
  return (
    <li className="list__item">
      <a
        className="list__link"
        href={`#${to}`}
        onClick={(event) => {
          event.preventDefault();
          go(to);
        }}
      >
        {badge !== undefined && (
          <span className={badgeKind === 'sticker' ? 'avatar avatar--sticker' : 'avatar avatar--number'} aria-hidden="true">
            {badge}
          </span>
        )}
        <span className="list__text">
          {label}
          {detail !== undefined && <span className="list__desc">{detail}</span>}
          {meta !== undefined && <span className="list__desc">{meta}</span>}
          {strip !== undefined && <StageStrip done={strip.done} total={strip.total} />}
        </span>
        <IconChevron small />
      </a>
    </li>
  );
}

function DraftMark() {
  return (
    <footer className="content-mark">
      <p>Información general y orientativa. No es asesoría legal.</p>
      <p>
        {ACADEMY_REVIEW.status === 'pending'
          ? 'Borrador. Falta la revisión de una persona.'
          : 'Contenido revisado.'}
      </p>
    </footer>
  );
}

function NotSaved() {
  return (
    <p className="notice notice--info" role="status">
      No se pudo guardar tu avance en este teléfono. Puedes leer igual.
    </p>
  );
}

function Missing() {
  return (
    <Screen heading="No pudimos abrir esta lección." documentTitle={DOCUMENT_TITLE}>
      <button type="button" className="btn btn--secondary" onClick={() => go('/e1')}>
        Ver todos los temas
      </button>
    </Screen>
  );
}

function quizLabel(module: ContentModule, summary: ReturnType<typeof moduleSummary>): string {
  if (summary.quiz === undefined) return `${module.questions.length} preguntas. Apruebas con ${module.passThresholdPct} %.`;
  return `Mejor resultado: ${summary.quiz.bestScorePct} %. ${summary.quiz.passed ? 'Aprobada.' : 'Aún sin aprobar.'}`;
}

export function AcademyHome() {
  const data = useAcademyData();
  const wallet = useCoins();
  const modules = useModules();
  return (
    <Screen heading="Aprender" documentTitle={DOCUMENT_TITLE}>
      <p className="lead">Lecciones cortas, gratis y sin cuenta. Funcionan sin internet.</p>
      {data.unavailable && <NotSaved />}
      <ul className="list">
        <LinkItem
          to="/e2"
          label="Mis monedas"
          detail="Saldo, historial y formatos de denuncia."
          meta={wallet.loaded && !wallet.unavailable ? `${wallet.balance} monedas.` : undefined}
          badge={wallet.loaded && !wallet.unavailable ? wallet.balance : '·'}
          badgeKind="sticker"
        />
      </ul>
      <ul className="list">
        {modules.map((module) => {
          const summary = moduleSummary(module, data.progress, data.results);
          const quiz = summary.quiz?.passed === true ? ' Evaluación aprobada.' : '';
          // Etapas del tema: sus lecciones y, al final, la evaluación.
          const done = summary.lessonsRead + (summary.quiz?.passed === true ? 1 : 0);
          return (
            <LinkItem
              key={module.key}
              to={`/e1/${module.position}`}
              label={module.title}
              detail={module.summary}
              meta={data.loaded ? `${summary.lessonsRead} de ${summary.lessonsTotal} lecciones leídas.${quiz}` : undefined}
              badge={module.position}
              strip={data.loaded ? { done, total: summary.lessonsTotal + 1 } : undefined}
            />
          );
        })}
      </ul>
      <DraftMark />
    </Screen>
  );
}

export function ModuleView({ modulePosition }: { readonly modulePosition: number }) {
  const data = useAcademyData();
  const module = useModuleAt(modulePosition);
  if (module === undefined) return <Missing />;
  const summary = moduleSummary(module, data.progress, data.results);
  const byLesson = new Map(data.progress.map((item) => [item.lessonKey, item]));

  return (
    <Screen heading={module.title} documentTitle={DOCUMENT_TITLE}>
      {module.summary !== undefined && <p className="lead">{module.summary}</p>}
      {data.unavailable && <NotSaved />}
      {data.loaded && !data.unavailable && (
        <p>
          {summary.lessonsRead} de {summary.lessonsTotal} lecciones leídas.
        </p>
      )}
      <h2 className="section-title">Lecciones</h2>
      <ul className="list">
        {[...module.lessons]
          .sort((a, b) => a.position - b.position)
          .map((lesson) => {
            const state = lessonState(lesson, byLesson.get(lesson.key));
            const meta =
              state.status === 'read'
                ? 'Leída.'
                : state.status === 'in-progress'
                  ? `Vas en ${state.read} de ${state.total} partes.`
                  : `${lesson.sections.length} partes. Sin leer.`;
            const partsRead = state.status === 'read' ? lesson.sections.length : state.status === 'in-progress' ? state.read : 0;
            return (
              <LinkItem
                key={lesson.key}
                to={`/e1/${module.position}/${lesson.position}`}
                label={lesson.title}
                meta={data.loaded ? meta : undefined}
                badge={`${module.position}.${lesson.position}`}
                strip={data.loaded ? { done: partsRead, total: lesson.sections.length } : undefined}
              />
            );
          })}
      </ul>
      <h2 className="section-title">Evaluación</h2>
      <ul className="list">
        <LinkItem
          to={`/e1/${module.position}/q`}
          label="Evaluación del tema"
          meta={quizLabel(module, summary)}
          badge={<IconQuiz small />}
        />
      </ul>
      <DraftMark />
    </Screen>
  );
}

export function LessonView({ modulePosition, lessonPosition }: { readonly modulePosition: number; readonly lessonPosition: number }) {
  const module = useModuleAt(modulePosition);
  const lesson = module?.lessons.find((item) => item.position === lessonPosition);
  const sections = lesson === undefined ? [] : [...lesson.sections].sort((a, b) => a.position - b.position);
  const [index, setIndex] = useState(0);
  const [saveFailed, setSaveFailed] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [earned, setEarned] = useState(0);
  // ¿Ya estaba leída al empezar esta visita? Decide si paga "primera vez" o "repaso" (D-13).
  const [startCompleted, setStartCompleted] = useState<boolean | null>(null);
  // Se abrió en la primera parte sin leer (no en la 1): retoma donde se quedó.
  const [resumed, setResumed] = useState(false);
  const seenThisVisit = useRef(new Set<string>());
  const rewarded = useRef(false);
  const sectionHeading = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);
  const section = sections[index];

  useEffect(() => {
    if (lesson === undefined) return;
    let alive = true;
    academyStore
      .listProgress()
      .then((all) => {
        if (!alive) return;
        const saved = all.find((item) => item.lessonKey === lesson.key);
        const done = saved?.completed === true;
        // Lección empezada y sin terminar: se abre en la primera parte que falta leer.
        if (saved !== undefined && !done) {
          const ordered = [...lesson.sections].sort((a, b) => a.position - b.position);
          const firstUnread = ordered.findIndex((item) => !saved.sectionsRead.includes(item.key));
          if (firstUnread > 0) {
            setIndex(firstUnread);
            setResumed(true);
          }
        }
        setStartCompleted(done);
      })
      .catch(() => {
        if (alive) setStartCompleted(false);
      });
    return () => {
      alive = false;
    };
  }, [lesson]);

  // RF-22: la sección que se muestra queda vista. Repetirla no cambia nada.
  // Espera a saber cómo empezó la visita, para no confundir una primera lectura con un repaso.
  useEffect(() => {
    if (module === undefined || lesson === undefined || section === undefined || startCompleted === null) return;
    let alive = true;
    seenThisVisit.current.add(section.key);
    academyStore
      .markSectionRead({
        moduleKey: module.key,
        lessonKey: lesson.key,
        sectionKey: section.key,
        allSectionKeys: lesson.sections.map((item) => item.key),
      })
      .then(async (progress) => {
        if (alive) setCompleted(progress.completed);
        // RF-25: monedas por leerla completa (primera vez) o por repasarla entera en esta visita.
        const repeat = startCompleted && lesson.sections.every((item) => seenThisVisit.current.has(item.key));
        const first = !startCompleted && progress.completed;
        if (rewarded.current || (!first && !repeat)) return;
        rewarded.current = true;
        const amount = await coins.rewardLesson(lesson.key, repeat);
        if (alive && amount > 0) setEarned(amount);
      })
      .catch(() => {
        if (alive) setSaveFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [module, lesson, section, startCompleted]);

  // Al cambiar de sección, el foco va a su título (lector de pantalla); no en la primera.
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    window.scrollTo(0, 0);
    sectionHeading.current?.focus({ preventScroll: true });
  }, [index]);

  if (module === undefined || lesson === undefined || section === undefined) return <Missing />;
  const last = index === sections.length - 1;

  return (
    <Screen heading={lesson.title} documentTitle={DOCUMENT_TITLE}>
      <div className="lesson-progress">
        <p className="small">
          Parte {index + 1} de {sections.length}
        </p>
        <StageStrip done={index} total={sections.length} current={index} />
      </div>
      {resumed && (
        <p className="notice notice--info">Sigues donde te quedaste. Para ver lo anterior, toca «Anterior».</p>
      )}
      {/* Mientras se sabe dónde se quedó, no se muestra la parte 1 para luego saltar. */}
      {startCompleted !== null && (
      <section className="stack" aria-labelledby={`${section.key}-title`}>
        <h2 className="section-title" id={`${section.key}-title`} ref={sectionHeading} tabIndex={-1}>
          {section.title ?? `Parte ${index + 1}`}
        </h2>
        {parseBody(section.bodyMd).map((block, blockIndex) =>
          block.kind === 'p' ? (
            <p key={blockIndex}>{block.text}</p>
          ) : (
            <ul className="plain-list" key={blockIndex}>
              {block.items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ),
        )}
      </section>
      )}
      {saveFailed && <NotSaved />}
      {last && completed && (
        <div className="earned">
          <p className="notice notice--success" role="status">
            Lección leída.{earned > 0 ? ` Ganaste ${earned} monedas.` : ''}
          </p>
          {/* El logro se "pega" como sticker (movimiento firma). El texto de arriba ya lo dice. */}
          {earned > 0 && (
            <span className="sticker" aria-hidden="true">
              +{earned}
            </span>
          )}
        </div>
      )}
      <div className="stack">
        {last ? (
          <button type="button" className="btn btn--primary" onClick={() => go(`/e1/${module.position}`)}>
            Terminar lección
          </button>
        ) : (
          <button type="button" className="btn btn--primary" onClick={() => setIndex(index + 1)}>
            Siguiente
          </button>
        )}
        {index > 0 && (
          <button type="button" className="btn btn--secondary" onClick={() => setIndex(index - 1)}>
            Anterior
          </button>
        )}
      </div>
      <DraftMark />
    </Screen>
  );
}

export function QuizView({ modulePosition }: { readonly modulePosition: number }) {
  const module = useModuleAt(modulePosition);
  const ids = useId();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(0);
  const [score, setScore] = useState<QuizScore | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const [earned, setEarned] = useState(0);
  const resultHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (score !== null) {
      window.scrollTo(0, 0);
      resultHeading.current?.focus({ preventScroll: true });
    }
  }, [score]);

  if (module === undefined) return <Missing />;
  const questions = [...module.questions].sort((a, b) => a.position - b.position);

  const submit = () => {
    const unanswered = questions.filter((question) => answers[question.key] === undefined).length;
    setMissing(unanswered);
    if (unanswered > 0) return;
    const result = scoreQuiz(questions, answers, module.passThresholdPct);
    setScore(result);
    setSaveFailed(false);
    academyStore
      .recordQuizAttempt({
        moduleKey: module.key,
        correct: result.correct,
        total: result.total,
        passed: result.passed,
        contentVersion: currentContent().version,
      })
      .catch(() => setSaveFailed(true));
    // RF-25: monedas solo al aprobar (D-13). Reprobar no paga nada.
    setEarned(0);
    if (result.passed) {
      void coins.rewardQuiz(module.key, result.correct, true).then(setEarned);
    }
  };

  if (score !== null) {
    return (
      <Screen heading={`Evaluación: ${module.title}`} documentTitle={DOCUMENT_TITLE}>
        <h2 className="section-title" ref={resultHeading} tabIndex={-1}>
          Acertaste {score.correct} de {score.total} ({score.pct} %)
        </h2>
        {score.passed ? (
          <div className="earned">
            <p className="notice notice--success" role="status">
              Aprobaste. Se necesita {module.passThresholdPct} %.{earned > 0 ? ` Ganaste ${earned} monedas.` : ''}
            </p>
            {earned > 0 && (
              <span className="sticker" aria-hidden="true">
                +{earned}
              </span>
            )}
          </div>
        ) : (
          <p className="notice notice--info">
            Aún no apruebas. Se necesita {module.passThresholdPct} %. Puedes intentarlo las veces que quieras.
          </p>
        )}
        {saveFailed && <NotSaved />}
        <h3 className="section-title">Revisa tus respuestas</h3>
        <ol className="feedback">
          {score.feedback.map((item, position) => {
            const question = questions.find((candidate) => candidate.key === item.questionKey);
            if (question === undefined) return null;
            const text = (key: string) => question.options.find((option) => option.key === key)?.text ?? '';
            return (
              <li
                className={`card feedback__item ${item.isCorrect ? 'feedback__item--ok' : 'feedback__item--bad'}`}
                key={item.questionKey}
              >
                <p className="feedback__label">Pregunta {position + 1}</p>
                <p className="feedback__prompt">{question.prompt}</p>
                {/* El estado va en palabras, no solo en color (RNF-9). */}
                <p className="feedback__status">{item.isCorrect ? '✓ Correcta' : '✗ Incorrecta'}</p>
                <p>
                  <span className="feedback__key">Tu respuesta:</span> {text(item.chosenKey)}
                </p>
                {!item.isCorrect && (
                  <p>
                    <span className="feedback__key">Respuesta correcta:</span> {text(item.correctKey)}
                  </p>
                )}
                {question.explanation !== undefined && <p className="feedback__explanation">{question.explanation}</p>}
              </li>
            );
          })}
        </ol>
        <div className="stack">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => {
              setAnswers({});
              setMissing(0);
              setScore(null);
            }}
          >
            Intentar otra vez
          </button>
          <button type="button" className="btn btn--secondary" onClick={() => go(`/e1/${module.position}`)}>
            Volver al tema
          </button>
        </div>
        <DraftMark />
      </Screen>
    );
  }

  return (
    <Screen heading={`Evaluación: ${module.title}`} documentTitle={DOCUMENT_TITLE}>
      <p className="lead">
        {questions.length} preguntas. Apruebas con {module.passThresholdPct} %. Puedes intentarlo las veces que quieras.
      </p>
      <form
        className="stack"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {questions.map((question, questionIndex) => (
          <fieldset className="fieldset" key={question.key}>
            <legend className="field__label">
              {questionIndex + 1}. {question.prompt}
            </legend>
            {[...question.options]
              .sort((a, b) => a.position - b.position)
              .map((option) => (
                <label className="check option" key={option.key}>
                  <input
                    type="radio"
                    name={`${ids}-${question.key}`}
                    checked={answers[question.key] === option.key}
                    onChange={() => setAnswers((current) => ({ ...current, [question.key]: option.key }))}
                  />
                  <span className="option__label">{option.text}</span>
                </label>
              ))}
          </fieldset>
        ))}
        {missing > 0 && (
          <p className="notice notice--warn" role="alert">
            {missing === 1 ? 'Falta responder 1 pregunta.' : `Faltan responder ${missing} preguntas.`}
          </p>
        )}
        <button type="submit" className="btn btn--primary">
          Ver mi resultado
        </button>
      </form>
      <DraftMark />
    </Screen>
  );
}
