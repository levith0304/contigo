/**
 * API pública de `core/crypto`. La interfaz consume `core/lock`; de aquí solo necesita
 * validar lo que se escribe y sondear el navegador.
 */
export { probeCryptoSupport, type CryptoCapability, type CryptoSupport } from './probe';
export {
  isPinFormat,
  normalizePassphrase,
  PASSPHRASE_MAX_CHARS,
  PASSPHRASE_MIN_CHARS,
  validateNewPassphrase,
  validateNewPin,
  type SecretInput,
  type SecretMode,
  type SecretRejection,
} from './secret';
export {
  createCredential,
  type ActiveDek,
  type CreateCredentialDeps,
  type CreateCredentialResult,
  type CredentialFailure,
} from './credential';
export { PBKDF2_MAX_ITERATIONS, PBKDF2_MIN_ITERATIONS } from './kdf';
