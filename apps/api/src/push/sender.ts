/**
 * Suscripciones y envío de avisos (RF-17). Solo se guarda el endpoint: sin cuenta, sin IP, sin llaves
 * de cifrado (los avisos no llevan contenido, ver `vapid.ts`).
 *
 * Evento único decidido (D-08, 2026-11-25): el panel publica contenido nuevo → aviso a todos.
 * Un endpoint que el servicio de push da por muerto (404/410) se borra.
 */
import type { Pool } from 'pg';
import type { Vapid } from './vapid.ts';

const SEND_TIMEOUT_MS = 10_000;
const CONCURRENCY = 8;
/** 1 día: si el dispositivo está apagado más tiempo, el aviso ya no importa. */
const TTL_SECONDS = 86_400;

export async function saveSubscription(pool: Pool, endpoint: string): Promise<void> {
  await pool.query('INSERT INTO push_subscriptions (endpoint) VALUES ($1) ON CONFLICT (endpoint) DO NOTHING', [endpoint]);
}

export async function deleteSubscription(pool: Pool, endpoint: string): Promise<void> {
  await pool.query('DELETE FROM push_subscriptions WHERE endpoint = $1', [endpoint]);
}

export interface SendReport {
  readonly sent: number;
  readonly removed: number;
  readonly failed: number;
}

/** Despierta a cada dispositivo suscrito y devuelve el recuento. Un envío fallido no corta los demás. */
export async function notifyAll(pool: Pool, vapid: Vapid, fetcher: typeof fetch = fetch): Promise<SendReport> {
  const { rows } = await pool.query<{ endpoint: string }>('SELECT endpoint FROM push_subscriptions ORDER BY id');
  let sent = 0;
  let removed = 0;
  let failed = 0;
  const queue = rows.map((row) => row.endpoint);

  async function worker(): Promise<void> {
    for (let endpoint = queue.shift(); endpoint !== undefined; endpoint = queue.shift()) {
      try {
        const response = await fetcher(endpoint, {
          method: 'POST',
          headers: { TTL: String(TTL_SECONDS), Urgency: 'normal', Authorization: vapid.authorization(endpoint) },
          redirect: 'manual',
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
        await response.body?.cancel();
        if (response.status >= 200 && response.status < 300) {
          sent += 1;
          await pool.query('UPDATE push_subscriptions SET last_sent_at = now() WHERE endpoint = $1', [endpoint]);
        } else if (response.status === 404 || response.status === 410) {
          removed += 1;
          await deleteSubscription(pool, endpoint);
        } else {
          failed += 1;
        }
      } catch {
        failed += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length) }, () => worker()));
  return { sent, removed, failed };
}
