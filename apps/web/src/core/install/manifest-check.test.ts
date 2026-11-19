/** AC-2.8 (validación automática): los manifiestos REALES de `public/m/` cumplen ADR-004. */
import { describe, expect, it } from 'vitest';
import calcRaw from '../../../public/m/calc.webmanifest?raw';
import contigoRaw from '../../../public/m/contigo.webmanifest?raw';
import { IDENTITIES } from '../../appearance/appearance';
import { checkManifest, checkManifestSet, forbiddenIn } from './manifest-check';

const calc: unknown = JSON.parse(calcRaw);
const contigo: unknown = JSON.parse(contigoRaw);

describe('manifiestos publicados', () => {
  it('Calculadora (discreta) y Contigo (visible) no tienen problemas, y sus id son distintos', () => {
    expect(
      checkManifestSet([
        { label: 'calc', manifest: calc, role: 'discreet' },
        { label: 'contigo', manifest: contigo, role: 'visible' },
      ]),
    ).toEqual([]);
  });

  it('la app enlaza exactamente estos dos manifiestos, uno por modo', () => {
    expect(IDENTITIES.camouflaged.manifest).toBe('/m/calc.webmanifest');
    expect(IDENTITIES.transparent.manifest).toBe('/m/contigo.webmanifest');
    // Los íconos de pestaña e iPhone del modo discreto tampoco delatan nada.
    expect(forbiddenIn(`${IDENTITIES.camouflaged.icon} ${IDENTITIES.camouflaged.touchIcon}`, 'discreet')).toEqual([]);
  });

  it('el color de la versión discreta coincide con el de la pantalla y la salida camufladas', () => {
    expect((calc as { theme_color: string }).theme_color.toLowerCase()).toBe(IDENTITIES.camouflaged.themeColor.toLowerCase());
  });
});

describe('el validador detecta lo que debe', () => {
  const base = JSON.parse(calcRaw) as Record<string, unknown>;

  it('"Contigo", "ayuda" o "acoso" en una versión discreta, también con acentos o mayúsculas', () => {
    expect(checkManifest({ ...base, name: 'Contigo' }, 'discreet')).toContainEqual({ field: 'name', problem: 'contiene "contigo"' });
    expect(checkManifest({ ...base, short_name: 'Ayúda' }, 'discreet')).toContainEqual({
      field: 'short_name',
      problem: 'contiene "ayuda"',
    });
    expect(
      checkManifest({ ...base, icons: [{ src: '/icons/acoso-192.png', sizes: '192x192', type: 'image/png' }] }, 'discreet'),
    ).toContainEqual({ field: 'icons[0].src', problem: 'contiene "acoso"' });
    // En la versión visible "Contigo" sí se permite, pero el resto de la lista no.
    expect(checkManifest({ ...base, name: 'Contigo' }, 'visible')).toEqual([]);
    expect(checkManifest({ ...base, name: 'Denuncia' }, 'visible')).toContainEqual({ field: 'name', problem: 'contiene "denuncia"' });
  });

  it('campos que faltan, start_url fuera de scope, íconos incompletos e id repetido', () => {
    const { id: _id, ...noId } = base;
    expect(checkManifest(noId, 'discreet')).toContainEqual({ field: 'id', problem: 'falta' });
    expect(checkManifest({ ...base, start_url: '/otra/', scope: '/app/' }, 'discreet')).toContainEqual({
      field: 'start_url',
      problem: 'fuera de scope',
    });
    expect(checkManifest({ ...base, icons: [{ src: '/i.png', sizes: '192x192', type: 'image/png' }] }, 'discreet')).toEqual(
      expect.arrayContaining([
        { field: 'icons', problem: 'falta el de 512x512' },
        { field: 'icons', problem: 'falta uno maskable' },
      ]),
    );
    expect(
      checkManifestSet([
        { label: 'a', manifest: base, role: 'discreet' },
        { label: 'b', manifest: base, role: 'discreet' },
      ]),
    ).toContainEqual({ field: 'id', problem: 'repetido entre versiones' });
  });
});
