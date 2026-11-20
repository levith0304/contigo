import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFERENCES, readPreferences, writePreferences, type PreferenceStorage } from './preferences';

function memory(initial: Record<string, string> = {}): PreferenceStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (key in data ? (data[key] as string) : null),
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('preferencias de accesibilidad (RF-33)', () => {
  it('sin nada guardado usa el texto normal y el tema del sistema', () => {
    expect(readPreferences(memory())).toEqual(DEFAULT_PREFERENCES);
  });

  it('lo que se guarda vuelve a leerse igual', () => {
    const store = memory();
    expect(writePreferences(store, { text: 'xlarge', theme: 'dark' })).toBe(true);
    expect(readPreferences(store)).toEqual({ text: 'xlarge', theme: 'dark' });
  });

  it('un valor desconocido o ilegible vuelve al valor por defecto', () => {
    expect(readPreferences(memory({ 'p.ts': 'gigante', 'p.th': 'neón' }))).toEqual(DEFAULT_PREFERENCES);
  });

  it('si el almacenamiento está bloqueado, no falla y usa el valor por defecto', () => {
    const broken: PreferenceStorage = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('bloqueado');
      },
    };
    expect(readPreferences(broken)).toEqual(DEFAULT_PREFERENCES);
    expect(writePreferences(broken, { text: 'large', theme: 'light' })).toBe(false);
    expect(writePreferences(null, { text: 'large', theme: 'light' })).toBe(false);
  });
});
