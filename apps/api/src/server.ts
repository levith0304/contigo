/**
 * Arranque del servidor (D-17: local, `127.0.0.1:8787` por defecto).
 *   node src/server.ts               → usa Google con `SAFE_BROWSING_API_KEY`
 *   node src/server.ts --simulator   → simulador local, sin Google (desarrollo)
 * Sin llave y sin simulador, arranca igual: el verificador responde 503 (RNF-7).
 */
import { buildApp } from './app.ts';
import { readConfig } from './config.ts';
import { parseAdminKey } from './admin/keys.ts';
import { parseSigningKey } from './admin/signing.ts';
import { parseAuthKey } from './auth/tokens.ts';
import { createPool, ping } from './db/pool.ts';
import { createSafeBrowsingV4, createSimulatedProvider } from './links/provider.ts';
import { notifyAll } from './push/sender.ts';
import { createVapid } from './push/vapid.ts';

const config = readConfig(process.env, process.argv.slice(2));
const provider = config.simulator
  ? createSimulatedProvider()
  : createSafeBrowsingV4({
      apiKey: config.safeBrowsingApiKey,
      endpoint: config.safeBrowsingEndpoint,
      clientId: config.safeBrowsingClientId,
      clientVersion: config.version,
      timeoutMs: config.safeBrowsingTimeoutMs,
    });

const pool = config.databaseUrl === null ? null : createPool(config.databaseUrl);
const authKey = parseAuthKey(config.authTokenKey ?? undefined);
const adminKeys = parseAdminKey(config.adminKey ?? undefined);
const signingKey = parseSigningKey(config.contentSigningKey ?? undefined);
const vapid =
  config.pushVapidPrivateKey !== null && config.pushVapidSubject !== null
    ? createVapid(config.pushVapidPrivateKey, config.pushVapidSubject)
    : null;
const push = pool !== null && vapid !== null ? { pool, vapid } : null;
// Contenido nuevo publicado → aviso neutro a todos (RF-17, D-08). En segundo plano: el panel no espera.
const onPublished = push === null
  ? {}
  : {
      onPublished: () => {
        notifyAll(push.pool, push.vapid)
          .then((report) => app.log.info(report, 'Avisos push enviados'))
          .catch(() => app.log.warn('No se pudieron enviar los avisos push'));
      },
    };
const app = buildApp({
  config,
  provider,
  database: pool === null ? null : { ping: () => ping(pool) },
  auth: pool !== null && authKey !== null ? { pool, key: authKey } : null,
  admin:
    pool !== null && adminKeys !== null
      ? { pool, keys: adminKeys, signingKey, origins: config.adminOrigins, totpRequired: config.adminTotpRequired, ...onPublished }
      : null,
  contentPool: pool,
  push,
});
if (pool !== null) app.addHook('onClose', async () => pool.end());

if (config.simulator) app.log.warn('MODO SIMULADOR: los enlaces NO se consultan en Google.');
else if (config.safeBrowsingApiKey === null) app.log.warn('Sin SAFE_BROWSING_API_KEY: el verificador responderá 503.');
if (pool === null) app.log.warn('Sin DATABASE_URL: la API funciona sin base de datos.');
else if (!(await ping(pool))) app.log.warn('La base de datos no responde: /health dará 503 hasta que vuelva.');
if (pool === null || authKey === null) app.log.warn('Cuentas desactivadas: falta DATABASE_URL o AUTH_TOKEN_KEY.');
if (pool === null || adminKeys === null) app.log.warn('Panel desactivado: falta DATABASE_URL o ADMIN_KEY.');
else if (signingKey === null) app.log.warn('Sin CONTENT_SIGNING_KEY: el panel funciona pero no puede publicar.');
if (push === null) app.log.warn('Avisos push desactivados: falta DATABASE_URL, PUSH_VAPID_PRIVATE_KEY o PUSH_VAPID_SUBJECT.');
if (adminKeys !== null && !config.adminTotpRequired) app.log.warn('Panel SIN TOTP (ADMIN_TOTP_REQUIRED=false): solo contraseña.');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}

await app.listen({ host: config.host, port: config.port });
