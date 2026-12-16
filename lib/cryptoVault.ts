// Unified onto lib/secretCrypto.ts (SECRET_ENCRYPTION_KEY).
// Kept as a thin re-export for backwards compatibility with any older imports.
export {
  encryptSecretString as encryptSecret,
  decryptSecretString as decryptSecret,
  maskSecretLast4,
  redactSecretsFromString,
} from './secretCrypto';
