/**
 * Mis monedas (`/#/e2`; RF-25 a RF-27). Pública, sin PIN y sin conexión.
 * - Saldo = suma del historial (AC-5.3). Si la cadena de huellas no cuadra, se avisa y no se gasta.
 * - Tienda: 3 formatos de 50 monedas. Los gratuitos siempre disponibles (AC-5.4).
 * - Sin dinero real, sin comprar monedas, sin nada aleatorio (AC-5.5).
 */
import { useEffect, useRef, useState } from 'react';
import { REWARDS } from '../../core/coins';
import type { CoinEntry } from '../../core/storage';
import { currentContent, formatText } from '../../services/content';
import { FREE_FORMAT_OPTIONS, PAID_FORMATS, paidFormat, type PaidFormat } from '../../content/formats';
import { coins, useCoins, type UnlockResult } from '../../services/coins';
import { navigator } from '../../services/navigation';
import { Screen } from '../../ui/Screen';

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function showDay(day: string): string {
  const [year, month, date] = day.split('-');
  return `${Number(date)} ${MONTHS[Number(month) - 1] ?? ''} ${year}`;
}

function lessonTitle(key: string): string {
  for (const module of currentContent().modules) {
    const lesson = module.lessons.find((item) => item.key === key);
    if (lesson !== undefined) return lesson.title;
  }
  return 'Lección';
}

function moduleTitle(key: string): string {
  return currentContent().modules.find((module) => module.key === key)?.title ?? 'Tema';
}

export function describeEntry(entry: CoinEntry): string {
  switch (entry.kind) {
    case 'earn_lesson_first':
      return `Lección leída: ${lessonTitle(entry.refKey)}`;
    case 'earn_lesson_repeat':
      return `Lección repasada: ${lessonTitle(entry.refKey)}`;
    case 'earn_quiz_first':
      return `Evaluación aprobada: ${moduleTitle(entry.refKey)}`;
    case 'earn_quiz_repeat':
      return `Evaluación repasada: ${moduleTitle(entry.refKey)}`;
    case 'spend_format':
      return `Formato desbloqueado: ${formatText(entry.refKey, paidFormat(entry.refKey) ?? { label: 'Formato', detail: '' }).label}`;
  }
}

const RESULT_TEXT: Readonly<Record<Exclude<UnlockResult, 'unlocked'>, string>> = {
  owned: 'Ese formato ya estaba desbloqueado.',
  insufficient: 'Todavía no tienes monedas suficientes.',
  tampered: 'No se puede desbloquear: el historial de monedas fue modificado fuera de la app.',
  'not-for-sale': 'Ese formato no está disponible.',
  failed: 'No se pudo guardar en este teléfono. Intenta de nuevo.',
};

export function CoinsScreen() {
  const data = useCoins();
  const [confirming, setConfirming] = useState<PaidFormat | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const messageRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (message !== null) messageRef.current?.focus();
  }, [message]);

  const confirm = async (format: PaidFormat) => {
    setBusy(true);
    const result = await coins.unlock(format.key);
    setBusy(false);
    setConfirming(null);
    setMessage(
      result === 'unlocked'
        ? { ok: true, text: `Listo: «${format.label}» ya aparece al preparar tu denuncia.` }
        : { ok: false, text: RESULT_TEXT[result] },
    );
    data.reload();
  };

  const history = [...data.entries].sort((a, b) => b.seq - a.seq);

  return (
    <Screen heading="Mis monedas" documentTitle="Aprender">
      {data.unavailable ? (
        <p className="notice notice--info">No se pudieron leer tus monedas en este teléfono.</p>
      ) : (
        <p className="intro balance">
          Tienes <strong>{data.loaded ? data.balance : '…'}</strong> monedas.
        </p>
      )}
      {data.intact === false && (
        <p className="notice notice--warn" role="alert">
          El historial de monedas fue modificado fuera de la app. Mientras tanto no se pueden desbloquear formatos.
        </p>
      )}
      <details>
        <summary>Cómo se ganan</summary>
        <ul className="plain-list">
          <li>Leer completa una lección: {REWARDS.lessonFirst} monedas la primera vez.</li>
          <li>Aprobar la evaluación de un tema: {REWARDS.quizPerCorrect} por cada acierto la primera vez.</li>
          <li>Repasar una lección o volver a aprobar: {REWARDS.lessonRepeat} monedas, hasta {REWARDS.dailyRepeatCap} al día.</li>
          <li>Las monedas no se compran y no valen dinero.</li>
        </ul>
      </details>

      {message !== null && (
        <p
          ref={messageRef}
          tabIndex={-1}
          className={message.ok ? 'notice notice--success' : 'notice notice--info'}
          role="status"
        >
          {message.text}
        </p>
      )}

      <h2 className="section-title">Formatos de denuncia</h2>
      <p className="small">Todos dicen exactamente lo mismo. Solo cambia cómo se ven.</p>
      <ul className="list">
        {FREE_FORMAT_OPTIONS.map((option) => ({ ...option, ...formatText(option.style, option) })).map((format) => (
          <li className="list__item" key={format.style}>
            <span className="list__link">
              <span className="list__text">
                {format.label}
                <span className="list__desc">{format.detail}</span>
              </span>
              <span className="list__meta">Gratis</span>
            </span>
          </li>
        ))}
      </ul>
      <ul className="list">
        {PAID_FORMATS.map((option) => ({ ...option, ...formatText(option.key, option) })).map((format) => {
          const owned = data.unlocked.has(format.key);
          const missing = Math.max(0, format.price - data.balance);
          return (
            <li className="list__item shop-item" key={format.key}>
              <span className="list__text">
                {format.label}
                <span className="list__desc">{format.detail}</span>
              </span>
              {owned ? (
                <p className="small">Desbloqueado.</p>
              ) : confirming?.key === format.key ? (
                <div className="stack">
                  <p>
                    ¿Desbloquear «{format.label}» por {format.price} monedas? No se puede deshacer.
                  </p>
                  <button type="button" className="btn btn--primary" disabled={busy} onClick={() => void confirm(format)}>
                    Sí, desbloquear
                  </button>
                  <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => setConfirming(null)}>
                    Cancelar
                  </button>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    className="btn btn--secondary"
                    disabled={!data.loaded || data.unavailable || data.intact !== true || missing > 0}
                    onClick={() => {
                      setMessage(null);
                      setConfirming(format);
                    }}
                  >
                    Desbloquear por {format.price} monedas
                  </button>
                  {missing > 0 && data.loaded && <p className="small">Te faltan {missing} monedas.</p>}
                </>
              )}
            </li>
          );
        })}
      </ul>

      <h2 className="section-title">Historial</h2>
      {history.length === 0 ? (
        <p>Todavía no tienes movimientos. Lee una lección en Aprender para ganar tus primeras monedas.</p>
      ) : (
        <ul className="list ledger">
          {history.map((entry) => (
            <li className="list__item ledger__row" key={entry.entryId}>
              <span className="ledger__text">
                {describeEntry(entry)}
                <span className="list__desc">{showDay(entry.occurredOn)}</span>
              </span>
              <strong className={entry.amount > 0 ? 'ledger__amount' : 'ledger__amount ledger__amount--spend'}>
                {entry.amount > 0 ? `+${entry.amount}` : `−${Math.abs(entry.amount)}`}
              </strong>
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="btn btn--secondary" onClick={() => navigator.go('/e1')}>
        Ir a Aprender
      </button>
    </Screen>
  );
}
