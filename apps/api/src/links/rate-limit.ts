/**
 * Límite de tasa anónimo y presupuesto diario (`links-check.md` §7). En memoria: una sola instancia
 * (D-17, servidor local). Con varias instancias hará falta un almacén compartido.
 *
 * Privacidad (§8): la IP NUNCA se guarda en claro. La clave es `HMAC-SHA256(sal, IP)`; la sal es
 * aleatoria, vive solo en memoria y cambia cada día (UTC). Las IPv6 se agrupan por prefijo /64.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';

export interface RateWindow {
  readonly limit: number;
  readonly ms: number;
}

export interface RateDecision {
  readonly allowed: boolean;
  /** Del intervalo más restrictivo: para las cabeceras `RateLimit-*`. */
  readonly limit: number;
  readonly remaining: number;
  /** Segundos hasta que se reinicia el intervalo que manda. */
  readonly resetSeconds: number;
}

/** `2001:db8:a:b:c:d:e:f` → `2001:db8:a:b` (/64). IPv4 se queda igual. */
export function networkOf(ip: string): string {
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(ip);
  if (mapped?.[1] !== undefined) return mapped[1];
  if (isIP(ip) !== 6) return ip;
  const [head = '', tail = ''] = ip.toLowerCase().split('::');
  const left = head === '' ? [] : head.split(':');
  const right = tail === '' ? [] : tail.split(':');
  const missing = ip.includes('::') ? 8 - left.length - right.length : 0;
  const groups = [...left, ...Array<string>(missing).fill('0'), ...right].map((group) => group.replace(/^0+(?=.)/, ''));
  return groups.slice(0, 4).join(':');
}

const DAY_MS = 86_400_000;

export function createRateLimiter(windows: readonly RateWindow[], now: () => number = Date.now) {
  let saltDay = -1;
  let salt = Buffer.alloc(0);
  const counters = windows.map(() => new Map<string, { count: number; resetAt: number }>());
  let calls = 0;

  function keyOf(ip: string): string {
    const day = Math.floor(now() / DAY_MS);
    if (day !== saltDay) {
      saltDay = day;
      salt = randomBytes(32);
      // Sal nueva: las huellas de ayer ya no sirven. Se descartan.
      for (const counter of counters) counter.clear();
    }
    return createHmac('sha256', salt).update(networkOf(ip)).digest('base64url');
  }

  function prune(at: number): void {
    for (const counter of counters) {
      for (const [key, entry] of counter) if (entry.resetAt <= at) counter.delete(key);
    }
  }

  return {
    hit(ip: string): RateDecision {
      const at = now();
      calls += 1;
      if (calls % 500 === 0) prune(at);
      const key = keyOf(ip);
      const decisions: RateDecision[] = windows.map((window, index) => {
        const counter = counters[index] as Map<string, { count: number; resetAt: number }>;
        let entry = counter.get(key);
        if (entry === undefined || entry.resetAt <= at) {
          entry = { count: 0, resetAt: at + window.ms };
          counter.set(key, entry);
        }
        entry.count += 1;
        return {
          allowed: entry.count <= window.limit,
          limit: window.limit,
          remaining: Math.max(0, window.limit - entry.count),
          resetSeconds: Math.ceil((entry.resetAt - at) / 1000),
        };
      });
      const exceeded = decisions.filter((decision) => !decision.allowed);
      // Excedido: manda el que tarda más en reiniciarse (para `Retry-After`).
      if (exceeded.length > 0) return exceeded.reduce((a, b) => (b.resetSeconds > a.resetSeconds ? b : a));
      // Si no: el que deja menos peticiones.
      return decisions.reduce((a, b) => (b.remaining < a.remaining ? b : a));
    },
    /** Solo para pruebas: cuántas huellas hay en memoria. */
    size(): number {
      return Math.max(...counters.map((counter) => counter.size));
    },
  };
}

/** Presupuesto diario global de consultas a Google (UTC). Protege la cuota (§7). */
export function createDailyBudget(limit: number, now: () => number = Date.now) {
  let day = -1;
  let used = 0;
  return {
    /** `true` si queda presupuesto; lo consume. */
    take(): boolean {
      const today = Math.floor(now() / DAY_MS);
      if (today !== day) {
        day = today;
        used = 0;
      }
      if (used >= limit) return false;
      used += 1;
      return true;
    },
    secondsUntilReset(): number {
      return Math.ceil((DAY_MS - (now() % DAY_MS)) / 1000);
    },
  };
}
