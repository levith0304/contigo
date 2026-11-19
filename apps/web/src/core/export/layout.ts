/**
 * Maquetación del PDF del expediente (RF-09). Función pura: datos → páginas. Sin DOM.
 *
 * Courier tiene ancho fijo (600/1000 del tamaño), así que el ajuste de línea es exacto sin tablas
 * de medidas. Orden cronológico, como la línea de tiempo (RF-07).
 */
import { A4, type PdfDocument, type PdfImage, type PdfOp } from './pdf-writer';
import { hasUnsupported } from './winansi';

export interface ReportEvidenceImage {
  readonly kind: 'image';
  readonly name?: string;
  readonly sizeBytes?: number;
  readonly sha256?: string;
  /** `null`: no se incluyó (la usuaria lo eligió, o no se pudo convertir). */
  readonly image: PdfImage | null;
  readonly omittedReason?: 'excluded' | 'failed';
}

export interface ReportEvidenceLink {
  readonly kind: 'link';
  readonly url: string;
}

export type ReportEvidence = ReportEvidenceImage | ReportEvidenceLink;

export interface ReportIncident {
  readonly occurredAt: Date;
  readonly createdAt: Date;
  readonly description: string;
  readonly platform?: string;
  readonly aggressor?: { readonly username?: string; readonly link?: string };
  readonly evidences: readonly ReportEvidence[];
}

export interface ReportData {
  readonly generatedAt: Date;
  readonly incidents: readonly ReportIncident[];
}

export interface LayoutOptions {
  /** Fecha y hora legibles, en hora local (la misma tabla que la app). */
  readonly formatDate: (date: Date) => string;
}

const MARGIN_X = 50;
const MARGIN_TOP = 60;
const MARGIN_BOTTOM = 60;
const CONTENT_WIDTH = A4.width - MARGIN_X * 2;
const BODY = 10;
const SMALL = 8;
const HEADING = 13;
const CHAR_WIDTH = 0.6;
/** Una imagen no ocupa más de esta fracción del alto útil, para que quepa con su pie. */
const MAX_IMAGE_HEIGHT = (A4.height - MARGIN_TOP - MARGIN_BOTTOM) * 0.75;

const lineHeight = (size: number): number => size * 1.35;

/** Ajusta un texto a `width` caracteres, respetando sus saltos de línea y partiendo palabras largas. */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, '\n').split('\n')) {
    const words = paragraph.split(/[ \t]+/).filter((word) => word !== '');
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let line = '';
    for (let word of words) {
      while ([...word].length > width) {
        const room = line === '' ? width : width - [...line].length - 1;
        if (room <= 0) {
          lines.push(line);
          line = '';
          continue;
        }
        const chars = [...word];
        const head = chars.slice(0, room).join('');
        lines.push(line === '' ? head : `${line} ${head}`);
        line = '';
        word = chars.slice(room).join('');
      }
      if (line === '') line = word;
      else if ([...line].length + 1 + [...word].length <= width) line = `${line} ${word}`;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function layoutReport(data: ReportData, { formatDate }: LayoutOptions): PdfDocument {
  const pages: PdfOp[][] = [];
  const images: PdfImage[] = [];
  let ops: PdfOp[] = [];
  let y = 0;

  const newPage = (): void => {
    ops = [];
    pages.push(ops);
    y = A4.height - MARGIN_TOP;
  };
  const room = (): number => y - MARGIN_BOTTOM;
  const ensure = (height: number): void => {
    if (room() < height) newPage();
  };

  const text = (value: string, size = BODY, bold = false, indent = 0): void => {
    const width = Math.floor((CONTENT_WIDTH - indent) / (size * CHAR_WIDTH));
    for (const line of wrap(value, width)) {
      ensure(lineHeight(size));
      y -= lineHeight(size);
      if (line !== '') ops.push({ op: 'text', x: MARGIN_X + indent, y, size, bold, text: line });
    }
  };
  const gap = (height: number): void => {
    if (room() > height) y -= height;
  };
  const labelled = (label: string, value: string): void => {
    text(label, BODY, true);
    text(value, BODY, false, 12);
  };

  newPage();
  // ---------- Portada ----------
  text('Registro de incidentes', 18, true);
  gap(6);
  text(`Generado el ${formatDate(data.generatedAt)} (hora del teléfono).`);
  text(`Incidentes incluidos: ${data.incidents.length}.`);
  gap(6);
  text(
    'Este documento se generó en el teléfono, sin internet y sin enviar datos a ningún servidor. ' +
      'No está cifrado: cualquiera que lo abra puede leerlo.',
    SMALL,
  );
  text(
    'Las imágenes se convirtieron a JPEG y se les quitaron los metadatos (como la ubicación). ' +
      'El código SHA-256 de cada imagen corresponde al archivo original guardado en la app.',
    SMALL,
  );
  const allText = data.incidents
    .flatMap((incident) => [incident.description, incident.platform ?? '', incident.aggressor?.username ?? ''])
    .join('\n');
  if (hasUnsupported(allText)) {
    text('Algunos símbolos (por ejemplo, emojis) no se pueden mostrar en este PDF y aparecen como "?".', SMALL);
  }

  // ---------- Incidentes ----------
  data.incidents.forEach((incident, index) => {
    gap(10);
    ensure(lineHeight(HEADING) * 3);
    ops.push({ op: 'rule', x1: MARGIN_X, x2: A4.width - MARGIN_X, y: y - 4 });
    y -= 8;
    text(`${index + 1}. ${formatDate(incident.occurredAt)}`, HEADING, true);
    // Sin punto final: la fecha ya termina en "a. m." o "p. m.".
    text(`Guardado en la app el ${formatDate(incident.createdAt)}`, SMALL);
    gap(4);
    if (incident.platform !== undefined) labelled('Dónde pasó:', incident.platform);
    labelled('Qué pasó:', incident.description);
    if (incident.aggressor !== undefined) {
      const who = [incident.aggressor.username, incident.aggressor.link].filter(
        (part): part is string => part !== undefined,
      );
      labelled('Quién lo hizo:', who.join('\n'));
    }

    if (incident.evidences.length === 0) {
      labelled('Evidencias:', 'Ninguna.');
      return;
    }
    text(`Evidencias (${incident.evidences.length}):`, BODY, true);
    incident.evidences.forEach((evidence, position) => {
      const label = `Evidencia ${position + 1}`;
      if (evidence.kind === 'link') {
        text(`${label}: enlace`, BODY, false, 12);
        text(evidence.url, SMALL, false, 24);
        return;
      }
      const details = [evidence.name, evidence.sizeBytes === undefined ? undefined : formatBytes(evidence.sizeBytes)]
        .filter((part): part is string => part !== undefined)
        .join(' · ');
      const caption = () => {
        text(`${label}: imagen${details === '' ? '' : ` (${details})`}`, BODY, false, 12);
        if (evidence.sha256 !== undefined) text(`SHA-256 del original: ${evidence.sha256}`, SMALL, false, 24);
      };
      if (evidence.image === null) {
        caption();
        text(
          evidence.omittedReason === 'failed'
            ? 'No se pudo incluir la imagen en el PDF. Sigue guardada en la app.'
            : 'Imagen no incluida en este PDF. Sigue guardada en la app.',
          SMALL,
          false,
          24,
        );
        return;
      }
      const scale = Math.min(1, (CONTENT_WIDTH - 12) / evidence.image.width, MAX_IMAGE_HEIGHT / evidence.image.height);
      const width = evidence.image.width * scale;
      const height = evidence.image.height * scale;
      const captionHeight = lineHeight(BODY) + (evidence.sha256 === undefined ? 0 : lineHeight(SMALL) * 2);
      ensure(height + captionHeight + 8);
      caption();
      y -= height + 4;
      images.push(evidence.image);
      ops.push({ op: 'image', image: images.length - 1, x: MARGIN_X + 12, y, width, height });
      y -= 4;
    });
  });

  // ---------- Pie de página ----------
  const total = pages.length;
  pages.forEach((page, index) => {
    page.push({
      op: 'text',
      x: MARGIN_X,
      y: MARGIN_BOTTOM / 2,
      size: SMALL,
      bold: false,
      text: `Página ${index + 1} de ${total} · Generado el ${formatDate(data.generatedAt)}`,
    });
  });

  return { pages, images, title: 'Documento', createdAt: data.generatedAt };
}
