/**
 * Contenido publicado desde el panel (RF-37, AC-7.2; ADR-003) en la app, con IndexedDB simulado y un
 * servidor simulado que firma como el real (ECDSA P-256, firma cruda de 64 B, mismo contexto).
 *
 * - Un paquete bien firmado se descarga, se guarda como pendiente y se instala al SIGUIENTE arranque.
 * - Uno alterado o firmado con otra llave se rechaza y la app sigue con lo que tenía.
 * - Sin llaves en el build, la app ni siquiera pregunta.
 */
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASELINE_CONTENT } from '../content/baseline';
import { CONTENT_SIGNATURE_CONTEXT } from '../core/content';

const encoder = new TextEncoder();

function base64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** "Servidor" que publica la versión 2 con un nombre de línea cambiado. */
async function publishedRelease(signer: CryptoKeyPair, tamper = false) {
  const manifest = {
    ...BASELINE_CONTENT,
    version: 2,
    generatedAt: '2026-11-19T12:00:00.000Z',
    helpDirectory: BASELINE_CONTENT.helpDirectory.map((entry, index) =>
      index === 0 ? { ...entry, name: 'Línea publicada desde el panel' } : entry,
    ),
  };
  const packageBytes = encoder.encode(JSON.stringify(manifest));
  const descriptor = encoder.encode(
    JSON.stringify({ v: 1, version: 2, schemaVersion: 1, size: packageBytes.byteLength, sha256: await sha256Hex(packageBytes) }),
  );
  const message = new Uint8Array([...encoder.encode(CONTENT_SIGNATURE_CONTEXT), ...descriptor]);
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer.privateKey, message));
  if (tamper) packageBytes[20] = (packageBytes[20] as number) ^ 1;
  return { packageBytes, latest: { version: 2, descriptor: base64(descriptor), signature: base64(signature) } };
}

function fakeServer(release: { packageBytes: Uint8Array; latest: unknown }) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/v1/content/latest') return new Response(JSON.stringify(release.latest), { status: 200 });
    if (url === '/v1/content/package/2') return new Response(release.packageBytes as Uint8Array<ArrayBuffer>, { status: 200 });
    return new Response(null, { status: 404 });
  });
}

async function newKeyPair(): Promise<{ pair: CryptoKeyPair; publicBase64: string }> {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])) as CryptoKeyPair;
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { pair, publicBase64: base64(raw) };
}

/** Un "arranque" nuevo de la app: módulos frescos, la misma base local. */
async function boot() {
  vi.resetModules();
  return import('./content');
}

describe('contenido publicado (RF-37, AC-7.2)', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('se descarga y verifica, y se instala al siguiente arranque (no a la mitad de un flujo)', async () => {
    const { pair, publicBase64 } = await newKeyPair();
    vi.stubEnv('VITE_CONTENT_PUBLIC_KEYS', publicBase64);
    vi.stubGlobal('fetch', fakeServer(await publishedRelease(pair)));

    const first = await boot();
    expect(await first.checkForContentUpdate()).toBe('saved');
    // En esta sesión todavía se ve el contenido del build.
    expect(first.currentContent().helpDirectory[0]?.name).toBe(BASELINE_CONTENT.helpDirectory[0]?.name);

    const second = await boot();
    await second.startContent();
    expect(second.currentContent().version).toBe(2);
    expect(second.currentContent().helpDirectory[0]?.name).toBe('Línea publicada desde el panel');
    // La Academia sigue completa.
    expect(second.currentContent().modules.length).toBe(BASELINE_CONTENT.modules.length);
  });

  it('un paquete alterado se rechaza y no queda nada pendiente', async () => {
    const { pair, publicBase64 } = await newKeyPair();
    vi.stubEnv('VITE_CONTENT_PUBLIC_KEYS', publicBase64);
    vi.stubGlobal('fetch', fakeServer(await publishedRelease(pair, true)));

    const first = await boot();
    expect(await first.checkForContentUpdate()).toBe('rejected');
    const second = await boot();
    await second.startContent();
    expect(second.currentContent().version).toBe(BASELINE_CONTENT.version);
  });

  it('firmado con otra llave: se rechaza', async () => {
    const signer = await newKeyPair();
    const trusted = await newKeyPair();
    vi.stubEnv('VITE_CONTENT_PUBLIC_KEYS', trusted.publicBase64);
    vi.stubGlobal('fetch', fakeServer(await publishedRelease(signer.pair)));

    const app = await boot();
    expect(await app.checkForContentUpdate()).toBe('rejected');
  });

  it('sin llaves en el build no pregunta nada al servidor', async () => {
    vi.stubEnv('VITE_CONTENT_PUBLIC_KEYS', '');
    const fetcher = vi.fn();
    vi.stubGlobal('fetch', fetcher);
    const app = await boot();
    expect(await app.checkForContentUpdate()).toBe('disabled');
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('sin servidor (404 o sin red), la app sigue con lo que tiene', async () => {
    const { publicBase64 } = await newKeyPair();
    vi.stubEnv('VITE_CONTENT_PUBLIC_KEYS', publicBase64);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    const app = await boot();
    expect(await app.checkForContentUpdate()).toBe('unavailable');
    expect(app.currentContent().version).toBe(BASELINE_CONTENT.version);
  });
});
