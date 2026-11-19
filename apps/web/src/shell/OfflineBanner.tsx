/** Banda sin conexión (RF-36, RNF-7; §14.1). Informa; nunca bloquea nada. */
import { useSyncExternalStore } from 'react';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

export function OfflineBanner() {
  const online = useSyncExternalStore(subscribe, () => window.navigator.onLine);
  if (online) return null;
  return (
    <div className="offline" role="status">
      Sin internet. Las guías y las líneas de ayuda siguen disponibles.
    </div>
  );
}
