/** RF-11 / AC-3.4 (parte automática): guía de cómo denunciar, en borrador y sin inventar trámites. */
import { describe, expect, it } from 'vitest';
import { REPORT_GUIDES, reportGuideAt } from './report-guides';

const text = JSON.stringify(REPORT_GUIDES);

describe('guía de cómo denunciar (C-27)', () => {
  it('cubre la vía oficial y las 5 redes aprobadas, en las posiciones 1 a 6', () => {
    expect(REPORT_GUIDES.map((guide) => guide.title)).toEqual(['Ante una autoridad', 'WhatsApp', 'Facebook', 'Instagram', 'TikTok', 'X']);
    expect(REPORT_GUIDES.map((guide) => guide.position)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(new Set(REPORT_GUIDES.map((guide) => guide.key)).size).toBe(6);
    expect(reportGuideAt(3)?.title).toBe('Facebook');
    expect(reportGuideAt(7)).toBeUndefined();
  });

  it('la vía oficial menciona Policía Cibernética, Fiscalía o Ministerio Público y la Ley Olimpia', () => {
    const official = JSON.stringify(reportGuideAt(1));
    for (const term of ['Policía Cibernética', 'Ministerio Público', 'Fiscalía', 'Ley Olimpia', 'no es asesoría legal']) {
      expect(official).toContain(term);
    }
  });

  it('todo sigue en borrador hasta la revisión humana (D-18)', () => {
    for (const guide of REPORT_GUIDES) expect({ key: guide.key, status: guide.reviewStatus, at: guide.reviewedAt }).toEqual({
      key: guide.key,
      status: 'pending',
      at: null,
    });
  });

  it('cada red pide guardar pruebas antes y avisa que los menús cambian', () => {
    for (const guide of REPORT_GUIDES.slice(1)) {
      expect(guide.steps[0]?.verb).toBe('Guarda pruebas antes de reportar o bloquear.');
      expect(guide.note).toMatch(/menús cambian/);
    }
  });

  it('claves opacas, sin la marca y sin marcar género gramatical', () => {
    for (const guide of REPORT_GUIDES) expect(guide.key).toMatch(/^r\d$/);
    expect(text).not.toMatch(/contigo/i);
    expect(text).not.toMatch(/\b(sola|lista|segura|tranquila|víctima)\b/i);
  });
});
