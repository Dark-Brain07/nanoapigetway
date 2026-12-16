import crypto from 'crypto';

export interface EncryptedSecretPayload {
  encryptedKey: string;
  keyHint: string;
  iv: string;
  authTag: string;
}

const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const KEY_BYTES = 32;

function getRawKeyString(overrideKey?: string): string {
  return (
    overrideKey ??
    process.env.SECRET_ENCRYPTION_KEY ??
    process.env.MARKETPLACE_ENCRYPTION_KEY ??
    ''
  ).trim();
}

/**
 * Validates and decodes a 32-byte encryption key (64-char hex or base64 decoding to 32 bytes).
 * Fails closed with an explicit error if missing, placeholder, or malformed.
 */
export function validateEncryptionKey(overrideKey?: string): Buffer {
  const raw = getRawKeyString(overrideKey);
  if (!raw || raw === 'your-32-byte-key-here') {
    throw new Error(
      'SECRET_ENCRYPTION_KEY is not configured. Expected a 32-byte key (64-char hex or base64).'
    );
  }

  if (/^[a-fA-F0-9]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }

  // Strictly validate base64 (only valid base64 chars and exact 32 decoded bytes)
  if (/^[A-Za-z0-9+/=]{43,44}$/.test(raw)) {
    const b64 = Buffer.from(raw, 'base64');
    if (b64.length === KEY_BYTES) {
      return b64;
    }
  }

  throw new Error(
    'SECRET_ENCRYPTION_KEY is malformed. Must be exactly 32 bytes encoded as 64 hex characters or 44-character base64.'
  );
}

export function isSecretEncryptionConfigured(): boolean {
  try {
    validateEncryptionKey();
    return true;
  } catch {
    return false;
  }
}

export function maskSecretLast4(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 4) return '...****';
  return `...${trimmed.slice(-4)}`;
}

/**
 * Encrypts a provider's upstream API secret using AES-256-GCM.
 * Generates a fresh random 12-byte IV per encryption and returns ciphertext, iv, 16-byte authTag, and masked last-4 hint.
 */
export function encryptProviderSecret(
  plaintextKey: string,
  overrideKey?: string
): EncryptedSecretPayload {
  const clean = plaintextKey.trim();
  if (!clean) {
    throw new Error('Provider secret cannot be empty.');
  }

  const key = validateEncryptionKey(overrideKey);
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    encryptedKey: encrypted.toString('base64'),
    keyHint: maskSecretLast4(clean),
    iv: iv.toString('base64'),
    authTag: authTag.toString('base64'),
  };
}

/**
 * Decrypts a provider's upstream API secret strictly in memory for a single upstream request.
 * Verifies the 16-byte GCM authentication tag; throws on wrong key or tampered ciphertext.
 */
export function decryptProviderSecret(
  payload: {
    encryptedKey: string;
    iv: string;
    authTag: string;
  },
  overrideKey?: string
): string {
  const key = validateEncryptionKey(overrideKey);
  const iv = Buffer.from(payload.iv, 'base64');
  const authTag = Buffer.from(payload.authTag, 'base64');
  const ciphertext = Buffer.from(payload.encryptedKey, 'base64');

  if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES || ciphertext.length === 0) {
    throw new Error('Malformed encrypted secret payload.');
  }

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv, {
    authTagLength: AUTH_TAG_BYTES,
  });
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Serialized string envelope helper (`v1:<iv_b64>:<tag_b64>:<cipher_b64>`) for single-column / legacy storage.
 */
export function encryptSecretString(plaintext: string, overrideKey?: string): string {
  const payload = encryptProviderSecret(plaintext, overrideKey);
  return `v1:${payload.iv}:${payload.authTag}:${payload.encryptedKey}`;
}

export function decryptSecretString(envelope: string, overrideKey?: string): string {
  const parts = envelope.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') {
    throw new Error('Malformed encrypted secret envelope.');
  }
  const [, iv, authTag, encryptedKey] = parts;
  return decryptProviderSecret({ iv, authTag, encryptedKey }, overrideKey);
}

/**
 * Strips decrypted secret values from any upstream response body, error message, or log string.
 */
export function redactSecretsFromString(input: string, secrets: string[]): string {
  let output = input;
  for (const s of secrets) {
    if (s && s.length >= 4) {
      output = output.split(s).join('[REDACTED]');
    }
  }
  return output;
}
