/**
 * Alta de una persona administradora (D-15), fuera de banda.
 *   corepack pnpm run admin:create -- correo@ejemplo.org publisher
 * Roles: editor, publisher, owner. Necesita DATABASE_URL y ADMIN_KEY.
 * Muestra UNA SOLA VEZ la contraseña y el secreto TOTP: entrégalos por un canal seguro.
 */
import { createPool } from '../db/pool.ts';
import { createAdmin } from './admins.ts';
import { parseAdminKey } from './keys.ts';
import type { AdminRole } from './session.ts';

const [email, role = 'editor'] = process.argv.slice(2).filter((arg) => arg !== '--');
const roles: AdminRole[] = ['editor', 'publisher', 'owner'];
if (email === undefined || !roles.includes(role as AdminRole)) {
  console.error('Uso: admin:create -- <correo> <editor|publisher|owner>');
  process.exit(1);
}
const url = process.env.DATABASE_URL;
const keys = parseAdminKey(process.env.ADMIN_KEY);
if (url === undefined || url === '' || keys === null) {
  console.error('Faltan DATABASE_URL o ADMIN_KEY.');
  process.exit(1);
}

const pool = createPool(url);
try {
  const admin = await createAdmin(pool, keys, email, role as AdminRole);
  console.log(`Alta lista: ${admin.email} (${admin.role}).`);
  console.log('Entrega esto por un canal seguro. No se vuelve a mostrar:');
  console.log(`  Contraseña: ${admin.password}`);
  console.log(`  Secreto TOTP (Base32): ${admin.totpBase32}`);
  console.log(`  URI para la app autenticadora: ${admin.otpauth}`);
} catch (error) {
  console.error((error as { code?: string }).code === '23505' ? 'Ese correo ya es administrador.' : 'No se pudo crear.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
