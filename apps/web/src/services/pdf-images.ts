/**
 * Imagen para el PDF (RF-09): decodifica, aplica la orientación EXIF, reduce a 2000 px como
 * máximo y vuelve a codificar como JPEG con un canvas.
 *
 * Volver a codificar DESCARTA LOS METADATOS (EXIF, incluido el GPS) del archivo que se comparte.
 * El original sigue intacto en la app, con su SHA-256, que el PDF imprime para poder comprobarlo.
 * Todo ocurre en el teléfono: sin red.
 */
import type { PdfImage } from '../core/export';

export const MAX_PDF_IMAGE_SIDE = 2000;
const JPEG_QUALITY = 0.85;

type Surface = {
  width: number;
  height: number;
  context: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  toJpeg: () => Promise<Blob>;
  release: () => void;
};

function surface(width: number, height: number): Surface {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(width, height);
    const context = canvas.getContext('2d');
    if (context === null) throw new Error('sin contexto 2d');
    return {
      width,
      height,
      context,
      toJpeg: () => canvas.convertToBlob({ type: 'image/jpeg', quality: JPEG_QUALITY }),
      release: () => {
        canvas.width = 0;
        canvas.height = 0;
      },
    };
  }
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('sin contexto 2d');
  return {
    width,
    height,
    context,
    toJpeg: () =>
      new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => (blob === null ? reject(new Error('sin JPEG')) : resolve(blob)), 'image/jpeg', JPEG_QUALITY);
      }),
    release: () => {
      canvas.width = 0;
      canvas.height = 0;
    },
  };
}

export async function toPdfJpeg(bytes: Uint8Array, mime: string): Promise<PdfImage> {
  const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: mime }), {
    imageOrientation: 'from-image',
  });
  const scale = Math.min(1, MAX_PDF_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const target = surface(width, height);
  try {
    // Fondo blanco: un PNG con transparencia saldría negro en JPEG.
    target.context.fillStyle = '#ffffff';
    target.context.fillRect(0, 0, width, height);
    target.context.drawImage(bitmap, 0, 0, width, height);
    const jpeg = new Uint8Array(await (await target.toJpeg()).arrayBuffer());
    if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('el navegador no produjo un JPEG');
    return { jpeg, width, height };
  } finally {
    bitmap.close();
    target.release();
  }
}
