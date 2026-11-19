import { defineConfig } from 'vitest/config';

// Las pruebas de `core` corren en Node con WebCrypto nativo y fake-indexeddb.
// No sustituyen pruebas en navegadores reales (Safari iOS, Chrome Android).
export default defineConfig({
  test: { environment: 'node', include: ['src/**/*.test.ts', 'src/**/*.test.tsx'], testTimeout: 180000 },
});
