/** RF-09 / AC-2.7: generador de PDF sin dependencias. La validación con un lector externo está en e2e. */
import { describe, expect, it } from 'vitest';
import type { Evidence, Incident } from '../records';
import { layoutReport, wrap, type ReportData } from './layout';
import { pdfDate, writePdf, type PdfImage } from './pdf-writer';
import { exportReport } from './report';
import { hasUnsupported, pdfLiteral, toWinAnsi } from './winansi';

const latin1 = (parts: Uint8Array[]): string => {
  const total = new Uint8Array(parts.reduce((sum, part) => sum + part.byteLength, 0));
  let offset = 0;
  for (const part of parts) {
    total.set(part, offset);
    offset += part.byteLength;
  }
  return new TextDecoder('latin1').decode(total);
};

/** Cadena tal como queda escrita en el PDF (WinAnsi leído como Latin-1). */
const asPdfText = (text: string): string => new TextDecoder('latin1').decode(toWinAnsi(text));

const formatDate = (date: Date): string => date.toISOString().slice(0, 16).replace('T', ' ');
const JPEG: PdfImage = { jpeg: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]), width: 800, height: 600 };

describe('WinAnsi', () => {
  it('acentos, ñ, ¿ ¡ y comillas tipográficas', () => {
    expect([...toWinAnsi('ÁÉÍÓÚáéíóúÑñüÜ¿¡')]).toEqual([
      0xc1, 0xc9, 0xcd, 0xd3, 0xda, 0xe1, 0xe9, 0xed, 0xf3, 0xfa, 0xd1, 0xf1, 0xfc, 0xdc, 0xbf, 0xa1,
    ]);
    expect([...toWinAnsi('“hola” – … €')]).toEqual([0x93, 0x68, 0x6f, 0x6c, 0x61, 0x94, 0x20, 0x96, 0x20, 0x85, 0x20, 0x80]);
  });

  it('emojis y otros alfabetos se vuelven "?"; diacríticos raros, la letra base', () => {
    expect(new TextDecoder('latin1').decode(toWinAnsi('ok 😡 ж ő'))).toBe('ok ? ? o');
    expect(hasUnsupported('mensaje 😡')).toBe(true);
    expect(hasUnsupported('¿qué?')).toBe(false);
  });

  it('escapa paréntesis y barra invertida en cadenas literales', () => {
    expect(new TextDecoder('latin1').decode(pdfLiteral('a(b)c\\d'))).toBe('(a\\(b\\)c\\\\d)');
  });
});

describe('ajuste de líneas', () => {
  it('respeta el ancho, los saltos de línea y no pierde texto', () => {
    const text = 'uno dos tres cuatro cinco seis siete\n\nocho https://ejemplo.test/un-enlace-larguisimo-que-no-cabe';
    const lines = wrap(text, 12);
    for (const line of lines) expect([...line].length).toBeLessThanOrEqual(12);
    expect(lines).toContain('');
    expect(lines.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
  });
});

describe('estructura del PDF', () => {
  const data: ReportData = {
    generatedAt: new Date(2026, 10, 17, 19, 30),
    incidents: [
      {
        occurredAt: new Date(2026, 10, 10, 23, 40),
        createdAt: new Date(2026, 10, 11, 8, 0),
        description: 'Línea uno (con paréntesis)\nLínea dos',
        platform: 'Plataforma',
        evidences: [
          { kind: 'image', name: 'captura.png', sizeBytes: 2048, sha256: 'ab'.repeat(32), image: JPEG },
          { kind: 'link', url: 'https://ejemplo.test/x' },
        ],
      },
    ],
  };

  it('cada offset de xref apunta a su objeto y startxref apunta a la tabla', () => {
    const text = latin1(writePdf(layoutReport(data, { formatDate })));
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    const startxref = Number(/startxref\n(\d+)\n%%EOF/.exec(text)?.[1]);
    expect(text.slice(startxref, startxref + 4)).toBe('xref');
    const [, firstLine = '', ...rows] = text.slice(startxref).split('\n');
    const count = Number(firstLine.split(' ')[1]);
    for (let id = 1; id < count; id += 1) {
      const offset = Number((rows[id] ?? '').slice(0, 10));
      expect(text.slice(offset, offset + `${id} 0 obj`.length)).toBe(`${id} 0 obj`);
    }
    // Cada fila de la tabla mide exactamente 20 bytes (ISO 32000, 7.5.4).
    expect(text.slice(startxref).match(/\d{10} \d{5} [nf]\r\n/g)?.length).toBe(count);
  });

  it('incrusta el JPEG con su longitud real, sin contraseña ni cifrado (D-10)', () => {
    const text = latin1(writePdf(layoutReport(data, { formatDate })));
    expect(text).toContain(`/Filter /DCTDecode /Length ${JPEG.jpeg.byteLength}`);
    expect(text).toContain('/Width 800 /Height 600');
    expect(text).not.toContain('/Encrypt');
    expect(text).toContain('/BaseFont /Courier /Encoding /WinAnsiEncoding');
    expect(text).toContain(`/CreationDate (${pdfDate(data.generatedAt)})`);
    // Nombre neutro en los metadatos.
    expect(text).toContain('/Title (Documento)');
  });

  it('incluye fecha de generación, texto escapado, SHA-256 y numeración de páginas', () => {
    const doc = layoutReport(data, { formatDate });
    const text = latin1(writePdf(doc));
    expect(text).toContain(asPdfText(`Generado el ${formatDate(data.generatedAt)}`));
    expect(text).toContain(asPdfText('Línea uno \\(con paréntesis\\)'));
    expect(text).toContain('ab'.repeat(32));
    expect(text).toContain(asPdfText(`Página 1 de ${doc.pages.length}`));
  });

  it('una descripción larga ocupa varias páginas y todas llevan pie', () => {
    const long: ReportData = {
      ...data,
      incidents: [{ ...data.incidents[0]!, description: 'palabra '.repeat(4000), evidences: [] }],
    };
    const doc = layoutReport(long, { formatDate });
    expect(doc.pages.length).toBeGreaterThan(2);
    const text = latin1(writePdf(doc));
    expect(text).toContain(asPdfText(`Página ${doc.pages.length} de ${doc.pages.length}`));
  });
});

// ---------- Recolector con un expediente falso ----------

function incident(id: string, occurredAt: string, description: string, evidenceIds: string[] = []): Incident {
  return { id, occurredAt, description, createdAt: occurredAt, updatedAt: occurredAt, evidenceIds };
}

function fakeVault(incidents: Incident[], evidences: Record<string, Evidence>) {
  const read: string[] = [];
  return {
    read,
    vault: {
      listIncidents: async () => ({
        incidents: [...incidents].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt)),
        unreadable: 0,
        needsUpdate: 0,
      }),
      readEvidence: async (id: string) => {
        read.push(id);
        const evidence = evidences[id];
        if (evidence === undefined) throw new Error('no existe');
        return { ...evidence, ...(evidence.bytes === undefined ? {} : { bytes: new Uint8Array(evidence.bytes) }) };
      },
    },
  };
}

const image = (id: string, incidentId: string): Evidence => ({
  id,
  incidentId,
  type: 'image',
  addedAt: '2026-11-10T00:00:00.000Z',
  mime: 'image/png',
  sizeBytes: 3,
  sha256: 'cd'.repeat(32),
  name: 'foto.png',
  bytes: new Uint8Array([1, 2, 3]),
});

describe('exportar', () => {
  const incidents = [
    incident('b', '2026-11-12T10:00:00.000Z', 'Segundo en el tiempo', ['e2']),
    incident('a', '2026-11-01T10:00:00.000Z', 'Primero en el tiempo', ['e1']),
    incident('c', '2026-11-20T10:00:00.000Z', 'No elegido', ['e3']),
  ];
  const evidences = { e1: image('e1', 'a'), e2: image('e2', 'b'), e3: image('e3', 'c') };

  it('solo los elegidos, en orden cronológico, y no descifra las evidencias de los demás', async () => {
    const { vault, read } = fakeVault(incidents, evidences);
    const progress: Array<[number, number]> = [];
    const result = await exportReport({
      vault,
      ids: new Set(['a', 'b']),
      includeImages: true,
      convertImage: async () => JPEG,
      formatDate,
      now: () => new Date(2026, 10, 17),
      onProgress: (done, total) => progress.push([done, total]),
    });
    const text = latin1(result.parts);
    expect(text.indexOf('Primero en el tiempo')).toBeGreaterThan(0);
    expect(text.indexOf('Primero en el tiempo')).toBeLessThan(text.indexOf('Segundo en el tiempo'));
    expect(text).not.toContain('No elegido');
    expect(read.sort()).toEqual(['e1', 'e2']);
    expect(result).toMatchObject({ incidents: 2, imagesIncluded: 2, imagesFailed: 0 });
    expect(progress.at(-1)).toEqual([2, 2]);
  });

  it('sin imágenes: no las convierte y lo dice', async () => {
    const { vault } = fakeVault(incidents, evidences);
    let conversions = 0;
    const result = await exportReport({
      vault,
      ids: new Set(['a']),
      includeImages: false,
      convertImage: async () => {
        conversions += 1;
        return JPEG;
      },
      formatDate,
    });
    expect(conversions).toBe(0);
    expect(latin1(result.parts)).toContain(asPdfText('Imagen no incluida en este PDF'));
    expect(latin1(result.parts)).not.toContain('/DCTDecode');
  });

  it('si una imagen no se puede convertir, el PDF se genera igual y lo dice', async () => {
    const { vault } = fakeVault(incidents, evidences);
    const result = await exportReport({
      vault,
      ids: new Set(['a', 'b']),
      includeImages: true,
      convertImage: async () => {
        throw new Error('imagen dañada');
      },
      formatDate,
    });
    expect(result).toMatchObject({ imagesIncluded: 0, imagesFailed: 2 });
    expect(latin1(result.parts)).toContain(asPdfText('No se pudo incluir la imagen en el PDF'));
  });

  it('borra de la memoria la copia descifrada de cada imagen tras convertirla', async () => {
    const copies: Uint8Array[] = [];
    const { vault } = fakeVault(incidents, evidences);
    const spying = {
      ...vault,
      readEvidence: async (id: string) => {
        const evidence = await vault.readEvidence(id);
        if (evidence.bytes !== undefined) copies.push(evidence.bytes);
        return evidence;
      },
    };
    await exportReport({ vault: spying, ids: new Set(['a']), includeImages: true, convertImage: async () => JPEG, formatDate });
    expect(copies).toHaveLength(1);
    expect([...copies[0]!]).toEqual([0, 0, 0]);
  });
});
