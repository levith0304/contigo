/**
 * Generador de denuncia (RF-10) en 3 formatos gratuitos (RF-12, D-11, C-29; `fase-3-decisiones.md`).
 *
 * - `complaintBlocks` produce EL contenido: igual para los tres formatos (AC-3.2).
 * - `COMPLAINT_STYLES` solo cambia la presentación: letra, espacios, márgenes y pie.
 * - Neutro: ninguna mención de la marca, ni en el texto ni en los metadatos (AC-3.3).
 * - Datos de quien denuncia (nombre, teléfono, correo): opcionales y SOLO en memoria (C-29).
 * - Documento orientativo: no es asesoría legal. Revisión legal pendiente (AC-3.7, D-18).
 */
import type { Block, BlockStyle } from './blocks';
import { renderBlocks } from './blocks';
import { formatBytes, type ReportIncident } from './layout';
import type { PdfDocument } from './pdf-writer';

export type ComplaintTarget = 'authority' | 'platform';
/**
 * `formal`, `simple` y `neutral`: gratis siempre (RF-12). `band`, `frame` y `compact`: de pago con
 * monedas (RF-26, Fase 5). Todos producen EXACTAMENTE el mismo texto (AC-3.2, AC-5.4).
 */
export type ComplaintFormat = 'formal' | 'simple' | 'neutral' | 'band' | 'frame' | 'compact';
export const FREE_FORMATS: readonly ComplaintFormat[] = ['formal', 'simple', 'neutral'];

export interface ComplainantData {
  readonly name?: string;
  readonly phone?: string;
  readonly email?: string;
}

export interface ComplaintData {
  readonly generatedAt: Date;
  readonly target: ComplaintTarget;
  readonly complainant: ComplainantData;
  readonly incidents: readonly ReportIncident[];
}

/** La marca solo aparece en el pie de los formatos Formal y Sencillo. */
export const BRAND_FOOTER = 'Elaborado con la app Contigo';

const TITLES: Readonly<Record<ComplaintTarget, string>> = {
  authority: 'Denuncia por acoso digital',
  platform: 'Solicitud de retiro de contenido por acoso digital',
};

const RECIPIENTS: Readonly<Record<ComplaintTarget, string>> = {
  authority: 'A la autoridad que corresponda: Policía Cibernética, Fiscalía o Ministerio Público.',
  platform: 'Al equipo de seguridad o de moderación de la plataforma donde ocurrieron los hechos.',
};

const REQUESTS: Readonly<Record<ComplaintTarget, readonly string[]>> = {
  authority: [
    'Que se investiguen los hechos descritos en este escrito.',
    'Que se tomen las medidas de protección que correspondan.',
    'Que se me informe del avance de la investigación.',
  ],
  platform: [
    'Que se retire el contenido señalado en este escrito.',
    'Que se revise la cuenta responsable conforme a las normas de la plataforma.',
    'Que se me informe de la resolución.',
  ],
};

const clean = (value: string | undefined): string | undefined =>
  value === undefined || value.trim() === '' ? undefined : value.trim();

/** Contenido de la denuncia. Mismo resultado para cualquier formato. */
export function complaintBlocks(data: ComplaintData, formatDate: (date: Date) => string): Block[] {
  const blocks: Block[] = [];
  const add = (block: Block): void => {
    blocks.push(block);
  };

  add({ type: 'title', text: TITLES[data.target] });
  add({ type: 'paragraph', text: `Fecha de elaboración: ${formatDate(data.generatedAt)}` });

  add({ type: 'heading', text: '1. Datos de quien presenta' });
  const name = clean(data.complainant.name);
  const phone = clean(data.complainant.phone);
  const email = clean(data.complainant.email);
  if (name === undefined && phone === undefined && email === undefined) {
    add({ type: 'paragraph', text: 'La persona que presenta este escrito prefiere no incluir sus datos en este documento.' });
  } else {
    if (name !== undefined) add({ type: 'field', label: 'Nombre:', value: name });
    if (phone !== undefined) add({ type: 'field', label: 'Teléfono:', value: phone });
    if (email !== undefined) add({ type: 'field', label: 'Correo:', value: email });
  }

  add({ type: 'heading', text: '2. Destinatario' });
  add({ type: 'paragraph', text: RECIPIENTS[data.target] });

  add({ type: 'heading', text: '3. Hechos' });
  add({
    type: 'paragraph',
    text:
      data.incidents.length === 1
        ? 'Se describe 1 hecho.'
        : `Se describen ${data.incidents.length} hechos en orden cronológico.`,
  });
  const annex: Block[] = [];
  data.incidents.forEach((incident, index) => {
    const number = index + 1;
    add({ type: 'rule' });
    add({ type: 'paragraph', text: `Hecho ${number}. ${formatDate(incident.occurredAt)}`, bold: true });
    if (incident.platform !== undefined) add({ type: 'field', label: 'Dónde pasó:', value: incident.platform });
    add({ type: 'field', label: 'Qué pasó:', value: incident.description });
    const who = [incident.aggressor?.username, incident.aggressor?.link].filter((part): part is string => part !== undefined);
    if (who.length > 0) add({ type: 'field', label: 'Quién lo hizo:', value: who.join('\n') });
    if (incident.evidences.length === 0) {
      add({ type: 'field', label: 'Evidencias:', value: 'Ninguna.' });
      return;
    }
    add({ type: 'paragraph', text: `Evidencias (${incident.evidences.length}):`, bold: true, indent: 14 });
    incident.evidences.forEach((evidence, position) => {
      const label = `Evidencia ${number}.${position + 1}`;
      if (evidence.kind === 'link') {
        add({ type: 'paragraph', text: `${label}: enlace ${evidence.url}`, indent: 28 });
        return;
      }
      const details = [evidence.name, evidence.sizeBytes === undefined ? undefined : formatBytes(evidence.sizeBytes)]
        .filter((part): part is string => part !== undefined)
        .join(' · ');
      const where = evidence.image === null ? 'no incluida en este documento' : 'ver anexo';
      add({ type: 'paragraph', text: `${label}: imagen${details === '' ? '' : ` (${details})`}, ${where}.`, indent: 28 });
      if (evidence.sha256 !== undefined) {
        add({ type: 'paragraph', text: `SHA-256 del archivo original: ${evidence.sha256}`, small: true, indent: 28 });
      }
      if (evidence.image !== null) annex.push({ type: 'image', image: evidence.image, caption: label });
    });
  });

  add({ type: 'heading', text: '4. Petición' });
  add({ type: 'paragraph', text: 'Solicito:' });
  REQUESTS[data.target].forEach((request, index) => add({ type: 'paragraph', text: `${index + 1}. ${request}`, indent: 14 }));

  add({ type: 'heading', text: '5. Declaración' });
  add({ type: 'paragraph', text: 'Declaro que la información de este escrito es verdadera según mi conocimiento.' });
  add({ type: 'paragraph', text: ' ' });
  add({ type: 'paragraph', text: 'Firma: ______________________________' });

  if (annex.length > 0) {
    add({ type: 'heading', text: 'Anexo: imágenes' });
    add({
      type: 'paragraph',
      text: 'Las imágenes se convirtieron a JPEG y se les quitaron los metadatos. El código SHA-256 de cada una corresponde al archivo original.',
      small: true,
    });
    blocks.push(...annex);
  }

  add({ type: 'rule' });
  add({
    type: 'paragraph',
    text: 'Documento orientativo generado en el teléfono. No es asesoría legal. Revisa su contenido antes de presentarlo.',
    small: true,
  });
  return blocks;
}

const pageNumber = (page: number, total: number): string => `Página ${page} de ${total}`;

export const COMPLAINT_STYLES: Readonly<Record<ComplaintFormat, BlockStyle>> = {
  formal: {
    body: 10,
    small: 8,
    heading: 12,
    title: 15,
    lineFactor: 1.35,
    marginX: 60,
    marginY: 64,
    sectionGap: 12,
    footer: (page, total) => `${pageNumber(page, total)} · ${BRAND_FOOTER}`,
    metaTitle: 'Documento',
  },
  simple: {
    body: 12.5,
    small: 10,
    heading: 15,
    title: 19,
    lineFactor: 1.6,
    marginX: 44,
    marginY: 52,
    sectionGap: 18,
    footer: (page, total) => `${pageNumber(page, total)} · ${BRAND_FOOTER}`,
    metaTitle: 'Documento',
  },
  neutral: {
    body: 10,
    small: 8,
    heading: 12,
    title: 15,
    lineFactor: 1.35,
    marginX: 60,
    marginY: 64,
    sectionGap: 12,
    // Sin marca (RF-12, AC-3.3).
    footer: pageNumber,
    metaTitle: 'Documento',
  },
  // ---- De pago (RF-26): solo adornos y espacios; mismas letras y mismo texto. ----
  band: {
    body: 10,
    small: 8,
    heading: 12,
    title: 15,
    lineFactor: 1.35,
    marginX: 60,
    marginY: 64,
    sectionGap: 12,
    footer: (page, total) => `${pageNumber(page, total)} · ${BRAND_FOOTER}`,
    metaTitle: 'Documento',
    decoration: { band: [0.16, 0.42, 0.45], ruleColor: [0.16, 0.42, 0.45] },
  },
  frame: {
    body: 10,
    small: 8,
    heading: 12,
    title: 15,
    lineFactor: 1.35,
    marginX: 64,
    marginY: 68,
    sectionGap: 12,
    footer: (page, total) => `${pageNumber(page, total)} · ${BRAND_FOOTER}`,
    metaTitle: 'Documento',
    decoration: { frame: [0.35, 0.35, 0.4] },
  },
  compact: {
    body: 9,
    small: 7.5,
    heading: 11,
    title: 13,
    lineFactor: 1.25,
    marginX: 40,
    marginY: 44,
    sectionGap: 9,
    footer: (page, total) => `${pageNumber(page, total)} · ${BRAND_FOOTER}`,
    metaTitle: 'Documento',
  },
};

export function layoutComplaint(
  data: ComplaintData,
  format: ComplaintFormat,
  formatDate: (date: Date) => string,
): PdfDocument {
  return renderBlocks(complaintBlocks(data, formatDate), COMPLAINT_STYLES[format], data.generatedAt);
}
