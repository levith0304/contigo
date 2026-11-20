import { defineConfig } from 'vitest/config';

// Las pruebas contra PostgreSQL leen TEST_DATABASE_URL de apps/api/.env (si existe).
try {
  process.loadEnvFile('.env');
} catch {
  // Sin .env: las pruebas de base de datos se omiten y lo avisan.
}

export default defineConfig({
  // En serie: las pruebas de PostgreSQL recrean el esquema de la misma base de pruebas.
  test: { environment: 'node', include: ['src/**/*.test.ts'], testTimeout: 30_000, fileParallelism: false },
});
