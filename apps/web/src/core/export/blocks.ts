/**
 * Maquetación por bloques con estilos intercambiables (RF-10, RF-12). Función pura.
 *
 * El CONTENIDO (la lista de bloques) es el mismo para todos los formatos; el ESTILO decide tamaños,
 * espacios, márgenes y el pie de página. Así "mismo contenido y estructura, solo cambia la
 * presentación" (AC-3.2) se cumple por construcción.
 *
 * Courier tiene ancho fijo (600/1000 del tamaño): el ajuste de línea es exacto sin tablas.
 */
import { wrap } from './layout';
import { A4, type PdfDocument, type PdfImage, type PdfOp, type Rgb } from './pdf-writer';

export type Block =
  | { readonly type: 'title'; readonly text: string }
  | { readonly type: 'heading'; readonly text: string }
  | { readonly type: 'paragraph'; readonly text: string; readonly small?: boolean; readonly bold?: boolean; readonly indent?: number }
  | { readonly type: 'field'; readonly label: string; readonly value: string }
  | { readonly type: 'image'; readonly image: PdfImage; readonly caption: string }
  | { readonly type: 'rule' };

export interface BlockStyle {
  readonly body: number;
  readonly small: number;
  readonly heading: number;
  readonly title: number;
  /** Alto de línea = tamaño × factor. */
  readonly lineFactor: number;
  readonly marginX: number;
  readonly marginY: number;
  /** Espacio antes de cada encabezado. */
  readonly sectionGap: number;
  /** Pie de cada página. Recibe página y total. */
  readonly footer: (page: number, total: number) => string;
  /** Título de los metadatos del PDF. */
  readonly metaTitle: string;
  /**
   * Adornos de los formatos de pago (Fase 5, RF-26). SOLO dibujan: nunca cambian ni agregan texto,
   * así el contenido es idéntico al de los gratuitos (AC-5.4).
   */
  readonly decoration?: {
    /** Franja de color arriba de cada página. */
    readonly band?: Rgb;
    /** Borde alrededor de cada página. */
    readonly frame?: Rgb;
    /** Color de las líneas separadoras. */
    readonly ruleColor?: Rgb;
  };
}

const CHAR_WIDTH = 0.6;
const INDENT = 14;

export function renderBlocks(blocks: readonly Block[], style: BlockStyle, createdAt: Date): PdfDocument {
  const contentWidth = A4.width - style.marginX * 2;
  const pages: PdfOp[][] = [];
  const images: PdfImage[] = [];
  let ops: PdfOp[] = [];
  let y = 0;
  const lineHeight = (size: number): number => size * style.lineFactor;

  const newPage = (): void => {
    ops = [];
    pages.push(ops);
    y = A4.height - style.marginY;
  };
  const room = (): number => y - style.marginY;
  const ensure = (height: number): void => {
    if (room() < height) newPage();
  };
  const lines = (text: string, size: number, bold: boolean, indent: number): void => {
    const width = Math.floor((contentWidth - indent) / (size * CHAR_WIDTH));
    for (const line of wrap(text, width)) {
      ensure(lineHeight(size));
      y -= lineHeight(size);
      if (line !== '') ops.push({ op: 'text', x: style.marginX + indent, y, size, bold, text: line });
    }
  };

  newPage();
  for (const block of blocks) {
    switch (block.type) {
      case 'title':
        lines(block.text, style.title, true, 0);
        y -= style.sectionGap / 2;
        break;
      case 'heading':
        // Un encabezado no queda solo al pie de una página.
        ensure(lineHeight(style.heading) + lineHeight(style.body) * 2 + style.sectionGap);
        y -= style.sectionGap;
        lines(block.text, style.heading, true, 0);
        break;
      case 'paragraph':
        lines(block.text, block.small === true ? style.small : style.body, block.bold === true, block.indent ?? 0);
        break;
      case 'field':
        ensure(lineHeight(style.body) * 2);
        lines(block.label, style.body, true, INDENT);
        lines(block.value, style.body, false, INDENT * 2);
        break;
      case 'rule':
        ensure(12);
        y -= 6;
        ops.push({
          op: 'rule',
          x1: style.marginX,
          x2: A4.width - style.marginX,
          y,
          ...(style.decoration?.ruleColor === undefined ? {} : { color: style.decoration.ruleColor }),
        });
        y -= 6;
        break;
      case 'image': {
        const maxHeight = (A4.height - style.marginY * 2) * 0.7;
        const scale = Math.min(1, (contentWidth - INDENT) / block.image.width, maxHeight / block.image.height);
        const width = block.image.width * scale;
        const height = block.image.height * scale;
        ensure(height + lineHeight(style.body) + 8);
        lines(block.caption, style.body, true, INDENT);
        y -= height + 4;
        images.push(block.image);
        ops.push({ op: 'image', image: images.length - 1, x: style.marginX + INDENT, y, width, height });
        y -= 4;
        break;
      }
    }
  }

  const total = pages.length;
  const decoration = style.decoration;
  for (const page of pages) {
    // Adornos primero: el texto queda encima.
    const shapes: PdfOp[] = [];
    if (decoration?.band !== undefined) {
      shapes.push({ op: 'rect', x: 0, y: A4.height - 18, width: A4.width, height: 18, fill: decoration.band });
    }
    if (decoration?.frame !== undefined) {
      shapes.push({ op: 'rect', x: 24, y: 24, width: A4.width - 48, height: A4.height - 48, stroke: decoration.frame, lineWidth: 1.5 });
    }
    page.unshift(...shapes);
  }
  pages.forEach((page, index) => {
    page.push({
      op: 'text',
      x: style.marginX,
      y: style.marginY / 2,
      size: style.small,
      bold: false,
      text: style.footer(index + 1, total),
    });
  });
  return { pages, images, title: style.metaTitle, createdAt };
}
