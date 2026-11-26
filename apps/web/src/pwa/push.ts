/**
 * Avisos push (RF-17, D-08): la persona los activa en Ajustes. Solo avisan de contenido nuevo y su
 * texto es siempre neutro (lo pone el service worker). Sin cuenta: a la API solo llega el endpoint del
 * servicio de push del navegador.
 *
 * En iPhone solo funcionan con la app instalada (iOS 16.4+); en el navegador no existe `PushManager`.
 */
export type PushStatus = 'unsupported' | 'denied' | 'off' | 'on';
export type PushResult = { ok: true } | { ok: false; message: string };

const UNAVAILABLE = 'No se pudieron activar los avisos. Intenta más tarde.';

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!pushSupported()) return null;
  return (await navigator.serviceWorker.getRegistration('/')) ?? null;
}

export async function pushStatus(): Promise<PushStatus> {
  const reg = await registration();
  if (reg === null) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return (await reg.pushManager.getSubscription()) === null ? 'off' : 'on';
}

/** `applicationServerKey` desde Base64url. */
export function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=');
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function sendEndpoint(method: 'POST' | 'DELETE', endpoint: string): Promise<boolean> {
  try {
    const res = await fetch('/v1/push/subscriptions', {
      method,
      credentials: 'omit',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function enablePush(): Promise<PushResult> {
  const reg = await registration();
  if (reg === null) return { ok: false, message: 'Este navegador no permite avisos. En iPhone, instala primero la app.' };

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return { ok: false, message: 'Los avisos quedaron sin permiso. Puedes cambiarlo en los ajustes del navegador.' };

  let publicKey: string;
  try {
    const res = await fetch('/v1/push/key', { credentials: 'omit', cache: 'no-cache' });
    if (!res.ok) return { ok: false, message: UNAVAILABLE };
    const body = (await res.json()) as { public_key?: unknown };
    if (typeof body.public_key !== 'string') return { ok: false, message: UNAVAILABLE };
    publicKey = body.public_key;
  } catch {
    return { ok: false, message: UNAVAILABLE };
  }

  try {
    const subscription =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
    if (await sendEndpoint('POST', subscription.endpoint)) return { ok: true };
    await subscription.unsubscribe();
    return { ok: false, message: UNAVAILABLE };
  } catch {
    return { ok: false, message: UNAVAILABLE };
  }
}

/** Quita la suscripción del navegador y, si hay red, también del servidor. Lo usa "Borrar mis datos". */
export async function disablePush(): Promise<PushResult> {
  const reg = await registration();
  const subscription = reg === null ? null : await reg.pushManager.getSubscription();
  if (subscription === null) return { ok: true };
  const { endpoint } = subscription;
  await subscription.unsubscribe().catch(() => false);
  await sendEndpoint('DELETE', endpoint);
  return { ok: true };
}
