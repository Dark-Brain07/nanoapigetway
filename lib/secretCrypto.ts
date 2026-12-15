import crypto from 'crypto';

export interface EncryptedSecretPayload {
  encryptedKey: string;
  keyHint: string;
  iv: string;
  authTag: string;
}

function getEncryptionKeyBuffer(): Buffer {
  const raw = (process.env.SECRET_ENCRYPTION_KEY || process.env.MARKETPLACE_ENCRYPTION_KEY || '').trim();
  if (!raw || raw === 'your-32-byte-key-here') {
    throw new Error('SECRET_ENCRYPTION_KEY is not configured.');
  }

  // Accept 64-char hex, base64-encoded 32 bytes, or derive deterministic 32-byte key via SHA-256
  if (/^[a-fA-F0-9]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  try {
    const b64 = Buffer.from(raw, 'base64');
    if (b64.length === 32) {
      return b64;
    }
  } catch {
    // Fall back to SHA-256 derivation
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function isSecretEncryptionConfigured(): boolean {
  const raw = (process.env.SECRET_ENCRYPTION_KEY || process.env.MARKETPLACE_ENCRYPTION_KEY || '').trim();
  return Boolean(raw) && raw !== 'your-32-byte-key-here' && raw.length >= 16;
}

/**
 * Encrypts a provider's upstream API secret using AES-256-GCM.
 * Returns ciphertext, iv, authTag, and a masked 4-char hint (e.g. "...ab12").
 */
export function encryptProviderSecret(plaintextKey: string): EncryptedSecretPayload {
  const clean = plaintextKey.trim();
  if (!clean) {
    throw new Error('Provider secret cannot be empty.');
  }

  const key = getEncryptionKeyBuffer();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const last4 = clean.length >= 4 ? clean.slice(-4) : clean;
  return {
    encryptedKey: encrypted.toString('base64'),
    keyHint: `...${last4}`,
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

/**
 * Decrypts a provider's upstream API secret strictly in memory for a single upstream request.
 * Never log or serialize the returned string.
 */
export function decryptProviderSecret(payload: {
  encryptedKey: string;
  iv: string;
  authTag: string;
}): string {
  const key = getEncryptionKeyBuffer();
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    key,
    Buffer.from(payload.iv, 'base64')
  );
  decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(payload.encryptedKey, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
