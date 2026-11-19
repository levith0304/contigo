/**
 * Aplica la identidad del modo al documento de la app: manifiesto (lo que se instala), favicon,
 * ícono de iPhone, `theme-color` y color de la cobertura de Salir. El HTML estático ya trae la
 * identidad camuflada, así que solo cambia algo en modo `transparent`.
 * Crear <link> y asignar `href` no son destinos de Trusted Types.
 */
import {
  browserStorage,
  IDENTITIES,
  readAppearance,
  writeAppearance,
  type Appearance,
} from './appearance';

function setLink(rel: string, href: string): void {
  let link = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (link === null) {
    link = document.createElement('link');
    link.rel = rel;
    document.head.append(link);
  }
  link.href = href;
}

export function applyAppearance(mode: Appearance): void {
  const identity = IDENTITIES[mode];
  setLink('manifest', identity.manifest);
  setLink('icon', identity.icon);
  setLink('apple-touch-icon', identity.touchIcon);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', identity.themeColor);
  document.documentElement.dataset.appearance = mode;
}

/** Modo vigente, leído del dispositivo. */
export function currentAppearance(): Appearance {
  return readAppearance(browserStorage());
}

/**
 * Cambia el modo (RF-15, D-05: se elige en Ajustes, `features/settings/Settings.tsx`). Si no se
 * puede guardar, no cambia nada y devuelve `false`: la pantalla de salida seguiría en camuflado.
 */
export function setAppearance(mode: Appearance): boolean {
  if (!writeAppearance(browserStorage(), mode)) return false;
  applyAppearance(mode);
  return true;
}
