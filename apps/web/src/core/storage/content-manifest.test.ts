import { describe, expect, it } from 'vitest';
import { collectManifestIssues, isCalendarDate, isContentManifest } from './content-manifest';
import { makeManifest } from './test-fixtures';

type Loose = Record<string, unknown>;

function manifestWith(change: (guide: Loose, line: Loose, manifest: Loose) => void): unknown {
  const manifest = makeManifest() as unknown as Loose;
  const guide = (manifest.guides as Loose[])[0] as Loose;
  const line = (manifest.helpDirectory as Loose[])[0] as Loose;
  change(guide, line, manifest);
  return manifest;
}

describe('manifiesto de la Fase 1', () => {
  it('acepta guías y directorio sin verificar, con modules y reportFormats vacíos', () => {
    const manifest = makeManifest();
    expect(collectManifestIssues(manifest)).toEqual([]);
    expect(manifest.modules).toEqual([]);
    expect(manifest.reportFormats).toEqual([]);
  });

  it('acepta una guía sin introducción ni nota', () => {
    expect(
      isContentManifest(
        manifestWith((guide) => {
          delete guide.intro;
          delete guide.note;
        }),
      ),
    ).toBe(true);
  });

  it('desde la Fase 4 valida el interior de modules', () => {
    expect(isContentManifest(manifestWith((_g, _l, manifest) => (manifest.modules = [{ futuro: true }])))).toBe(false);
  });

  it('acepta una verificación completa', () => {
    const verified = manifestWith((_guide, line) => {
      line.source = 'fuente-ficticia-de-prueba';
      line.lastVerifiedAt = '2000-01-01';
    });
    expect(collectManifestIssues(verified)).toEqual([]);
  });

  it('acepta una guía revisada con fecha', () => {
    const reviewed = manifestWith((guide) => {
      guide.reviewStatus = 'reviewed';
      guide.reviewedAt = '2000-01-01';
    });
    expect(collectManifestIssues(reviewed)).toEqual([]);
  });
});

describe('reglas de D-18: no se inventa ni se omite la verificación', () => {
  const rejected: Array<[string, (guide: Loose, line: Loose, manifest: Loose) => void]> = [
    ['fuente sin fecha', (_g, line) => (line.source = 'x')],
    ['fecha sin fuente', (_g, line) => (line.lastVerifiedAt = '2000-01-01')],
    ['source ausente', (_g, line) => delete line.source],
    ['lastVerifiedAt ausente', (_g, line) => delete line.lastVerifiedAt],
    ['fecha que no existe', (_g, line) => {
      line.source = 'x';
      line.lastVerifiedAt = '2000-02-31';
    }],
    ['fecha con hora', (_g, line) => {
      line.source = 'x';
      line.lastVerifiedAt = '2000-01-01T00:00:00.000Z';
    }],
    ['fuente vacía', (_g, line) => {
      line.source = '  ';
      line.lastVerifiedAt = '2000-01-01';
    }],
    ['SMS sin fuente', (_g, line) => (line.smsNumber = '5555335533')],
    ['WhatsApp sin fuente', (_g, line) => (line.whatsappNumber = '5555335533')],
    ['guía pendiente con fecha', (guide) => (guide.reviewedAt = '2000-01-01')],
    ['guía revisada sin fecha', (guide) => (guide.reviewStatus = 'reviewed')],
    ['estado de revisión desconocido', (guide) => (guide.reviewStatus = 'draft')],
    ['reviewedAt ausente', (guide) => delete guide.reviewedAt],
  ];

  it.each(rejected)('rechaza: %s', (_name, change) => {
    expect(collectManifestIssues(manifestWith(change))).not.toEqual([]);
  });
});

describe('forma', () => {
  const rejected: Array<[string, (guide: Loose, line: Loose, manifest: Loose) => void]> = [
    ['sin guías', (_g, _l, manifest) => (manifest.guides = [])],
    ['guías ausentes', (_g, _l, manifest) => delete manifest.guides],
    ['sin líneas', (_g, _l, manifest) => (manifest.helpDirectory = [])],
    ['modules ausente', (_g, _l, manifest) => delete manifest.modules],
    ['reportFormats ausente', (_g, _l, manifest) => delete manifest.reportFormats],
    ['versión cero', (_g, _l, manifest) => (manifest.version = 0)],
    ['generatedAt inválida', (_g, _l, manifest) => (manifest.generatedAt = 'ayer')],
    ['guía sin pasos', (guide) => (guide.steps = [])],
    ['paso sin detalle', (guide) => (guide.steps = [{ verb: 'Verbo.' }])],
    ['clave con mayúsculas', (guide) => (guide.key = 'Amenazas')],
    ['clave repetida', (guide) => (guide.key = 'g2')],
    ['posición repetida', (guide) => (guide.position = 2)],
    ['introducción nula', (guide) => (guide.intro = null)],
    ['línea sin canales', (_g, line) => delete line.phone],
    ['teléfono con letras', (_g, line) => (line.phone = 'llama-ya')],
    ['web sin http', (_g, line) => (line.webUrl = 'javascript:alert(1)')],
  ];

  it.each(rejected)('rechaza: %s', (_name, change) => {
    expect(isContentManifest(manifestWith(change))).toBe(false);
  });

  it('rechaza lo que no es objeto', () => {
    expect(isContentManifest(null)).toBe(false);
    expect(isContentManifest([])).toBe(false);
  });

  it('los problemas nombran rutas, no valores', () => {
    const issues = collectManifestIssues(manifestWith((_g, line) => (line.phone = 'valor-secreto')));
    expect(issues.join(' ')).toContain('helpDirectory[0].phone');
    expect(issues.join(' ')).not.toContain('valor-secreto');
  });
});

describe('isCalendarDate', () => {
  it('acepta fechas reales y rechaza el resto', () => {
    expect(isCalendarDate('2024-02-29')).toBe(true);
    expect(isCalendarDate('2023-02-29')).toBe(false);
    expect(isCalendarDate('2024-13-01')).toBe(false);
    expect(isCalendarDate('01/02/2024')).toBe(false);
    expect(isCalendarDate(20240229)).toBe(false);
  });
});
