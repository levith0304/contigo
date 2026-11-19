/**
 * PDF del expediente (RF-09, D-10, AC-2.7). Sin DOM: la conversión de imágenes se inyecta.
 *
 * - Solo los incidentes elegidos, en orden cronológico (el de la línea de tiempo).
 * - Las evidencias se descifran de una en una, se convierten y se descarta la copia descifrada:
 *   el pico de memoria es una imagen a la vez, no las 20.
 * - Si una imagen no se puede convertir, el PDF se genera igual y lo dice en su lugar.
 * - Sin red, sin contraseña y sin forma de reimportar (D-10).
 */
import type { RecordsVault } from '../records';
import { layoutComplaint, type ComplainantData, type ComplaintFormat, type ComplaintTarget } from './complaint';
import { layoutReport, type ReportData, type ReportEvidence, type ReportIncident } from './layout';
import { writePdf, type PdfImage } from './pdf-writer';

/** Convierte los bytes originales a un JPEG sin metadatos. */
export type ImageConverter = (bytes: Uint8Array, mime: string) => Promise<PdfImage>;

export interface ExportRequest {
  readonly vault: Pick<RecordsVault, 'listIncidents' | 'readEvidence'>;
  /** Ids elegidos. Los que no estén en el expediente se ignoran. */
  readonly ids: ReadonlySet<string>;
  readonly includeImages: boolean;
  readonly convertImage: ImageConverter;
  readonly formatDate: (date: Date) => string;
  readonly now?: () => Date;
  /** Avance: evidencias procesadas sobre el total. */
  readonly onProgress?: (done: number, total: number) => void;
}

export interface ExportResult {
  readonly parts: Uint8Array[];
  readonly pages: number;
  readonly incidents: number;
  readonly imagesIncluded: number;
  readonly imagesFailed: number;
}

interface Collected {
  readonly incidents: ReportIncident[];
  readonly imagesIncluded: number;
  readonly imagesFailed: number;
}

/**
 * Lee los incidentes elegidos en orden cronológico y, de uno en uno, descifra y convierte sus
 * evidencias. La copia descifrada de cada imagen se pone a cero tras convertirla. La usan el PDF
 * del expediente (RF-09) y la denuncia (RF-10).
 */
export async function collectIncidents(
  request: Pick<ExportRequest, 'vault' | 'ids' | 'includeImages' | 'convertImage' | 'onProgress'>,
): Promise<Collected> {
  const { vault, ids, includeImages, convertImage, onProgress } = request;
  const { incidents } = await vault.listIncidents();
  const chosen = incidents.filter((incident) => ids.has(incident.id));
  const total = chosen.reduce((count, incident) => count + incident.evidenceIds.length, 0);
  let done = 0;
  let imagesIncluded = 0;
  let imagesFailed = 0;
  onProgress?.(0, total);

  const report: ReportIncident[] = [];
  for (const incident of chosen) {
    const evidences: ReportEvidence[] = [];
    for (const evidenceId of incident.evidenceIds) {
      const evidence = await vault.readEvidence(evidenceId);
      if (evidence.type === 'link') {
        evidences.push({ kind: 'link', url: evidence.url ?? '' });
      } else {
        const meta = {
          kind: 'image' as const,
          ...(evidence.name === undefined ? {} : { name: evidence.name }),
          ...(evidence.sizeBytes === undefined ? {} : { sizeBytes: evidence.sizeBytes }),
          ...(evidence.sha256 === undefined ? {} : { sha256: evidence.sha256 }),
        };
        if (!includeImages || evidence.bytes === undefined || evidence.mime === undefined) {
          evidences.push({ ...meta, image: null, omittedReason: 'excluded' });
        } else {
          try {
            evidences.push({ ...meta, image: await convertImage(evidence.bytes, evidence.mime) });
            imagesIncluded += 1;
          } catch {
            evidences.push({ ...meta, image: null, omittedReason: 'failed' });
            imagesFailed += 1;
          }
        }
        evidence.bytes?.fill(0);
      }
      done += 1;
      onProgress?.(done, total);
    }
    report.push({
      occurredAt: new Date(incident.occurredAt),
      createdAt: new Date(incident.createdAt),
      description: incident.description,
      ...(incident.platform === undefined ? {} : { platform: incident.platform }),
      ...(incident.aggressor === undefined ? {} : { aggressor: incident.aggressor }),
      evidences,
    });
  }
  return { incidents: report, imagesIncluded, imagesFailed };
}

export async function exportReport(request: ExportRequest): Promise<ExportResult> {
  const now = request.now ?? (() => new Date());
  const { incidents, imagesIncluded, imagesFailed } = await collectIncidents(request);
  const data: ReportData = { generatedAt: now(), incidents };
  const doc = layoutReport(data, { formatDate: request.formatDate });
  return {
    parts: writePdf(doc),
    pages: doc.pages.length,
    incidents: incidents.length,
    imagesIncluded,
    imagesFailed,
  };
}

export interface ComplaintRequest extends ExportRequest {
  readonly target: ComplaintTarget;
  readonly format: ComplaintFormat;
  /** Solo en memoria (C-29): no se guarda en ningún lado. */
  readonly complainant: ComplainantData;
}

/** Denuncia en PDF (RF-10, RF-12). Mismo recolector que el expediente; otra maquetación. */
export async function exportComplaint(request: ComplaintRequest): Promise<ExportResult> {
  const now = request.now ?? (() => new Date());
  const { incidents, imagesIncluded, imagesFailed } = await collectIncidents(request);
  const doc = layoutComplaint(
    { generatedAt: now(), target: request.target, complainant: request.complainant, incidents },
    request.format,
    request.formatDate,
  );
  return {
    parts: writePdf(doc),
    pages: doc.pages.length,
    incidents: incidents.length,
    imagesIncluded,
    imagesFailed,
  };
}
