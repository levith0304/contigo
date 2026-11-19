/**
 * Escritor mínimo de PDF 1.4 (RF-09, D-10). Sin dependencias, sin red y sin cifrado (D-10).
 *
 * - Fuentes estándar Courier y Courier-Bold con `WinAnsiEncoding`: no se incrusta ninguna fuente.
 * - Imágenes JPEG incrustadas tal cual (`/DCTDecode`): no hace falta decodificarlas.
 * - Los flujos de texto van sin comprimir. El tamaño lo dominan las imágenes, que ya son JPEG.
 * - Devuelve los bytes en partes para no copiar todo en un solo arreglo (20 imágenes de 3 MB).
 */
import { pdfLiteral } from './winansi';

export const A4 = { width: 595.28, height: 841.89 } as const;

export interface PdfImage {
  /** JPEG RGB (lo que produce un canvas). */
  readonly jpeg: Uint8Array;
  readonly width: number;
  readonly height: number;
}

export type PdfOp =
  | { readonly op: 'text'; readonly x: number; readonly y: number; readonly size: number; readonly bold: boolean; readonly text: string }
  | { readonly op: 'image'; readonly image: number; readonly x: number; readonly y: number; readonly width: number; readonly height: number }
  | { readonly op: 'rule'; readonly x1: number; readonly x2: number; readonly y: number; readonly color?: Rgb }
  /** Rectángulo de adorno (Fase 5, formatos de pago): relleno o solo borde. Nunca lleva texto. */
  | {
      readonly op: 'rect';
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly fill?: Rgb;
      readonly stroke?: Rgb;
      readonly lineWidth?: number;
    };

/** Color RGB, cada canal de 0 a 1. */
export type Rgb = readonly [number, number, number];

export interface PdfDocument {
  readonly pages: ReadonlyArray<ReadonlyArray<PdfOp>>;
  readonly images: ReadonlyArray<PdfImage>;
  /** Título neutro del documento (metadatos). */
  readonly title: string;
  readonly createdAt: Date;
}

const encoder = new TextEncoder();
const ascii = (text: string): Uint8Array => encoder.encode(text);
const num = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(2));

/** `D:AAAAMMDDHHmmSS+hh'mm'` en hora local. */
export function pdfDate(date: Date): string {
  const pad = (value: number): string => String(Math.abs(value)).padStart(2, '0');
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? '+' : '-';
  return (
    `D:${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}` +
    `${sign}${pad(Math.trunc(offset / 60))}'${pad(offset % 60)}'`
  );
}

const channel = (value: number): string => Math.min(1, Math.max(0, value)).toFixed(3);
const rgb = (color: Rgb): string => color.map(channel).join(' ');

function contentStream(ops: ReadonlyArray<PdfOp>): Uint8Array[] {
  const parts: Uint8Array[] = [];
  for (const op of ops) {
    if (op.op === 'text') {
      parts.push(ascii(`BT /${op.bold ? 'F2' : 'F1'} ${num(op.size)} Tf ${num(op.x)} ${num(op.y)} Td `));
      parts.push(pdfLiteral(op.text));
      parts.push(ascii(' Tj ET\n'));
    } else if (op.op === 'image') {
      parts.push(ascii(`q ${num(op.width)} 0 0 ${num(op.height)} ${num(op.x)} ${num(op.y)} cm /Im${op.image} Do Q\n`));
    } else if (op.op === 'rule') {
      const color = op.color === undefined ? '' : `${rgb(op.color)} RG `;
      parts.push(ascii(`q ${color}0.5 w ${num(op.x1)} ${num(op.y)} m ${num(op.x2)} ${num(op.y)} l S Q\n`));
    } else {
      const fill = op.fill === undefined ? '' : `${rgb(op.fill)} rg `;
      const stroke = op.stroke === undefined ? '' : `${rgb(op.stroke)} RG ${num(op.lineWidth ?? 1)} w `;
      const paint = op.fill !== undefined && op.stroke !== undefined ? 'B' : op.fill !== undefined ? 'f' : 'S';
      parts.push(ascii(`q ${fill}${stroke}${num(op.x)} ${num(op.y)} ${num(op.width)} ${num(op.height)} re ${paint} Q\n`));
    }
  }
  return parts;
}

const length = (parts: ReadonlyArray<Uint8Array>): number => parts.reduce((total, part) => total + part.byteLength, 0);

/**
 * Objetos: 1 catálogo, 2 árbol de páginas, 3 Courier, 4 Courier-Bold, 5 información; después las
 * imágenes; después, por página, el objeto de página y su contenido.
 */
export function writePdf(doc: PdfDocument): Uint8Array[] {
  const out: Uint8Array[] = [];
  const offsets: number[] = [];
  let position = 0;
  const push = (part: Uint8Array): void => {
    out.push(part);
    position += part.byteLength;
  };
  const object = (id: number, body: Uint8Array[]): void => {
    offsets[id] = position;
    push(ascii(`${id} 0 obj\n`));
    for (const part of body) push(part);
    push(ascii('\nendobj\n'));
  };

  const firstImage = 6;
  const firstPage = firstImage + doc.images.length;
  const pageIds = doc.pages.map((_, index) => firstPage + index * 2);
  const objectCount = firstPage + doc.pages.length * 2;

  // Cabecera con un comentario binario: los lectores tratan el archivo como binario.
  push(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  object(1, [ascii('<< /Type /Catalog /Pages 2 0 R >>')]);
  object(2, [ascii(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${doc.pages.length} >>`)]);
  object(3, [ascii('<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>')]);
  object(4, [ascii('<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>')]);
  const date = pdfDate(doc.createdAt);
  object(5, [ascii('<< /Title '), pdfLiteral(doc.title), ascii(` /CreationDate (${date}) /ModDate (${date}) >>`)]);

  doc.images.forEach((image, index) => {
    object(firstImage + index, [
      ascii(
        `<< /Type /XObject /Subtype /Image /Width ${image.width} /Height ${image.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.jpeg.byteLength} >>\nstream\n`,
      ),
      image.jpeg,
      ascii('\nendstream'),
    ]);
  });

  const xobjects = doc.images.map((_, index) => `/Im${index} ${firstImage + index} 0 R`).join(' ');
  doc.pages.forEach((ops, index) => {
    const pageId = pageIds[index] as number;
    const contentId = pageId + 1;
    const used = new Set(ops.flatMap((op) => (op.op === 'image' ? [op.image] : [])));
    const resources =
      `<< /Font << /F1 3 0 R /F2 4 0 R >>` +
      (used.size > 0 ? ` /XObject << ${xobjects} >>` : '') +
      ' >>';
    object(pageId, [
      ascii(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(A4.width)} ${num(A4.height)}] ` +
          `/Resources ${resources} /Contents ${contentId} 0 R >>`,
      ),
    ]);
    const stream = contentStream(ops);
    object(contentId, [ascii(`<< /Length ${length(stream)} >>\nstream\n`), ...stream, ascii('\nendstream')]);
  });

  const xref = position;
  const rows = [`xref\n0 ${objectCount}\n`, '0000000000 65535 f\r\n'];
  for (let id = 1; id < objectCount; id += 1) {
    rows.push(`${String(offsets[id]).padStart(10, '0')} 00000 n\r\n`);
  }
  push(ascii(rows.join('')));
  push(ascii(`trailer\n<< /Size ${objectCount} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return out;
}
