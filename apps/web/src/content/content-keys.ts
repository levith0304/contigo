/**
 * Llaves PÚBLICAS de firma del contenido (ADR-003, RF-37). Llegan del build con
 * `VITE_CONTENT_PUBLIC_KEYS` (Base64 de 65 B, separadas por comas: más de una permite rotar).
 *
 * Vacío = la app NUNCA instala contenido descargado y se queda con el contenido base del build.
 * Falla cerrado: sin llave no hay forma de saber si un paquete es del equipo.
 */
const raw: string = (import.meta.env.VITE_CONTENT_PUBLIC_KEYS as string | undefined) ?? '';

export const CONTENT_PUBLIC_KEYS: readonly string[] = raw
  .split(',')
  .map((key) => key.trim())
  .filter((key) => key !== '');
