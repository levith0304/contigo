/**
 * Texto para las fuentes estándar del PDF (Courier) con `WinAnsiEncoding`.
 *
 * Cubre español completo: acentos, ñ, ü, ¿ y ¡ (Latin-1), comillas tipográficas, rayas y "…".
 * Lo que no existe en WinAnsi (emojis, otros alfabetos) se reemplaza por "?". Quitar los acentos
 * de una letra desconocida se intenta antes de rendirse (por ejemplo, "ő" → "o").
 */

/** Unicode → byte de WinAnsi en el rango 0x80–0x9F (donde difiere de Latin-1). */
const WIN_ANSI_EXTRA: Readonly<Record<number, number>> = {
  0x20ac: 0x80, // €
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85, // …
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91, // ‘
  0x2019: 0x92, // ’
  0x201c: 0x93, // “
  0x201d: 0x94, // ”
  0x2022: 0x95, // •
  0x2013: 0x96, // –
  0x2014: 0x97, // —
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
};

export const REPLACEMENT = 0x3f; // "?"

function byteFor(codePoint: number): number | null {
  if (codePoint >= 0x20 && codePoint <= 0x7e) return codePoint;
  if (codePoint >= 0xa0 && codePoint <= 0xff) return codePoint;
  return WIN_ANSI_EXTRA[codePoint] ?? null;
}

/** Bytes WinAnsi de una línea. Tabuladores y saltos se vuelven espacios: el texto ya viene partido. */
export function toWinAnsi(text: string): Uint8Array {
  const bytes: number[] = [];
  for (const char of text) {
    const codePoint = char.codePointAt(0) ?? REPLACEMENT;
    if (codePoint === 0x09 || codePoint === 0x0a || codePoint === 0x0d) {
      bytes.push(0x20);
      continue;
    }
    if (codePoint < 0x20 || (codePoint >= 0x7f && codePoint < 0xa0 && WIN_ANSI_EXTRA[codePoint] === undefined)) continue;
    const direct = byteFor(codePoint);
    if (direct !== null) {
      bytes.push(direct);
      continue;
    }
    // Letra con un diacrítico que WinAnsi no tiene: se intenta la letra base.
    const base = char.normalize('NFKD').replace(/\p{M}/gu, '');
    const fallback = base.length === 1 ? byteFor(base.codePointAt(0) ?? 0) : null;
    bytes.push(fallback ?? REPLACEMENT);
  }
  return new Uint8Array(bytes);
}

/** `true` si el texto tiene algo que se perderá al pasarlo a WinAnsi (para avisarlo en el PDF). */
export function hasUnsupported(text: string): boolean {
  const encoded = toWinAnsi(text);
  const questionMarksIn = [...text].filter((char) => char === '?').length;
  return encoded.filter((byte) => byte === REPLACEMENT).length > questionMarksIn;
}

/** Cadena literal de PDF: `(` + bytes con `\`, `(` y `)` escapados + `)`. */
export function pdfLiteral(text: string): Uint8Array {
  const raw = toWinAnsi(text);
  const out: number[] = [0x28];
  for (const byte of raw) {
    if (byte === 0x5c || byte === 0x28 || byte === 0x29) out.push(0x5c);
    out.push(byte);
  }
  out.push(0x29);
  return new Uint8Array(out);
}
