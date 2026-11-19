/**
 * Marco de pantalla (§1.4): actualiza <title>, lleva el foco al h1 y vuelve arriba al cambiar
 * de ruta. El h1 es real en cada pantalla.
 */
import { useEffect, useRef, type ReactNode } from 'react';

interface ScreenProps {
  readonly heading: string;
  readonly documentTitle: string;
  readonly children?: ReactNode;
}

export function Screen({ heading, documentTitle, children }: ScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    document.title = documentTitle;
    window.scrollTo(0, 0);
    headingRef.current?.focus({ preventScroll: true });
  }, [documentTitle, heading]);

  return (
    <main className="page" id="contenido">
      <h1 className="page__title" ref={headingRef} tabIndex={-1}>
        {heading}
      </h1>
      {children}
    </main>
  );
}
