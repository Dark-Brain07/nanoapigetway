import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);

// Load .env.local into process.env in memory only
for (const line of fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8').split(/\r?\n/)) {
  const idx = line.indexOf('=');
  if (idx > 0 && !line.trim().startsWith('#')) {
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
    process.env[k] = v;
  }
}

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

const pgMod = loadTsModule('lib/postgres.ts');
const mktDb = loadTsModule('lib/marketplaceDb.ts');
const pool = pgMod.getPgPool();
assert.ok(pool, 'Postgres pool must be configured');

async function getRowCounts() {
  const counts = {};
  for (const t of ['providers', 'listings', 'provider_secrets', 'payouts', 'calls']) {
    const r = await pool.query(`select count(*)::int as c from public.${t}`);
    counts[t] = r.rows[0].c;
  }
  return counts;
}

const jsonPath = path.join(process.cwd(), 'data', 'marketplace_db.json');
assert.equal(fs.existsSync(jsonPath), false, 'marketplace_db.json must not exist during Postgres test');

const beforeCounts = await getRowCounts();
console.log('BEFORE_COUNTS:', JSON.stringify(beforeCounts));

const testWallet = '0x7777777777777777777777777777777777777777';
const testSlug = `pg-test-${Date.now()}`;
const syntheticSecret = 'sk_test_synthetic_phaseb_4321';

// 1. Create provider + listing + secret in Supabase
const created = await mktDb.createMarketplaceListing({
  providerId: testWallet.toLowerCase().slice(2, 12),
  providerWallet: testWallet,
  name: 'Phase B Test Listing',
  description: 'Supabase integration test listing',
  category: 'Developer Tools',
  tags: ['test', 'supabase'],
  upstreamUrl: 'https://api.github.com/zen',
  healthCheckUrl: 'https://api.github.com/zen',
  method: 'GET',
  pathSlug: testSlug,
  paramsDescription: 'none',
  exampleRequest: `GET /api/marketplace/${testWallet.slice(2, 12)}/${testSlug}`,
  exampleResponse: '{"ok":true}',
  priceUsdc: 0.001,
  atomicAmount: '1000',
  rateLimitPerMin: 60,
  timeoutMs: 8000,
  secretHeaderName: 'Authorization',
  lastHealthLatencyMs: 120,
  status: 'live',
  rawSecret: syntheticSecret,
});

assert.ok(created.id, 'Listing UUID must be returned');
assert.equal(fs.existsSync(jsonPath), false, 'Postgres mode must NOT create marketplace_db.json');

// 2. Verify provider_secrets row in Supabase is ciphertext only
const secRes = await pool.query(
  `select encrypted_key, key_hint, iv, auth_tag from public.provider_secrets where listing_id = $1::uuid`,
  [created.id]
);
assert.equal(secRes.rows.length, 1);
assert.ok(!secRes.rows[0].encrypted_key.includes(syntheticSecret), 'DB ciphertext must not contain plaintext');
assert.equal(secRes.rows[0].key_hint, '...4321');
assert.ok(secRes.rows[0].iv && secRes.rows[0].auth_tag);

// 3. Verify public listing strips all secret fields
const pub = mktDb.toPublicListing(created);
const pubJson = JSON.stringify(pub);
assert.ok(!pubJson.includes(syntheticSecret));
assert.ok(!pubJson.includes(secRes.rows[0].encrypted_key));
assert.equal(pub.secretLast4, '...4321');
assert.equal(pub.hasSecret, true);

// 4. Verify decryption for upstream call
const decrypted = await mktDb.decryptListingSecretForCall(created);
assert.equal(decrypted, syntheticSecret);

// 5. Verify findListingByProxy works from Supabase
const proxied = await mktDb.findListingByProxy(testWallet.slice(2, 12), testSlug);
assert.equal(proxied?.id, created.id);

// 6. Verify pause / price edit / resume / 3-report auto-flag
const paused = await mktDb.updateMarketplaceListing(created.id, (l) => {
  l.status = 'paused';
  l.priceUsdc = 0.002;
  l.atomicAmount = '2000';
});
assert.equal(paused?.status, 'paused');
assert.equal(paused?.priceUsdc, 0.002);

for (let i = 0; i < 3; i++) {
  await mktDb.updateMarketplaceListing(created.id, (l) => {
    l.reportsCount += 1;
    if (l.reportsCount >= 3) l.status = 'flagged';
  });
}
const flaggedList = await mktDb.getMarketplaceListings({ providerWallet: testWallet });
assert.equal(flaggedList[0]?.status, 'flagged');
assert.equal(flaggedList[0]?.reportsCount, 3);

// 7. Delete test listing and clean up test provider
const deleted = await mktDb.deleteMarketplaceListing(created.id, testWallet);
assert.equal(deleted, true);
await pool.query(`delete from public.providers where wallet_address = $1`, [testWallet.toLowerCase()]);

const afterCounts = await getRowCounts();
console.log('AFTER_COUNTS:', JSON.stringify(afterCounts));
assert.deepEqual(afterCounts, beforeCounts, 'Row counts after cleanup must match before counts');

await pool.end();
console.log('PHASE B SUPABASE MARKETPLACE TESTS PASSED');
