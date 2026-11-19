/**
 * Conecta el controlador con los eventos del navegador (contrato §10.2). Sin React.
 * `visibilitychange` y `pagehide` actúan de forma síncrona, antes de pintar.
 */
import type { AccessController } from './access-controller';

/** Lo mínimo que se usa de `document` y `window`. Permite probarlo sin navegador. */
export interface BrowserEventSources {
  document: Pick<Document, 'visibilityState' | 'addEventListener' | 'removeEventListener'>;
  window: Pick<Window, 'addEventListener' | 'removeEventListener'>;
}

export function bindAccessToBrowser(
  controller: AccessController,
  sources: BrowserEventSources = { document, window },
): () => void {
  const { document: doc, window: win } = sources;

  const onVisibility = (): void => {
    if (doc.visibilityState === 'hidden') controller.notifyHidden();
    else controller.notifyVisible();
  };
  const onLeave = (): void => {
    controller.lock('pagehide');
  };
  const onActivity = (): void => {
    controller.notifyActivity();
  };
  const activityOptions: AddEventListenerOptions = { capture: true, passive: true };

  doc.addEventListener('visibilitychange', onVisibility);
  doc.addEventListener('freeze', onLeave);
  win.addEventListener('pagehide', onLeave);
  win.addEventListener('pageshow', onVisibility);
  win.addEventListener('pointerdown', onActivity, activityOptions);
  win.addEventListener('keydown', onActivity, activityOptions);

  onVisibility();

  return () => {
    doc.removeEventListener('visibilitychange', onVisibility);
    doc.removeEventListener('freeze', onLeave);
    win.removeEventListener('pagehide', onLeave);
    win.removeEventListener('pageshow', onVisibility);
    win.removeEventListener('pointerdown', onActivity, activityOptions);
    win.removeEventListener('keydown', onActivity, activityOptions);
  };
}
