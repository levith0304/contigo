/**
 * API pública de `core/export` (RF-09, RF-10, RF-12). Se carga bajo demanda (`import()`), solo al
 * exportar: no pesa en el arranque de la ayuda (AC-1.8). El service worker la precachea con el resto.
 */
export {
  collectIncidents,
  exportComplaint,
  exportReport,
  type ComplaintRequest,
  type ExportRequest,
  type ExportResult,
  type ImageConverter,
} from './report';
export { layoutReport, wrap, type ReportData, type ReportIncident } from './layout';
export { renderBlocks, type Block, type BlockStyle } from './blocks';
export {
  BRAND_FOOTER,
  COMPLAINT_STYLES,
  FREE_FORMATS,
  complaintBlocks,
  layoutComplaint,
  type ComplainantData,
  type ComplaintData,
  type ComplaintFormat,
  type ComplaintTarget,
} from './complaint';
export { writePdf, type PdfDocument, type PdfImage } from './pdf-writer';
