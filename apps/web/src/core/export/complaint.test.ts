/** RF-10, RF-12: AC-3.2 (mismo contenido en los 3 formatos) y AC-3.3 (neutro sin marca). */
import { describe, expect, it } from 'vitest';
import { BRAND_FOOTER, complaintBlocks, layoutComplaint, type ComplaintData, type ComplaintFormat } from './complaint';
import type { PdfDocument, PdfImage } from './pdf-writer';
import { writePdf } from './pdf-writer';

const FORMATS: readonly ComplaintFormat[] = ['formal', 'simple', 'neutral'];
const formatDate = (date: Date): string => date.toISOString().slice(0, 16).replace('T', ' ');
const JPEG: PdfImage = { jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 0xff, 0xd9]), width: 640, height: 480 };

const base: ComplaintData = {
  generatedAt: new Date(Date.UTC(2026, 10, 17, 18, 0)),
  target: 'authority',
  complainant: { name: 'Persona Prueba', phone: '+52 55 0000 0000', email: 'persona@ejemplo.test' },
  incidents: [
    {
      occurredAt: new Date(Date.UTC(2026, 10, 1, 10, 0)),
      createdAt: new Date(Date.UTC(2026, 10, 1, 11, 0)),
      description: 'Primer hecho con un texto largo que obliga a partir líneas de forma distinta según el tamaño de letra de cada formato. '.repeat(3),
      platform: 'Plataforma',
      aggressor: { username: 'usuario_prueba', link: 'https://ejemplo.test/perfil' },
      evidences: [
        { kind: 'image', name: 'captura.png', sizeBytes: 2048, sha256: 'ab'.repeat(32), image: JPEG },
        { kind: 'link', url: 'https://ejemplo.test/publicacion' },
      ],
    },
    {
      occurredAt: new Date(Date.UTC(2026, 10, 5, 10, 0)),
      createdAt: new Date(Date.UTC(2026, 10, 5, 11, 0)),
      description: 'Segundo hecho.',
      evidences: [],
    },
  ],
};

/** Texto de todas las páginas, sin el pie, con espacios normalizados (el ajuste de línea varía). */
function bodyText(doc: PdfDocument): string {
  return doc.pages
    .flatMap((ops) => ops.slice(0, -1)) // el último op de cada página es su pie
    .flatMap((op) => (op.op === 'text' ? [op.text] : []))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}
const footers = (doc: PdfDocument): string[] =>
  doc.pages.map((ops) => {
    const last = ops.at(-1);
    return last?.op === 'text' ? last.text : '';
  });
const bytesText = (doc: PdfDocument): string =>
  writePdf(doc)
    .map((part) => new TextDecoder('latin1').decode(part))
    .join('');

describe('AC-3.2: mismo contenido y estructura en los tres formatos', () => {
  for (const target of ['authority', 'platform'] as const) {
    it(`destinatario ${target}: el texto (sin el pie) es idéntico; solo cambia la presentación`, () => {
      const data = { ...base, target };
      const docs = FORMATS.map((format) => layoutComplaint(data, format, formatDate));
      const texts = docs.map(bodyText);
      expect(texts[1]).toBe(texts[0]);
      expect(texts[2]).toBe(texts[0]);
      // La presentación sí cambia: Sencillo usa letra más grande, así que tiene más páginas o líneas.
      const sizes = docs.map((doc) => doc.pages.flat().filter((op) => op.op === 'text').length);
      expect(sizes[1]).toBeGreaterThan(sizes[0]!);
    });
  }

  it('las secciones aparecen en el mismo orden', () => {
    const headings = complaintBlocks(base, formatDate)
      .filter((block) => block.type === 'heading')
      .map((block) => (block.type === 'heading' ? block.text : ''));
    expect(headings).toEqual([
      '1. Datos de quien presenta',
      '2. Destinatario',
      '3. Hechos',
      '4. Petición',
      '5. Declaración',
      'Anexo: imágenes',
    ]);
  });
});

describe('AC-3.3: el formato neutro no lleva la marca', () => {
  it('0 apariciones de "Contigo" en el texto y en los metadatos del neutro', () => {
    const neutral = layoutComplaint(base, 'neutral', formatDate);
    expect(bytesText(neutral)).not.toMatch(/contigo/i);
    expect(neutral.title).toBe('Documento');
  });

  it('Formal y Sencillo sí la llevan, solo en el pie', () => {
    for (const format of ['formal', 'simple'] as const) {
      const doc = layoutComplaint(base, format, formatDate);
      expect(footers(doc).every((footer) => footer.includes(BRAND_FOOTER))).toBe(true);
      expect(bodyText(doc)).not.toMatch(/contigo/i);
    }
  });
});

describe('contenido (RF-10, C-29)', () => {
  it('incluye datos de quien presenta, hechos en orden, evidencias, SHA-256, petición y firma', () => {
    const text = bodyText(layoutComplaint(base, 'formal', formatDate));
    for (const expected of [
      'Denuncia por acoso digital',
      'Persona Prueba',
      'persona@ejemplo.test',
      'Policía Cibernética, Fiscalía o Ministerio Público',
      'Hecho 1.',
      'Hecho 2.',
      'usuario_prueba',
      'Evidencia 1.1: imagen (captura.png · 2 KB), ver anexo.',
      'Evidencia 1.2: enlace https://ejemplo.test/publicacion',
      'ab'.repeat(32),
      'Que se investiguen los hechos',
      'Firma:',
      'No es asesoría legal.',
    ]) {
      expect({ expected, found: text.includes(expected) }).toEqual({ expected, found: true });
    }
    expect(text.indexOf('Hecho 1.')).toBeLessThan(text.indexOf('Hecho 2.'));
  });

  it('sin datos personales lo dice; para una plataforma cambia destinatario y petición', () => {
    const text = bodyText(layoutComplaint({ ...base, target: 'platform', complainant: {} }, 'neutral', formatDate));
    expect(text).toContain('prefiere no incluir sus datos');
    expect(text).not.toContain('Persona Prueba');
    expect(text).toContain('Solicitud de retiro de contenido');
    expect(text).toContain('Que se retire el contenido señalado');
  });

  it('las imágenes van en el anexo, una por evidencia incluida', () => {
    const doc = layoutComplaint(base, 'formal', formatDate);
    expect(doc.images).toHaveLength(1);
    expect(bytesText(doc)).toContain('/Filter /DCTDecode');
  });
});
