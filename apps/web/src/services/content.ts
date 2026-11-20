/**
 * Contenido que muestra la app (ADR-003, RF-37): el publicado desde el panel si está instalado y es
 * válido; si no, el contenido base del build. La ayuda NUNCA espera a la red (RNF-7).
 *
 * Ciclo:
 * 1. Al arrancar, si en la sesión anterior se descargó una versión (`pending`), se instala ahora.
 *    Así el contenido no cambia en medio de un flujo de ayuda.
 * 2. Se carga lo instalado (`active`).
 * 3. En segundo plano, una vez por sesión, se pregunta por una versión más nueva. Se verifica firma y
 *    huella con las llaves del build, se revisa el esquema y se guarda como `pending` para el próximo
 *    arranque. Cualquier fallo: se ignora y se conserva lo que había.
 */
import { useSyncExternalStore } from 'react';
import { BASELINE_CONTENT } from '../content/baseline';
import { CONTENT_PUBLIC_KEYS } from '../content/content-keys';
import { importContentPublicKey, verifyContentPackage } from '../core/content';
import { createContentRepository, type ContentManifest, type InstalledContent } from '../core/storage';
import { sessionInternals } from './access';

const repository = createContentRepository(sessionInternals.db);
let current: ContentManifest = BASELINE_CONTENT;
const listeners = new Set<() => void>();

/**
 * Un paquete válido puede traer el directorio o las guías, pero no módulos (paquetes viejos): en ese
 * caso la Academia sigue con los del build.
 */
export function mergeWithBaseline(manifest: ContentManifest): ContentManifest {
  return {
    ...manifest,
    modules: manifest.modules.length > 0 ? manifest.modules : BASELINE_CONTENT.modules,
  };
}

function adopt(installed: InstalledContent | undefined): void {
  if (installed === undefined || installed.version <= BASELINE_CONTENT.version) return;
  current = mergeWithBaseline(installed.manifest);
  for (const listener of listeners) listener();
}

/** Contenido vigente, sin esperar (para funciones que no son componentes). */
export function currentContent(): ContentManifest {
  return current;
}

export function useContent(): ContentManifest {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
    // Render sin navegador (pruebas): el contenido vigente, que al principio es el del build.
    () => current,
  );
}

/** Se llama al arrancar. No bloquea nada: si la base no abre, queda el contenido base. */
export async function startContent(): Promise<void> {
  try {
    const pending = await repository.readPending();
    if (pending !== undefined) {
      try {
        await repository.activatePending({ version: pending.version, ...(pending.sha256 === undefined ? {} : { sha256: pending.sha256 }) });
      } catch {
        await repository.discardPending().catch(() => undefined);
      }
    }
    adopt(await repository.readActive());
  } catch {
    // Sin base local (modo privado, cuota): la app sigue con el contenido base.
  }
  void checkForContentUpdate();
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

export type UpdateResult = 'disabled' | 'current' | 'saved' | 'rejected' | 'unavailable';
let checked: Promise<UpdateResult> | null = null;

/** Una vez por sesión. Devuelve qué pasó (para pruebas); la interfaz no avisa nada (E-05). */
export function checkForContentUpdate(): Promise<UpdateResult> {
  checked ??= check();
  return checked;
}

async function check(): Promise<UpdateResult> {
  if (CONTENT_PUBLIC_KEYS.length === 0) return 'disabled';
  try {
    const res = await fetch('/v1/content/latest', { cache: 'no-cache', credentials: 'omit' });
    if (!res.ok) return 'unavailable';
    const latest = (await res.json()) as { version?: unknown; descriptor?: unknown; signature?: unknown };
    if (typeof latest.version !== 'number' || typeof latest.descriptor !== 'string' || typeof latest.signature !== 'string') {
      return 'rejected';
    }
    if (latest.version <= current.version) return 'current';
    const pending = await repository.readPending().catch(() => undefined);
    if (pending !== undefined && pending.version >= latest.version) return 'current';

    const pkg = await fetch(`/v1/content/package/${latest.version}`, { credentials: 'omit' });
    if (!pkg.ok) return 'unavailable';
    const keys = await Promise.all(CONTENT_PUBLIC_KEYS.map((key) => importContentPublicKey(fromBase64(key))));
    const verified = await verifyContentPackage(
      {
        descriptorBytes: fromBase64(latest.descriptor),
        signature: fromBase64(latest.signature),
        packageBytes: new Uint8Array(await pkg.arrayBuffer()),
      },
      keys,
    );
    if (!verified.ok) return 'rejected';
    // `savePending` revisa el esquema completo; si no cumple, lanza y se conserva lo que había.
    await repository.savePending({ manifest: verified.manifest as ContentManifest, sha256: verified.sha256 });
    return 'saved';
  } catch {
    return 'rejected';
  }
}

/** Nombre y descripción de un formato según el contenido vigente (RF-37), o los del código. */
export function formatText(key: string, fallback: { label: string; detail: string }): { label: string; detail: string } {
  const format = current.reportFormats.find((item) => item.key === key);
  return { label: format?.name ?? fallback.label, detail: format?.description ?? fallback.detail };
}
