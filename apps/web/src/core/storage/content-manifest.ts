/**
 * Manifiesto de contenido: tipos y validación estructural.
 *
 * Contrato: `indexeddb-schema.md` §3.6 y sección "Fase 1".
 * Esta validación revisa la forma y las reglas de D-18. No comprueba hash ni firma
 * (eso es de `core/content`) ni puede saber si una fuente o una fecha son ciertas.
 */

/** Versión más alta del esquema del manifiesto que entiende este código. */
export const CONTENT_SCHEMA_VERSION = 1;

export interface GuideStep {
  /** Acción, en negritas en la interfaz. */
  verb: string;
  detail: string;
}

export type GuideReviewStatus = 'pending' | 'reviewed';

export interface Guide {
  /** Clave opaca: no describe el tipo de guía (`g1`, no `amenazas`). */
  key: string;
  title: string;
  description: string;
  intro?: string;
  /** El orden de lectura es el del arreglo. */
  steps: GuideStep[];
  note?: string;
  reviewStatus: GuideReviewStatus;
  /** Fecha de calendario `AAAA-MM-DD`. `null` mientras `reviewStatus` sea `'pending'`. */
  reviewedAt: string | null;
  position: number;
}

export interface HelpDirectoryEntry {
  key: string;
  name: string;
  description?: string;
  /** Tal como se muestra (`55 5533 5533`). `tel:` se arma quitando todo lo que no sea dígito o `+`. */
  phone?: string;
  smsNumber?: string;
  whatsappNumber?: string;
  webUrl?: string;
  availability?: string;
  /** Fuente de la verificación. `null` si no hay verificación. Nunca se omite ni se inventa. */
  source: string | null;
  /** Fecha de calendario `AAAA-MM-DD`. `null` si no hay verificación. Nunca se omite ni se inventa. */
  lastVerifiedAt: string | null;
  position: number;
}

export interface ContentModule {
  key: string;
  title: string;
  summary?: string;
  position: number;
  passThresholdPct: number;
  lessons: Array<{
    key: string;
    title: string;
    position: number;
    isBasic: boolean;
    sections: Array<{ key: string; title?: string; bodyMd: string; position: number }>;
  }>;
  questions: Array<{
    key: string;
    prompt: string;
    explanation?: string;
    position: number;
    options: Array<{ key: string; text: string; isCorrect: boolean; position: number }>;
  }>;
}

export interface ReportFormat {
  key: string;
  name: string;
  description?: string;
  isFree: boolean;
  priceCoins?: number;
  isNeutral: boolean;
  presentation: Record<string, unknown>;
  position: number;
}

export interface ContentManifest {
  schemaVersion: number;
  version: number;
  generatedAt: string;
  /** Academia (Fase 4). Puede venir vacío en paquetes anteriores. */
  modules: ContentModule[];
  guides: Guide[];
  helpDirectory: HelpDirectoryEntry[];
  /** Vacío en la Fase 1. Llega con los formatos (Fase 3). */
  reportFormats: ReportFormat[];
}

/** Misma forma que las columnas `key` de `postgres-schema.sql`. */
const KEY_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const PHONE_PATTERN = /^\+?[0-9][0-9 ]*$/;
const WEB_URL_PATTERN = /^https?:\/\//;

type Issues = string[];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

/** Fecha real de calendario: rechaza `2026-02-31`. */
export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = CALENDAR_DATE_PATTERN.exec(value);
  if (match === null) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** Campo opcional: puede faltar. Si está, debe ser texto no vacío. `null` no se acepta. */
function checkOptionalText(value: unknown, path: string, issues: Issues): void {
  if (value !== undefined && !isText(value)) issues.push(`${path}: texto opcional inválido`);
}

function checkKeysAndPositions(
  items: ReadonlyArray<Record<string, unknown>>,
  path: string,
  issues: Issues,
): void {
  const keys = new Set<unknown>();
  const positions = new Set<unknown>();
  items.forEach((item, index) => {
    if (typeof item.key !== 'string' || !KEY_PATTERN.test(item.key)) {
      issues.push(`${path}[${index}].key: clave inválida`);
    }
    if (keys.has(item.key)) issues.push(`${path}[${index}].key: clave repetida`);
    keys.add(item.key);
    if (!isCount(item.position)) issues.push(`${path}[${index}].position: inválida`);
    if (positions.has(item.position)) issues.push(`${path}[${index}].position: repetida`);
    positions.add(item.position);
  });
}

function checkGuide(guide: Record<string, unknown>, path: string, issues: Issues): void {
  if (!isText(guide.title)) issues.push(`${path}.title: requerido`);
  if (!isText(guide.description)) issues.push(`${path}.description: requerida`);
  checkOptionalText(guide.intro, `${path}.intro`, issues);
  checkOptionalText(guide.note, `${path}.note`, issues);

  if (!Array.isArray(guide.steps) || guide.steps.length === 0) {
    issues.push(`${path}.steps: requiere al menos un paso`);
  } else {
    guide.steps.forEach((step: unknown, index) => {
      if (!isRecord(step) || !isText(step.verb) || !isText(step.detail)) {
        issues.push(`${path}.steps[${index}]: requiere verbo y detalle`);
      }
    });
  }

  if (guide.reviewStatus === 'pending') {
    if (guide.reviewedAt !== null) issues.push(`${path}.reviewedAt: debe ser null si está pendiente`);
  } else if (guide.reviewStatus === 'reviewed') {
    if (!isCalendarDate(guide.reviewedAt)) issues.push(`${path}.reviewedAt: requiere una fecha AAAA-MM-DD`);
  } else {
    issues.push(`${path}.reviewStatus: inválido`);
  }
}

function checkDirectoryEntry(entry: Record<string, unknown>, path: string, issues: Issues): void {
  if (!isText(entry.name)) issues.push(`${path}.name: requerido`);
  checkOptionalText(entry.description, `${path}.description`, issues);
  checkOptionalText(entry.availability, `${path}.availability`, issues);

  for (const field of ['phone', 'smsNumber', 'whatsappNumber'] as const) {
    const value = entry[field];
    if (value !== undefined && (typeof value !== 'string' || !PHONE_PATTERN.test(value))) {
      issues.push(`${path}.${field}: número inválido`);
    }
  }
  if (entry.webUrl !== undefined && (typeof entry.webUrl !== 'string' || !WEB_URL_PATTERN.test(entry.webUrl))) {
    issues.push(`${path}.webUrl: solo http o https`);
  }
  if (
    entry.phone === undefined &&
    entry.smsNumber === undefined &&
    entry.whatsappNumber === undefined &&
    entry.webUrl === undefined
  ) {
    issues.push(`${path}: requiere al menos un canal`);
  }

  // D-18: ausente no equivale a nulo. "Sin verificar" se declara con null en los dos campos.
  const sourceIsNull = entry.source === null;
  const dateIsNull = entry.lastVerifiedAt === null;
  if (!sourceIsNull && !isText(entry.source)) issues.push(`${path}.source: texto o null`);
  if (!dateIsNull && !isCalendarDate(entry.lastVerifiedAt)) {
    issues.push(`${path}.lastVerifiedAt: fecha AAAA-MM-DD o null`);
  }
  if (sourceIsNull !== dateIsNull) {
    issues.push(`${path}: source y lastVerifiedAt deben ser ambos nulos o ambos con valor`);
  }

  // D-18: "Escribir" solo aparece con un canal de fuente documentada.
  if (sourceIsNull && (entry.smsNumber !== undefined || entry.whatsappNumber !== undefined)) {
    issues.push(`${path}: un canal para escribir requiere fuente documentada`);
  }
}

/** Arreglo no vacío de objetos con claves y posiciones válidas y únicas. `null` si no lo es. */
function checkItems(value: unknown, path: string, issues: Issues): Record<string, unknown>[] | null {
  if (!Array.isArray(value) || value.length === 0) {
    issues.push(`${path}: requiere al menos un elemento`);
    return null;
  }
  const records = value.filter(isRecord);
  if (records.length !== value.length) {
    issues.push(`${path}: todos los elementos deben ser objetos`);
    return null;
  }
  checkKeysAndPositions(records, path, issues);
  return records;
}

/** Academia (RF-20, RF-21; Fase 4). Una sola opción correcta por pregunta: así se corrige sin conexión. */
function checkModule(module: Record<string, unknown>, path: string, issues: Issues): void {
  if (!isText(module.title)) issues.push(`${path}.title: requerido`);
  checkOptionalText(module.summary, `${path}.summary`, issues);
  const threshold = module.passThresholdPct;
  if (!isCount(threshold) || threshold < 1 || threshold > 100) issues.push(`${path}.passThresholdPct: entero de 1 a 100`);

  const lessons = checkItems(module.lessons, `${path}.lessons`, issues) ?? [];
  lessons.forEach((lesson, index) => {
    const lessonPath = `${path}.lessons[${index}]`;
    if (!isText(lesson.title)) issues.push(`${lessonPath}.title: requerido`);
    if (typeof lesson.isBasic !== 'boolean') issues.push(`${lessonPath}.isBasic: requerido`);
    const sections = checkItems(lesson.sections, `${lessonPath}.sections`, issues) ?? [];
    sections.forEach((section, sectionIndex) => {
      checkOptionalText(section.title, `${lessonPath}.sections[${sectionIndex}].title`, issues);
      if (!isText(section.bodyMd)) issues.push(`${lessonPath}.sections[${sectionIndex}].bodyMd: requerido`);
    });
  });

  const questions = checkItems(module.questions, `${path}.questions`, issues) ?? [];
  questions.forEach((question, index) => {
    const questionPath = `${path}.questions[${index}]`;
    if (!isText(question.prompt)) issues.push(`${questionPath}.prompt: requerido`);
    checkOptionalText(question.explanation, `${questionPath}.explanation`, issues);
    const options = checkItems(question.options, `${questionPath}.options`, issues) ?? [];
    if (options.length === 1) issues.push(`${questionPath}.options: requiere al menos dos`);
    options.forEach((option, optionIndex) => {
      if (!isText(option.text)) issues.push(`${questionPath}.options[${optionIndex}].text: requerido`);
      if (typeof option.isCorrect !== 'boolean') issues.push(`${questionPath}.options[${optionIndex}].isCorrect: requerido`);
    });
    if (options.length > 0 && options.filter((option) => option.isCorrect === true).length !== 1) {
      issues.push(`${questionPath}.options: requiere exactamente una correcta`);
    }
  });
}

/**
 * Devuelve la lista de problemas del manifiesto; vacía si es válido.
 * Las descripciones llevan rutas, no valores.
 *
 * Solo revisa `schemaVersion` como entero: comparar con `CONTENT_SCHEMA_VERSION` es
 * otra decisión, porque un paquete más nuevo no es inválido sino "actualiza la app".
 * `modules` y `reportFormats` se exigen como arreglos. `modules` se valida por dentro desde la
 * Fase 4; `reportFormats`, en la fase que lo use.
 */
export function collectManifestIssues(value: unknown): string[] {
  const issues: Issues = [];
  if (!isRecord(value)) return ['manifest: no es un objeto'];

  if (!isCount(value.schemaVersion) || value.schemaVersion < 1) issues.push('schemaVersion: inválida');
  if (!isCount(value.version) || value.version < 1) issues.push('version: inválida');
  if (typeof value.generatedAt !== 'string' || Number.isNaN(Date.parse(value.generatedAt))) {
    issues.push('generatedAt: inválida');
  }
  if (!Array.isArray(value.modules)) {
    issues.push('modules: debe ser un arreglo');
  } else if (value.modules.length > 0) {
    // Vacío sigue siendo válido (paquetes de antes de la Fase 4).
    const modules = checkItems(value.modules, 'modules', issues) ?? [];
    modules.forEach((module, index) => checkModule(module, `modules[${index}]`, issues));
  }
  if (!Array.isArray(value.reportFormats)) issues.push('reportFormats: debe ser un arreglo');

  const collections = [
    { path: 'guides', items: value.guides, check: checkGuide },
    { path: 'helpDirectory', items: value.helpDirectory, check: checkDirectoryEntry },
  ];
  for (const { path, items, check } of collections) {
    // Un paquete sin guías o sin líneas dejaría sin ayuda a quien lo instale: no es válido.
    if (!Array.isArray(items) || items.length === 0) {
      issues.push(`${path}: requiere al menos un elemento`);
      continue;
    }
    const records = items.filter(isRecord);
    if (records.length !== items.length) {
      issues.push(`${path}: todos los elementos deben ser objetos`);
      continue;
    }
    checkKeysAndPositions(records, path, issues);
    records.forEach((record, index) => {
      check(record, `${path}[${index}]`, issues);
    });
  }
  return issues;
}

export function isContentManifest(value: unknown): value is ContentManifest {
  return collectManifestIssues(value).length === 0;
}
