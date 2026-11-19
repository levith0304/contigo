/**
 * Entrada de la app. Orden: estilos → navegación → pintado → acceso (no bloquea la ayuda;
 * IndexedDB puede tardar o quedar "blocked") → service worker tras `load`.
 */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './styles/app.css';
import { App } from './app/App';
import { applyAppearance, currentAppearance } from './appearance/apply';
import { registerServiceWorker } from './pwa/register-sw';
import { initTrustedTypes } from './security/trusted-types';
import { accessActions, startAccess } from './services/access';
import { startInstallCapture } from './services/install';
import { startNavigation } from './services/navigation';
import { listenToOtherTabs } from './shell/other-tabs';
import { guardBackForwardCache, leaveIfReturningFromHistory, quickExit } from './shell/quick-exit';

function start(): void {
  initTrustedTypes();
  applyAppearance(currentAppearance());
  // RF-15: Chromium avisa de que se puede instalar una sola vez y muy temprano.
  startInstallCapture();
  guardBackForwardCache();
  startNavigation();

  const root = document.getElementById('root');
  if (root !== null) {
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  }

  startAccess();
  // Salir o borrar en otra pestaña también cierra esta (revisión de seguridad, Fase 2).
  listenToOtherTabs({
    exit: () => quickExit(accessActions.lock),
    lock: () => accessActions.lock('manual'),
  });
  registerServiceWorker();
}

if (!leaveIfReturningFromHistory()) start();
