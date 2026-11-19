/** Marca discreta del estado del contenido (D-18, §8.2). Sale del contenido, no del código. */
import type { Guide } from '../../core/storage';

export function ContentMark({ guide }: { readonly guide: Pick<Guide, 'reviewStatus' | 'reviewedAt'> }) {
  return (
    <footer className="content-mark">
      <p>Esta guía da pasos generales y orientativos. No es asesoría legal.</p>
      <p>
        {guide.reviewStatus === 'reviewed' && guide.reviewedAt !== null
          ? `Revisado el ${guide.reviewedAt}.`
          : 'Borrador. Falta la revisión de una persona.'}
      </p>
    </footer>
  );
}
