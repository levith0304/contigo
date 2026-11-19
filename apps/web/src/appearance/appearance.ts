/**
 * Modo de apariencia (decisión del responsable, Etapa 3): `camouflaged` (calculadora) o
 * `transparent` (Contigo). Por defecto, `camouflaged`.
 *
 * Se guarda en `localStorage`, no en IndexedDB: la pantalla de salida necesita leerlo de forma
 * SÍNCRONA antes de pintar; un instante de marca en modo camuflado delataría la app. Sin
 * cifrar (preferencia, no dato del caso). Clave y valores sin significado legible.
 *
 * Falla hacia lo seguro: valor ausente, ilegible, desconocido o almacenamiento bloqueado
 * ⇒ `camouflaged`.
 */
export type Appearance = 'camouflaged' | 'transparent';

export const APPEARANCE_KEY = 'p.a';
const STORED: Readonly<Record<Appearance, string>> = { camouflaged: 'c', transparent: 't' };
export const DEFAULT_APPEARANCE: Appearance = 'camouflaged';

export type AppearanceStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function readAppearance(storage: AppearanceStorage | null): Appearance {
  try {
    return storage?.getItem(APPEARANCE_KEY) === STORED.transparent ? 'transparent' : DEFAULT_APPEARANCE;
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

/** Devuelve `false` si no se pudo guardar (modo privado, cuota): la app sigue en camuflado. */
export function writeAppearance(storage: AppearanceStorage | null, mode: Appearance): boolean {
  try {
    if (storage === null) return false;
    storage.setItem(APPEARANCE_KEY, STORED[mode]);
    return true;
  } catch {
    return false;
  }
}

/** `localStorage` puede lanzar al solo accederlo (sitio con almacenamiento bloqueado). */
export function browserStorage(): AppearanceStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export interface AppearanceIdentity {
  /** Manifiesto que la app enlaza: define nombre e ícono al instalar. */
  readonly manifest: string;
  readonly icon: string;
  readonly touchIcon: string;
  readonly themeColor: string;
}

export const IDENTITIES: Readonly<Record<Appearance, AppearanceIdentity>> = {
  camouflaged: {
    manifest: '/m/calc.webmanifest',
    icon: '/icons/calc.svg',
    touchIcon: '/icons/calc-180.png',
    themeColor: '#20262B',
  },
  transparent: {
    manifest: '/m/contigo.webmanifest',
    icon: '/icons/contigo.svg',
    touchIcon: '/icons/contigo-180.png',
    themeColor: '#1D5C70',
  },
};
