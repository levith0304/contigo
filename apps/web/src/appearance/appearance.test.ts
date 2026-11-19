import { describe, expect, it } from 'vitest';
import calcManifestRaw from '../../public/m/calc.webmanifest?raw';
import contigoManifestRaw from '../../public/m/contigo.webmanifest?raw';
import { EXIT_URL, EXIT_VIEWS, exitView } from '../exit/view';
import {
  APPEARANCE_KEY,
  DEFAULT_APPEARANCE,
  IDENTITIES,
  readAppearance,
  writeAppearance,
  type AppearanceStorage,
} from './appearance';

function memoryStorage(initial: Record<string, string> = {}): AppearanceStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

const throwing: AppearanceStorage = {
  getItem: () => {
    throw new DOMException('bloqueado', 'SecurityError');
  },
  setItem: () => {
    throw new DOMException('lleno', 'QuotaExceededError');
  },
};

const BRAND = /contigo|acos|ayuda|expediente|violencia|denuncia/i;

describe('preferencia de apariencia', () => {
  it('por defecto es camuflado', () => {
    expect(DEFAULT_APPEARANCE).toBe('camouflaged');
    expect(readAppearance(memoryStorage())).toBe('camouflaged');
  });

  it('guarda y lee el modo transparente, y vuelve a camuflado', () => {
    const s = memoryStorage();
    expect(writeAppearance(s, 'transparent')).toBe(true);
    expect(readAppearance(s)).toBe('transparent');
    expect(writeAppearance(s, 'camouflaged')).toBe(true);
    expect(readAppearance(s)).toBe('camouflaged');
  });

  it('falla hacia lo seguro: valor desconocido, sin almacenamiento o almacenamiento que lanza', () => {
    for (const value of ['', 'transparent', 'T', ' t', 'x', '1']) {
      expect(readAppearance(memoryStorage({ [APPEARANCE_KEY]: value }))).toBe('camouflaged');
    }
    expect(readAppearance(null)).toBe('camouflaged');
    expect(readAppearance(throwing)).toBe('camouflaged');
    expect(writeAppearance(throwing, 'transparent')).toBe(false);
    expect(writeAppearance(null, 'transparent')).toBe(false);
  });

  it('la clave y el valor guardados no revelan nada legible', () => {
    const s = memoryStorage();
    writeAppearance(s, 'transparent');
    expect(JSON.stringify(s.data)).not.toMatch(BRAND);
    expect(JSON.stringify(s.data)).not.toMatch(/camoufl|transparent|apariencia/i);
  });
});

describe('pantalla de salida (RF-04)', () => {
  it('camuflado: solo fondo e ícono de calculadora, sin texto', () => {
    const view = exitView('camouflaged');
    expect(view.message).toBeNull();
    expect(view.image).toBe('/icons/calc.svg');
    expect(view.title).toBe('Calculadora');
    expect(JSON.stringify(view)).not.toMatch(BRAND);
  });

  it('transparente: logotipo de Contigo y "Sesión cerrada por seguridad"', () => {
    const view = exitView('transparent');
    expect(view.image).toBe('/icons/contigo.svg');
    expect(view.message).toBe('Sesión cerrada por seguridad');
  });

  it('ningún modo ofrece controles ni enlaces de regreso', () => {
    for (const view of Object.values(EXIT_VIEWS)) {
      expect(Object.keys(view).sort()).toEqual(['className', 'image', 'message', 'themeColor', 'title']);
      expect(JSON.stringify(view)).not.toMatch(/href|#\/|volver|regresar|entrar/i);
    }
  });

  it('la URL de salida es neutra', () => {
    expect(EXIT_URL).toBe('/s/');
    expect(EXIT_URL).not.toMatch(BRAND);
  });
});

describe('manifiestos de instalación', () => {
  const calc = JSON.parse(calcManifestRaw) as Record<string, unknown>;
  const contigo = JSON.parse(contigoManifestRaw) as Record<string, unknown>;

  it('ambos abren directo en Inicio y tienen identidades distintas y estables', () => {
    expect(calc.start_url).toBe('/');
    expect(contigo.start_url).toBe('/');
    expect(calc.id).not.toBe(contigo.id);
    expect(calc.scope).toBe('/');
  });

  it('el de calculadora no menciona la marca ni el tema en ningún campo', () => {
    expect(calcManifestRaw).not.toMatch(BRAND);
    expect(calc.name).toBe('Calculadora');
  });

  it('cada identidad de la app enlaza su manifiesto', () => {
    expect(IDENTITIES.camouflaged.manifest).toBe('/m/calc.webmanifest');
    expect(IDENTITIES.transparent.manifest).toBe('/m/contigo.webmanifest');
    expect(JSON.stringify(IDENTITIES.camouflaged)).not.toMatch(BRAND);
  });
});
