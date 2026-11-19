/**
 * Errores del expediente. Mensajes técnicos y neutros: nunca incluyen lo que escribió la usuaria.
 * La interfaz traduce `code` (y `field` o `format`) a un aviso comprensible.
 */
export type RecordErrorCode =
  /** No hay DEK en memoria, o se bloqueó durante la operación. No se escribió ni se devolvió nada. */
  | 'locked'
  /** Un campo no cumple las reglas de RF-05 o RF-06 (`field` dice cuál). */
  | 'invalid-input'
  /** Archivo que no es JPEG, PNG ni WebP (D-07). `format` indica lo detectado. */
  | 'unsupported-format'
  /** Imagen mayor a 5 MiB, o demasiadas evidencias en un incidente (D-07). */
  | 'too-large'
  /** El incidente o la evidencia no existe. */
  | 'not-found'
  /** El registro no autentica o su contenido no es válido. No se borra. */
  | 'corrupt'
  /** El registro usa una llave que no es la de esta sesión. */
  | 'key-unavailable'
  /** El registro es de una versión más nueva: "actualiza la app". No se toca. */
  | 'unsupported-version'
  /** IndexedDB falló o no hay cuota. Nada quedó escrito a medias. */
  | 'storage';

export type RecordField =
  | 'occurredAt'
  | 'description'
  | 'platform'
  | 'aggressor.username'
  | 'aggressor.link'
  | 'evidence.url'
  | 'evidence.file'
  | 'evidence.count'
  | 'incident.size'
  | 'contact.name'
  | 'contact.phone'
  | 'contact.count';

/** Lo que detecta la firma de los bytes. `unknown` = ninguna firma conocida. */
export type DetectedFormat = 'jpeg' | 'png' | 'webp' | 'heic' | 'gif' | 'unknown';

export class RecordError extends Error {
  readonly code: RecordErrorCode;
  readonly field: RecordField | undefined;
  readonly format: DetectedFormat | undefined;

  constructor(
    code: RecordErrorCode,
    options: { field?: RecordField; format?: DetectedFormat; cause?: unknown } = {},
  ) {
    super(options.field === undefined ? code : `${code}: ${options.field}`, { cause: options.cause });
    this.name = 'RecordError';
    this.code = code;
    this.field = options.field;
    this.format = options.format;
  }
}
