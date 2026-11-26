import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { APP_CSP, cloudflareHeaders, cspHeader, cspMeta, EXIT_CSP, SECURITY_HEADERS } from './security-headers.ts';

/** Pantalla de salida (RF-04): documento propio en `/s/`. */
const isExit = (path: string): boolean => path === '/s' || path.startsWith('/s/');

/** Inyecta la CSP como <meta> en el build (no en desarrollo: ver security-headers.ts). */
function cspMetaPlugin(): Plugin {
  return {
    name: 'contigo-csp-meta',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const policy = isExit(ctx.path) ? EXIT_CSP : APP_CSP;
        const tag = `<meta http-equiv="Content-Security-Policy" content="${cspMeta(policy)}">`;
        return html.replace('<meta charset="utf-8">', `<meta charset="utf-8">\n    ${tag}`);
      },
    },
  };
}

/**
 * El HTML de salida es estático y debe ser neutro: la marca solo aparece si el modo guardado es
 * `transparent`, y la pone el script. Falla el build si el HTML enlaza un manifiesto o menciona
 * la marca o el tema.
 */
function neutralExitPlugin(): Plugin {
  return {
    name: 'contigo-neutral-exit',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const asset = bundle['s/index.html'];
      if (asset === undefined || asset.type !== 'asset') this.error('Falta la pantalla de salida');
      const html = String(asset.source);
      if (/rel="manifest"|contigo|acos|ayuda|expediente/i.test(html)) {
        this.error('La pantalla de salida no es neutra');
      }
    },
  };
}

/**
 * Emite `dist/_headers` para Cloudflare Pages desde `security-headers.ts`, para que el entorno
 * HTTPS sirva exactamente las mismas políticas que se probaron en local (AC-1.9).
 */
function cloudflareHeadersPlugin(): Plugin {
  return {
    name: 'contigo-cloudflare-headers',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: cloudflareHeaders() });
    },
  };
}

/** `vite preview` sirve con las cabeceras completas, para probar la CSP real en localhost. */
function previewHeadersPlugin(): Plugin {
  return {
    name: 'contigo-preview-headers',
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = new URL(req.url ?? '/', 'http://localhost').pathname;
        res.setHeader('Content-Security-Policy', cspHeader(isExit(path) ? EXIT_CSP : APP_CSP, false));
        for (const [name, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(name, value);
        // ADR-003: el SW, los HTML y los manifiestos no se quedan en caché del navegador.
        if (!path.startsWith('/assets/')) res.setHeader('Cache-Control', 'no-cache');
        next();
      });
    },
  };
}

/**
 * Verificador de enlaces (RF-24, Fase 4 paso 3): la app llama a `/v1/links/check` en SU MISMO
 * origen y `vite dev` / `vite preview` lo reenvían a la API local (D-17). Así:
 * - la CSP sigue en `connect-src 'self'` y el navegador no habla con ningún otro origen (AC-1.9);
 * - no hace falta CORS.
 * Solo se reenvía esa ruta exacta. `xfwd` agrega `X-Forwarded-For` para que el límite de tasa
 * cuente por persona: la API debe correr con `TRUST_PROXY=loopback`. Las cookies no se reenvían.
 * En el hospedaje (D-17), el mismo reenvío lo hará el proxy del hospedaje.
 */
const API_TARGET = process.env.CONTIGO_API_TARGET ?? 'http://127.0.0.1:8787';
const apiProxy = {
  // Avisos push (RF-17): públicos y sin cookies, como el verificador.
  '^/v1/push/': {
    target: API_TARGET,
    changeOrigin: false,
    xfwd: true,
    configure(proxy: { on(event: 'proxyReq', listener: (request: { removeHeader(name: string): void }) => void): void }) {
      proxy.on('proxyReq', (request) => request.removeHeader('cookie'));
    },
  },
  '^/v1/links/check$': {
    target: API_TARGET,
    changeOrigin: false,
    xfwd: true,
    configure(proxy: { on(event: 'proxyReq', listener: (request: { removeHeader(name: string): void }) => void): void }) {
      proxy.on('proxyReq', (request) => request.removeHeader('cookie'));
    },
  },
  // Cuentas (Fase 6): aquí SÍ viajan la cookie de sesión y las cabeceras `Origin` y `X-CSRF-Token`.
  // Mismo origen para la app (D2): la cookie `SameSite=Strict` sigue siendo de la app.
  '^/v1/(auth|me)(/|$)': {
    target: API_TARGET,
    changeOrigin: false,
    xfwd: true,
  },
  // Contenido publicado desde el panel (Fase 7, RF-37). Público y sin cookies.
  '^/v1/content/': {
    target: API_TARGET,
    changeOrigin: false,
    configure(proxy: { on(event: 'proxyReq', listener: (request: { removeHeader(name: string): void }) => void): void }) {
      proxy.on('proxyReq', (request) => request.removeHeader('cookie'));
    },
  },
};

export default defineConfig({
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
  build: {
    target: 'es2022',
    sourcemap: false,
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        exit: resolve(import.meta.dirname, 's/index.html'),
      },
    },
  },
  plugins: [
    react(),
    cspMetaPlugin(),
    cloudflareHeadersPlugin(),
    previewHeadersPlugin(),
    VitePWA({
      // Registro propio con Trusted Types (src/pwa/register-sw.ts).
      injectRegister: false,
      registerType: 'prompt',
      // Dos manifiestos estáticos en public/m/ (calculadora y Contigo); la app enlaza uno según
      // el modo de apariencia (src/appearance). El plugin no genera ni inyecta ninguno.
      manifest: false,
      includeManifestIcons: false,
      // SW propio (src/pwa/sw.ts) para recibir avisos push (RF-17). Precaché, respuesta sin red,
      // rutas excluidas (`/s/`, `/admin`, `/v1/`) y ciclo de actualización (ADR-003) viven allí.
      // Workbox se empaqueta dentro de sw.js (sin `importScripts`, que Trusted Types bloquea).
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.ts',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,png,svg,webmanifest,woff2}'],
        // Registro clásico (`register('/sw.js')`, sin `type: 'module'`).
        rollupFormat: 'iife',
      },
    }),
    neutralExitPlugin(),
  ],
});
