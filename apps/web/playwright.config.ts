/**
 * Pruebas en navegador real: auditoría de accesibilidad (AC-1.12) y flujos e2e de la Fase 2.
 *
 * Corre axe-core sobre el BUILD real servido por `vite preview` (mismas cabeceras y CSP que
 * Cloudflare), en emulación móvil, con tema claro y oscuro. Usa el Microsoft Edge instalado
 * en el sistema (`channel: 'msedge'`): no descarga navegadores. En otro sistema sin Edge,
 * cambiar `channel` por `chrome` o instalar Chromium con `playwright install chromium`.
 *
 * El contraste solo se puede medir con la página renderizada: por eso no se usa jsdom.
 */
import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;
const API_PORT = 8788;

const mobile = {
  ...devices['Pixel 7'],
  channel: 'msedge',
  // El SW cachearía el build entre corridas; la auditoría siempre mira el build recién hecho.
  serviceWorkers: 'block' as const,
  locale: 'es-MX',
};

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
  projects: [
    { name: 'movil-claro', use: { ...mobile, colorScheme: 'light' } },
    { name: 'movil-oscuro', use: { ...mobile, colorScheme: 'dark' } },
  ],
});
