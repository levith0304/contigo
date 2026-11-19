/**
 * Hora del "registro iniciado" de RF-01. Solo en memoria (fase-1-decisiones: sin borrador
 * sellado): no se escribe en IndexedDB, localStorage, sessionStorage ni la URL. Se pierde con
 * Salir, recarga o cierre. Se conserva la PRIMERA hora capturada (§5.4).
 */
let capturedAt: Date | null = null;

export function captureIncidentTime(now: Date = new Date()): void {
  capturedAt ??= now;
}

export function incidentTime(): Date | null {
  return capturedAt;
}

/** Solo para pruebas. */
export function resetIncidentTime(): void {
  capturedAt = null;
}

const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'] as const;

/**
 * `6 nov 2026, 9:14 p. m.` con tabla propia (§6.3): `Intl` varía entre navegadores.
 * Hora local del dispositivo.
 */
export function formatIncidentTime(date: Date): string {
  const hours = date.getHours();
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const suffix = hours < 12 ? 'a. m.' : 'p. m.';
  return `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}, ${h12}:${minutes} ${suffix}`;
}
