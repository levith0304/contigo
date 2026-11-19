/**
 * Bloque 3 (RF-02, RF-03, decisión 911). Contenido base, enlaces `tel:` y render real de las
 * pantallas con `react-dom/server` (sin DOM ni red: lo mismo que se ve sin conexión).
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';
import type { RouteId } from '../../app/routes';
import { BASELINE_CONTENT, findGuide, IMMEDIATE_GUIDE_KEY, RECORD_GUIDE_KEY, typeGuides } from '../../content/baseline';
import { EMERGENCY_HREF, telHref } from '../../content/phone';
import { collectManifestIssues, isContentManifest } from '../../core/storage';
import { Directory, verificationText } from './Directory';
import { GuideSelector, GuideView, ImmediateGuide, RecordGuidance } from './GuideScreens';
import { Home } from './Home';
import { captureIncidentTime, formatIncidentTime, incidentTime, resetIncidentTime } from './incident-time';

const hrefs = (html: string): string[] => [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1] ?? '');
const telLinks = (html: string): string[] => hrefs(html).filter((h) => h.startsWith('tel:'));
const TEL = /^tel:\+?[0-9]{3,15}$/;
/** React escapa las comillas al renderizar. */
const html$ = (text: string): string => text.replaceAll('"', '&quot;');

afterEach(() => resetIncidentTime());

describe('contenido base empaquetado', () => {
  it('cumple el esquema ContentManifest de core/storage', () => {
    expect(collectManifestIssues(BASELINE_CONTENT)).toEqual([]);
    expect(isContentManifest(BASELINE_CONTENT)).toBe(true);
  });

  it('D-18: todo es borrador y ninguna línea tiene fuente ni fecha inventada', () => {
    for (const guide of BASELINE_CONTENT.guides) {
      expect(guide.reviewStatus).toBe('pending');
      expect(guide.reviewedAt).toBeNull();
    }
    for (const line of BASELINE_CONTENT.helpDirectory) {
      expect(line.source).toBeNull();
      expect(line.lastVerifiedAt).toBeNull();
      expect(line.smsNumber ?? line.whatsappNumber).toBeUndefined();
    }
  });

  it('el 911 es constante del sistema, no un dato del paquete de contenido', () => {
    expect(BASELINE_CONTENT.helpDirectory.some((line) => line.phone?.replace(/\D/g, '') === '911')).toBe(false);
  });

  it('las 4 guías de RF-03, en orden, con claves opacas', () => {
    expect(typeGuides().map((g) => g.title)).toEqual(['Mensajes ofensivos', 'Perfil falso', 'Contenido íntimo', 'Amenazas']);
    for (const guide of BASELINE_CONTENT.guides) expect(guide.key).toMatch(/^g[0-9]$/);
  });
});

describe('enlaces tel: (RF-02, decisión 911)', () => {
  it('formato: solo dígitos, sin espacios ni parámetros', () => {
    expect(EMERGENCY_HREF).toBe('tel:911');
    expect(telHref('55 5533 5533')).toBe('tel:5555335533');
    expect(telHref('088')).toBe('tel:088');
    expect(telHref('+52 55 1234-5678')).toBe('tel:+525512345678');
  });

  it.each(['', '91', '911;ext=1', '911?body=x', 'tel:911', 'abc', '55 55a5 5533', '1234567890123456'])(
    'rechaza lo que no es marcable: %j',
    (value) => {
      expect(() => telHref(value)).toThrow();
    },
  );

  it('cada línea del directorio produce un tel: válido', () => {
    for (const line of BASELINE_CONTENT.helpDirectory) expect(telHref(line.phone ?? '')).toMatch(TEL);
  });
});

describe('render de pantallas (sin conexión: todo sale del bundle)', () => {
  it('Inicio: "Me están acosando" NO llama; "Llamar al 911" sí, con tel:911', () => {
    const html = renderToStaticMarkup(<Home />);
    expect(html).toMatch(/<button[^>]*class="help-btn"[^>]*>.*Me están acosando/);
    expect(telLinks(html)).toEqual(['tel:911']);
    expect(html).toContain('Llamar al 911');
  });

  it('guía inmediata: hora anotada, pasos, 911 y los 4 tipos; marca de borrador', () => {
    captureIncidentTime(new Date(2026, 10, 6, 21, 14));
    const html = renderToStaticMarkup(<ImmediateGuide />);
    expect(html).toContain('6 nov 2026, 9:14 p. m.');
    expect(html).toContain('Aún no se guarda.');
    for (const step of BASELINE_CONTENT.guides.find((g) => g.key === IMMEDIATE_GUIDE_KEY)?.steps ?? []) {
      expect(html).toContain(step.verb);
    }
    expect(telLinks(html)).toEqual(['tel:911']);
    expect(hrefs(html)).toEqual(expect.arrayContaining(['#/a2/1', '#/a2/2', '#/a2/3', '#/a2/4']));
    expect(html).toContain('Borrador. Falta la revisión de una persona.');
  });

  it('selector: las 4 guías con su descripción', () => {
    const html = renderToStaticMarkup(<GuideSelector />);
    for (const guide of typeGuides()) {
      expect(html).toContain(guide.title);
      expect(html).toContain(guide.description);
    }
  });

  it.each([
    ['/a2/1', 'Mensajes ofensivos', false],
    ['/a2/2', 'Perfil falso', false],
    ['/a2/3', 'Contenido íntimo', false],
    ['/a2/4', 'Amenazas', true],
  ] as const)('guía %s: todos sus pasos, marca orientativa; 911 solo en Amenazas', (route, title, has911) => {
    const html = renderToStaticMarkup(<GuideView route={route as RouteId} />);
    const guide = typeGuides().find((g) => g.title === title);
    expect(guide).toBeDefined();
    expect(html).toContain(`>${title}<`);
    for (const step of guide?.steps ?? []) {
      expect(html).toContain(html$(step.verb));
      expect(html).toContain(html$(step.detail));
    }
    expect(html).toContain('orientativos. No es asesoría legal.');
    expect(html).toContain('Borrador. Falta la revisión de una persona.');
    expect(telLinks(html)).toEqual(has911 ? ['tel:911'] : []);
  });

  it('directorio: 911 primero y sin etiqueta; las demás "sin verificar"; sin "Escribir"', () => {
    const html = renderToStaticMarkup(<Directory />);
    expect(telLinks(html)).toEqual(['tel:911', 'tel:5555335533', 'tel:088']);
    const at911 = html.indexOf('Llamar al 911');
    const firstLabel = html.indexOf('Última verificación');
    expect(at911).toBeGreaterThan(-1);
    expect(at911).toBeLessThan(html.indexOf('Consejo Ciudadano'));
    expect(html.slice(at911, html.indexOf('Consejo Ciudadano'))).not.toContain('verificación');
    expect(html.match(/Última verificación: sin verificar/g)).toHaveLength(2);
    expect(firstLabel).toBeGreaterThan(at911);
    expect(html).not.toMatch(/Escribir|sms:|wa\.me/);
  });

  it('texto de verificación: solo con fuente y fecha reales', () => {
    expect(verificationText({ source: null, lastVerifiedAt: null })).toBe('Última verificación: sin verificar');
    expect(verificationText({ source: 'x', lastVerifiedAt: null })).toBe('Última verificación: sin verificar');
    expect(verificationText({ source: 'Sitio oficial', lastVerifiedAt: '2026-11-01' })).toBe(
      'Última verificación: 2026-11-01. Fuente: Sitio oficial.',
    );
  });
});

describe('Anotar lo que pasó (/#/a5) y AC-1.1', () => {
  it('bloqueado: orientación sin formulario ni campos, con la hora, los pasos y la opción de guardar con PIN', () => {
    captureIncidentTime(new Date(2026, 10, 6, 21, 14));
    const html = renderToStaticMarkup(<RecordGuidance onSave={() => undefined} />);
    expect(html).not.toMatch(/<form|<input|<textarea|<select|type="submit"|contenteditable/);
    expect(html).toContain('6 nov 2026, 9:14 p. m.');
    // Fase 2: ya se puede guardar, pero solo con PIN (D-02). La ayuda nunca lo pide.
    expect(html).toContain('Guardar en mi expediente');
    expect(html).not.toContain('Esta versión todavía no puede guardar');
    for (const step of findGuide(RECORD_GUIDE_KEY)?.steps ?? []) {
      expect(html).toContain(html$(step.verb));
      expect(html).toContain(html$(step.detail));
    }
    expect(html).toMatch(/Toma capturas|Copia los enlaces|No borres nada/);
    expect(telLinks(html)).toEqual(['tel:911']);
    expect(html).toContain('Borrador. Falta la revisión de una persona.');
  });

  it('el texto no marca género gramatical', () => {
    const text = JSON.stringify(BASELINE_CONTENT);
    expect(text).not.toMatch(/\b(sola|lista|segura|tranquila|víctima)\b/i);
  });

  it('la guía inmediata termina con "Anotar lo que pasó" (2.º toque de AC-1.1)', () => {
    const html = renderToStaticMarkup(<ImmediateGuide />);
    const anotar = html.lastIndexOf('Anotar lo que pasó');
    expect(anotar).toBeGreaterThan(html.lastIndexOf('#/a2/4'));
    expect(html.match(/Anotar lo que pasó/g)).toHaveLength(1);
  });

  it('la orientación de anotar no aparece en el selector de tipos', () => {
    expect(typeGuides().some((g) => g.key === RECORD_GUIDE_KEY)).toBe(false);
  });
});

describe('hora del registro iniciado (RF-01)', () => {
  it('conserva la primera hora y no la reemplaza', () => {
    captureIncidentTime(new Date(2026, 0, 2, 0, 5));
    captureIncidentTime(new Date(2026, 0, 2, 10, 0));
    expect(formatIncidentTime(incidentTime() as Date)).toBe('2 ene 2026, 12:05 a. m.');
  });

  it('mediodía y medianoche', () => {
    expect(formatIncidentTime(new Date(2026, 4, 9, 12, 0))).toBe('9 may 2026, 12:00 p. m.');
    expect(formatIncidentTime(new Date(2026, 4, 9, 0, 0))).toBe('9 may 2026, 12:00 a. m.');
  });
});
