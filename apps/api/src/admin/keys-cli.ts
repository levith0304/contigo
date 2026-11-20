/**
 * Genera las llaves del panel y de firma del contenido (Fase 7). No escribe nada: las muestra para
 * que la persona responsable las guarde donde corresponde.
 *   corepack pnpm run content:keys
 * - ADMIN_KEY y CONTENT_SIGNING_KEY van en apps/api/.env (o en los secretos del hospedaje).
 * - VITE_CONTENT_PUBLIC_KEYS va en el entorno del build de la app (es pública).
 */
import { randomBytes } from 'node:crypto';
import { newSigningKeyPair } from './signing.ts';

const pair = newSigningKeyPair();
console.log('Guarda estos valores. Las dos primeras líneas son SECRETAS:');
console.log(`ADMIN_KEY=${randomBytes(32).toString('base64url')}`);
console.log(`CONTENT_SIGNING_KEY=${pair.privateKeyBase64}`);
console.log('Pública (para el build de la app):');
console.log(`VITE_CONTENT_PUBLIC_KEYS=${pair.publicKeyBase64}`);
