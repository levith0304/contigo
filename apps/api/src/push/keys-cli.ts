/**
 * Genera el par VAPID de los avisos push (RF-17). No escribe nada: lo muestra para guardarlo.
 *   corepack pnpm run push:keys
 * - PUSH_VAPID_PRIVATE_KEY es SECRETA: va en apps/api/.env o en los secretos del hospedaje.
 * - La pública no hay que copiarla a ningún lado: la app la pide a `GET /v1/push/key`.
 */
import { newVapidKeys } from './vapid.ts';

const pair = newVapidKeys();
console.log('Guarda este valor. Es SECRETO:');
console.log(`PUSH_VAPID_PRIVATE_KEY=${pair.privateKey}`);
console.log('Pública (solo para comprobar; la API la sirve sola):');
console.log(pair.publicKey);
