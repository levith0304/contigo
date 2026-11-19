/**
 * Marco de pantalla (§1.4): actualiza <title>, lleva el foco al h1 y vuelve arriba al cambiar
 * de ruta. El h1 es real en cada pantalla.
 *
 * `chat` (rediseño "Conversación de confianza"): el h1 se pinta como el primer mensaje de Contigo.
 * Sigue siendo el mismo h1, con el mismo texto y el mismo foco.
 */
import { useEffect, useRef, type ReactNode } from 'react';

interface ScreenProps {
  readonly heading: string;
  readonly documentTitle: string;
  readonly chat?: boolean;
  readonly children?: ReactNode;
}

export function Screen({ heading, documentTitle, chat = false, children }: ScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = documentTitle;
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [documentTitle, heading]);

  return (
    <main className={chat ? 'page page--chat' : 'page'} id="contenido">
      <h1 className={chat ? 'page__title bubble bubble--title' : 'page__title'} ref={headingRef} tabIndex={-1}>
        {heading}
      </h1>
      {children}
    </main>
  );
}
