import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);

function loadTsModule(relPath) {
  const fullPath = path.join(process.cwd(), relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const transpiled = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;

  const mod = { exports: {} };
  const fn = new Function('exports', 'require', 'module', '__filename', '__dirname', transpiled);
  fn(
    mod.exports,
    (id) => {
      if (id.startsWith('./') || id.startsWith('../')) {
        const resolved = path.resolve(path.dirname(fullPath), id);
        if (fs.existsSync(`${resolved}.ts`)) {
          return loadTsModule(path.relative(process.cwd(), `${resolved}.ts`));
        }
      }
      return require(id);
    },
    mod,
    fullPath,
    path.dirname(fullPath)
  );
  return mod.exports;
}

const secretCrypto = loadTsModule('lib/secretCrypto.ts');
const marketplaceDb = loadTsModule('lib/marketplaceDb.ts');

const keyHexA = crypto.randomBytes(32).toString('hex');
const keyHexB = crypto.randomBytes(32).toString('hex');
const keyBase64 = crypto.randomBytes(32).toString('base64');
const sampleSecret = 'sk_live_provider_secret_9876zyxw';

// 1. Key validation (fail-closed)
assert.throws(() => secretCrypto.validateEncryptionKey(''), /not configured/i);
assert.throws(() => secretCrypto.validateEncryptionKey('your-32-byte-key-here'), /not configured/i);
assert.throws(() => secretCrypto.validateEncryptionKey('short-bad-key'), /malformed/i);
assert.equal(secretCrypto.validateEncryptionKey(keyHexA).length, 32);
assert.equal(secretCrypto.validateEncryptionKey(keyBase64).length, 32);

// 2. Encrypt -> decrypt roundtrip (structured payload + string envelope)
const payload = secretCrypto.encryptProviderSecret(sampleSecret, keyHexA);
assert.equal(Buffer.from(payload.iv, 'base64').length, 12, 'IV must be 12 bytes');
assert.equal(Buffer.from(payload.authTag, 'base64').length, 16, 'Auth tag must be 16 bytes');
assert.equal(payload.keyHint, '...zyxw', 'Hint must show last 4 chars only');
assert.ok(!payload.encryptedKey.includes(sampleSecret), 'Ciphertext must not contain plaintext');
assert.equal(secretCrypto.decryptProviderSecret(payload, keyHexA), sampleSecret);

const envelope = secretCrypto.encryptSecretString(sampleSecret, keyBase64);
assert.ok(envelope.startsWith('v1:'));
assert.equal(secretCrypto.decryptSecretString(envelope, keyBase64), sampleSecret);

// 3. Wrong key fails
assert.throws(() => secretCrypto.decryptProviderSecret(payload, keyHexB));
assert.throws(() => secretCrypto.decryptSecretString(envelope, keyHexA));

// 4. Tampered ciphertext or tampered auth tag fails
const tamperedCipher = Buffer.from(payload.encryptedKey, 'base64');
tamperedCipher[0] ^= 0xff;
assert.throws(() =>
  secretCrypto.decryptProviderSecret(
    { ...payload, encryptedKey: tamperedCipher.toString('base64') },
    keyHexA
  )
);

const tamperedTag = Buffer.from(payload.authTag, 'base64');
tamperedTag[0] ^= 0xff;
assert.throws(() =>
  secretCrypto.decryptProviderSecret(
    { ...payload, authTag: tamperedTag.toString('base64') },
    keyHexA
  )
);

// 5. Redaction strips secret from responses and errors
const leakedMsg = `Upstream rejected key ${sampleSecret} with 401`;
const redacted = secretCrypto.redactSecretsFromString(leakedMsg, [sampleSecret]);
assert.ok(!redacted.includes(sampleSecret));
assert.ok(redacted.includes('[REDACTED]'));

// 6. toPublicListing never leaks ciphertext, iv, authTag, or plaintext secret
const publicListing = marketplaceDb.toPublicListing({
  id: 'lst_1',
  providerId: 'prov_1',
  providerWallet: '0x1111111111111111111111111111111111111111',
  name: 'Test API',
  description: 'Test',
  category: 'Developer Tools',
  tags: ['test'],
  upstreamUrl: 'https://example.com/api',
  healthCheckUrl: 'https://example.com/health',
  method: 'GET',
  pathSlug: 'test-api',
  paramsDescription: '',
  exampleRequest: '',
  exampleResponse: '',
  priceUsdc: 0.001,
  atomicAmount: '1000',
  rateLimitPerMin: 60,
  timeoutMs: 8000,
  encryptedSecret: envelope,
  secretHeaderName: 'Authorization',
  secretLast4: payload.keyHint,
  status: 'live',
  reportsCount: 0,
  callsSold: 0,
  successCount: 0,
  failCount: 0,
  totalLatencyMs: 0,
  revenueGrossUsdc: 0,
  providerEarnedUsdc: 0,
  platformFeeUsdc: 0,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

const serialized = JSON.stringify(publicListing);
assert.ok(!serialized.includes(sampleSecret), 'Public listing must not contain plaintext secret');
assert.ok(!serialized.includes(envelope), 'Public listing must not contain encrypted envelope');
assert.ok(!serialized.includes(payload.encryptedKey), 'Public listing must not contain ciphertext');
assert.ok(!serialized.includes(payload.iv), 'Public listing must not contain iv');
assert.ok(!serialized.includes(payload.authTag), 'Public listing must not contain authTag');
assert.equal(publicListing.secretLast4, '...zyxw');
assert.equal(publicListing.hasSecret, true);

console.log('ALL SECRET CRYPTO TESTS PASSED (6/6 assertions groups)');
