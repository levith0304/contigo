/**
 * Ajustes de accesibilidad (RF-33): tamaño del texto y tema claro/oscuro.
 *
 * - Se guardan en el dispositivo (`localStorage`, como el modo de apariencia). No son datos del caso.
 * - Falla hacia lo normal: si no se puede leer o guardar, se usan los valores por defecto.
 * - Se aplican a <html> con `data-text` y `data-theme`; los estilos viven en `tokens.css`.
 */
export type TextSize = 'normal' | 'large' | 'xlarge';
export type ThemeChoice = 'system' | 'light' | 'dark';

export interface Preferences {
  readonly text: TextSize;
  readonly theme: ThemeChoice;
}

export const DEFAULT_PREFERENCES: Preferences = { text: 'normal', theme: 'system' };

const TEXT_KEY = 'p.ts';
const THEME_KEY = 'p.th';
const TEXT_VALUES: readonly TextSize[] = ['normal', 'large', 'xlarge'];
const THEME_VALUES: readonly ThemeChoice[] = ['system', 'light', 'dark'];

export type PreferenceStorage = Pick<Storage, 'getItem' | 'setItem'>;

/** Valor ausente, ilegible o desconocido ⇒ el valor por defecto. */
export function readPreferences(storage: PreferenceStorage | null): Preferences {
  try {
    const text = storage?.getItem(TEXT_KEY) ?? null;
    const theme = storage?.getItem(THEME_KEY) ?? null;
    return {
      text: TEXT_VALUES.find((value) => value === text) ?? DEFAULT_PREFERENCES.text,
      theme: THEME_VALUES.find((value) => value === theme) ?? DEFAULT_PREFERENCES.theme,
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

/** `true` si se guardó; `false` si el almacenamiento está bloqueado o lleno. */
export function writePreferences(storage: PreferenceStorage | null, next: Preferences): boolean {
  try {
    if (storage === null) return false;
    storage.setItem(TEXT_KEY, next.text);
    storage.setItem(THEME_KEY, next.theme);
    return true;
  } catch {
    return false;
  }
}

/** Aplica las preferencias al documento. Sin atributo = lo que diga el sistema (tema) o normal (texto). */
export function applyPreferences(root: HTMLElement, prefs: Preferences): void {
  if (prefs.text === 'normal') delete root.dataset.text;
  else root.dataset.text = prefs.text;
  if (prefs.theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = prefs.theme;
}

/** `localStorage` puede lanzar al solo accederlo (almacenamiento bloqueado). */
export function preferenceStorage(): PreferenceStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
