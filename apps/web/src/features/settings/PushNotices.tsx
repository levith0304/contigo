/** Ajustes → Avisos (RF-17). Activa o quita los avisos de contenido nuevo. */
import { useEffect, useState } from 'react';
import { disablePush, enablePush, pushStatus, type PushStatus } from '../../pwa/push';

export function PushNotices() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void pushStatus().then((value) => {
      if (active) setStatus(value);
    });
    return () => {
      active = false;
    };
  }, []);

  async function toggle(turnOn: boolean): Promise<void> {
    setBusy(true);
    setMessage(null);
    const result = turnOn ? await enablePush() : await disablePush();
    setStatus(await pushStatus());
    setMessage(result.ok ? (turnOn ? 'Avisos activados.' : 'Avisos desactivados.') : result.message);
    setBusy(false);
  }

  return (
    <>
      <h2 className="section-title">Avisos</h2>
      <p>
        Recibe un aviso cuando haya líneas de ayuda, guías o lecciones nuevas. El aviso solo dice "Aviso · Hay una
        novedad", con el ícono de la calculadora: no muestra el nombre de la app ni el tema.
      </p>
      {status === 'unsupported' && (
        <p className="notice notice--info">Este navegador no permite avisos. En iPhone funcionan solo con la app instalada.</p>
      )}
      {status === 'denied' && (
        <p className="notice notice--info">Los avisos están bloqueados para este sitio. Puedes permitirlos en los ajustes del navegador.</p>
      )}
      {status === 'off' && (
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void toggle(true)}>
          Activar avisos
        </button>
      )}
      {status === 'on' && (
        <button type="button" className="btn btn--secondary" disabled={busy} onClick={() => void toggle(false)}>
          Desactivar avisos
        </button>
      )}
      {message !== null && (
        <p className="field__hint" role="status">
          {message}
        </p>
      )}
    </>
  );
}
