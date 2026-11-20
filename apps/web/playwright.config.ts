/**
 * Pruebas en navegador real: auditoría de accesibilidad (AC-1.12) y flujos e2e de la Fase 2.
 *
 * Corre axe-core sobre el BUILD real servido por `vite preview` (mismas cabeceras y CSP que
 * Cloudflare), en emulación móvil, con tema claro y oscuro.
 *
 * Navegadores: por defecto solo Microsoft Edge (`msedge`), como hasta ahora. Para correr la matriz
 * completa se elige con la variable `PW_BROWSERS` (lista separada por comas):
 *   msedge  → Microsoft Edge instalado (sin descargar nada)
 *   chrome  → Google Chrome instalado (sin descargar nada)
 *   firefox → Firefox de Playwright (`npx playwright install firefox`)
 *   webkit  → motor de Safari de Playwright (`npx playwright install webkit`); es la prueba
 *             representativa de iPhone, la que más importa para RF-15 y el modo sin conexión
 * Ejemplo: PW_BROWSERS=msedge,chrome,firefox,webkit
 *
 * El contraste solo se puede medir con la página renderizada: por eso no se usa jsdom.
 */
import { defineConfig, devices, type PlaywrightTestConfig } from '@playwright/test';

type UseOptions = NonNullable<PlaywrightTestConfig['use']>;
// El paquete web no trae tipos de Node; Playwright sí expone `process` al cargar esta configuración.
declare const process: { env: Record<string, string | undefined> };

const PORT = 4173;
const API_PORT = 8788;

type Engine = 'msedge' | 'chrome' | 'firefox' | 'webkit';
const KNOWN: readonly Engine[] = ['msedge', 'chrome', 'firefox', 'webkit'];
const engines = (process.env.PW_BROWSERS ?? 'msedge')
  .split(',')
  .map((name) => name.trim())
  .filter((name): name is Engine => KNOWN.includes(name as Engine));

/** Opciones comunes: el SW cachearía el build entre corridas; la auditoría mira siempre el build recién hecho. */
const common = { serviceWorkers: 'block' as const, locale: 'es-MX' };

function useFor(engine: Engine, colorScheme: 'light' | 'dark'): UseOptions {
  switch (engine) {
    case 'msedge':
      return { ...devices['Pixel 7'], ...common, channel: 'msedge', colorScheme };
    case 'chrome':
      return { ...devices['Pixel 7'], ...common, channel: 'chrome', colorScheme };
    case 'firefox':
      // Firefox no emula `isMobile` ni el agente de Android: solo tamaño y densidad de un teléfono.
      return {
        ...common,
        defaultBrowserType: 'firefox',
        viewport: { width: 412, height: 915 },
        deviceScaleFactor: 2.625,
        colorScheme,
      };
    case 'webkit':
      return { ...devices['iPhone 14'], ...common, colorScheme };
  }
}

const projects = engines.flatMap((engine: Engine) => {
  // Mismos nombres que antes para Edge, así los informes y notas de fases anteriores siguen valiendo.
  const prefix = engine === 'msedge' ? '' : `${engine}-`;
  return [
    { name: `${prefix}movil-claro`, use: useFor(engine, 'light') },
    { name: `${prefix}movil-oscuro`, use: useFor(engine, 'dark') },
  ];
});

export default defineConfig({
  testDir: './e2e',
  // `*.a11y.ts`: axe-core (AC-1.12, RNF-9). `*.e2e.ts`: flujos funcionales (Fase 2).
  testMatch: /.*\.(a11y|e2e)\.ts$/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  reporter: [['list'], ['json', { outputFile: 'test-results/a11y-report.json' }]],
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: [
    {
      // Fase 4, paso 3: la API real con el SIMULADOR de Google (nunca llama a Google), sin base de
      // datos y en un puerto propio, para no chocar con una API de desarrollo en el 8787.
      command: 'node src/server.ts --simulator',
      cwd: '../api',
      url: `http://127.0.0.1:${API_PORT}/health`,
      env: { HOST: '127.0.0.1', PORT: String(API_PORT), TRUST_PROXY: 'loopback', DATABASE_URL: '', SAFE_BROWSING_API_KEY: '' },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      // `vite preview` reenvía `/v1/links/check` a esa API (vite.config.ts).
      command: `vite preview --strictPort --port ${PORT}`,
      url: `http://localhost:${PORT}/`,
      env: { CONTIGO_API_TARGET: `http://127.0.0.1:${API_PORT}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
  projects,
});
