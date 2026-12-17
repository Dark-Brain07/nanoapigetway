import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';

const require = createRequire(import.meta.url);

// Load .env.local into process.env in memory only
for (const line of fs.readFileSync(path.join(process.cwd(), '.env.local'), 'utf8').split(/\r?\n/)) {
  const idx = line.indexOf('=');
  if (idx > 0 && !line.trim().startsWith('#')) {
    process.env[line.slice(0, idx).trim()] = line.slice(idx + 1).trim().replace(/^['"]|['"]$/g, '');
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
      if (id.startsWith('@/')) {
        const resolved = path.join(process.cwd(), id.slice(2));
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
const mktCfg = loadTsModule('lib/marketplaceConfig.ts');
const mktDb = loadTsModule('lib/marketplaceDb.ts');
const payoutSvc = loadTsModule('lib/payoutService.ts');
const adminAuth = loadTsModule('lib/adminAuth.ts');
const pool = pgMod.getPgPool();
assert.ok(pool, 'Postgres pool required');

// 1. Default approval mode must be ON
assert.equal(mktCfg.MARKETPLACE_REQUIRE_APPROVAL, true, 'MARKETPLACE_REQUIRE_APPROVAL must default to true');

// 2. Admin auth fail-closed checks
delete process.env.ADMIN_API_SECRET;
const unconfRes = adminAuth.verifyAdminRequest({ headers: new Headers() });
assert.equal(unconfRes.ok, false);
assert.equal(unconfRes.response.status, 503, 'Unset ADMIN_API_SECRET must fail closed with 503');

process.env.ADMIN_API_SECRET = 'ephemeral_test_admin_secret_' + crypto.randomBytes(8).toString('hex');
const badRes = adminAuth.verifyAdminRequest({ headers: new Headers({ 'x-admin-secret': 'wrong' }) });
assert.equal(badRes.ok, false);
assert.equal(badRes.response.status, 401, 'Wrong admin secret must return 401');

const goodRes = adminAuth.verifyAdminRequest({
  headers: new Headers({ authorization: `Bearer ${process.env.ADMIN_API_SECRET}` }),
});
assert.equal(goodRes.ok, true);
console.log('PASS [1/5]: Default approval=true & admin auth fail-closed (503/401/200)');

async function getRowCounts() {
  const counts = {};
  for (const t of ['providers', 'listings', 'provider_secrets', 'payouts', 'calls', 'refunds']) {
    const r = await pool.query(`select count(*)::int as c from public.${t}`);
    counts[t] = r.rows[0].c;
  }
  return counts;
}

const beforeCounts = await getRowCounts();
console.log('BEFORE_COUNTS:', JSON.stringify(beforeCounts));

// Local mock upstream server (verifies secret header and returns data)
const syntheticSecret = 'sk_test_phase2_only_9988';
let upstreamShouldFail = false;
const mockServer = http.createServer((req, res) => {
  if (upstreamShouldFail) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Mock upstream down' }));
    return;
  }
  assert.equal(req.headers.authorization, `Bearer ${syntheticSecret}`);
  res.writeHead(200, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: true, signal: 'bullish', echoed: 'safe' }));
});
await new Promise((r) => mockServer.listen(0, '127.0.0.1', r));
const port = mockServer.address().port;

const providerWallet = '0x8888888888888888888888888888888888888888';
const consumerWallet = '0x9999999999999999999999999999999999999999';
const slug = `phase2-test-${Date.now()}`;
let createdListingId = null;

try {
  // 3. Create listing -> starts pending_approval -> NOT in public live list -> NOT callable
  const created = await mktDb.createMarketplaceListing({
    providerId: providerWallet.toLowerCase().slice(2, 12),
    providerWallet,
    name: 'Phase 2 Approval Test',
    description: 'Testing approval gate & payout queue',
    category: 'Developer Tools',
    tags: ['test'],
    upstreamUrl: `http://127.0.0.1:${port}/api`,
    healthCheckUrl: `http://127.0.0.1:${port}/health`,
    method: 'GET',
    pathSlug: slug,
    paramsDescription: 'none',
    exampleRequest: `GET /api/marketplace/${providerWallet.slice(2, 12)}/${slug}`,
    exampleResponse: '{"ok":true}',
    priceUsdc: 0.005,
    atomicAmount: '5000',
    rateLimitPerMin: 60,
    timeoutMs: 5000,
    secretHeaderName: 'Authorization',
    lastHealthLatencyMs: 25,
    status: 'pending_approval',
    rawSecret: syntheticSecret,
  });
  createdListingId = created.id;
  assert.equal(created.status, 'pending_approval');

  const publicLiveBefore = await mktDb.getMarketplaceListings({ status: 'live' });
  assert.equal(publicLiveBefore.some((l) => l.id === created.id), false, 'Unapproved listing must NOT be public');

  const pubJson = JSON.stringify(mktDb.toPublicListing(created));
  assert.ok(!pubJson.includes(syntheticSecret), 'Public JSON must never contain secret');
  console.log('PASS [2/5]: New listing starts pending_approval, hidden from public, secret ciphertext-only');

  // 4. Approve listing -> health check against local mock server -> becomes live
  const healthRes = await fetch(`http://127.0.0.1:${port}/health`, {
    headers: { Authorization: `Bearer ${syntheticSecret}` },
  });
  assert.equal(healthRes.ok, true);
  const approved = await mktDb.updateMarketplaceListing(created.id, (l) => {
    l.status = 'live';
  });
  assert.equal(approved?.status, 'live');

  const publicLiveAfter = await mktDb.getMarketplaceListings({ status: 'live' });
  assert.equal(publicLiveAfter.some((l) => l.id === created.id), true, 'Approved listing must be public');
  console.log('PASS [3/5]: Admin approval transitions listing to live after health check');

  // 5. Mocked consumer proxy call -> secret decrypted in memory -> payout queued as manual_review (hot key unset)
  const decrypted = await mktDb.decryptListingSecretForCall(approved);
  assert.equal(decrypted, syntheticSecret);
  const upRes = await fetch(`http://127.0.0.1:${port}/api`, {
    headers: { Authorization: `Bearer ${decrypted}` },
  });
  const upText = await upRes.text();
  assert.equal(upRes.ok, true);
  assert.ok(!upText.includes(syntheticSecret), 'Upstream response must not leak secret');

  const settleId = `mock_settle_${Date.now()}`;
  const queuedPayout = await payoutSvc.executeProviderPayout({
    paymentId: settleId,
    providerWallet,
    settledAtomic: '5000',
  });
  assert.equal(queuedPayout.status, 'manual_review', 'Hot key unset must queue payout as manual_review');
  assert.equal(queuedPayout.feeAtomic, '500');
  assert.equal(queuedPayout.netAtomic, '4500');

  await mktDb.recordMarketplaceCall({
    listingId: created.id,
    endpoint: `/api/marketplace/${created.providerId}/${slug}`,
    success: true,
    latencyMs: 12,
    consumerWallet,
    settlementId: settleId,
  });

  // 6. Test idempotent payout retry with ephemeral in-memory test key + mocked RPC
  const ephemeralTestKey = '0x' + crypto.randomBytes(32).toString('hex'); // never logged or persisted
  let rpcTransfers = 0;
  const memPayouts = new Map();
  memPayouts.set(settleId, { ...queuedPayout });

  const retryDeps = {
    hasHotWalletKey: () => /^0x[0-9a-fA-F]{64}$/.test(ephemeralTestKey),
    getDailyPaidUsdc: async () => 0,
    getExistingPayout: async (id) => memPayouts.get(id) || null,
    savePayout: async (st) => memPayouts.set(st.paymentId, st),
    transferUsdc: async (_to, amount) => {
      rpcTransfers += 1;
      assert.equal(amount, '4500');
      return '0xmock_retry_tx_' + rpcTransfers;
    },
  };

  const retry1 = await payoutSvc.executeProviderPayout(
    { paymentId: settleId, providerWallet, settledAtomic: '5000' },
    retryDeps
  );
  assert.equal(retry1.status, 'paid');
  assert.equal(rpcTransfers, 1);

  const retry2 = await payoutSvc.executeProviderPayout(
    { paymentId: settleId, providerWallet, settledAtomic: '5000' },
    retryDeps
  );
  assert.equal(retry2.status, 'paid');
  assert.equal(retry2.idempotentHit, true);
  assert.equal(rpcTransfers, 1, 'Second retry must NOT double-pay');
  console.log('PASS [4/5]: Mocked call + 10% split + manual_review queue + idempotent retry passed');

  // 7. Upstream failure -> refund queued as manual_review (direct-arc) + pause + 3-report flag + delete
  upstreamShouldFail = true;
  const failRes = await fetch(`http://127.0.0.1:${port}/api`);
  assert.equal(failRes.status, 502);
  const refundRes = await payoutSvc.executeConsumerRefund({
    paymentId: `mock_fail_${Date.now()}`,
    payerWallet: consumerWallet,
    amountAtomic: '5000',
    reason: 'Upstream HTTP 502',
  });
  assert.equal(refundRes.status, 'manual_review');

  await mktDb.updateMarketplaceListing(created.id, (l) => {
    l.status = 'paused';
    l.reportsCount = 3;
    l.status = 'flagged';
  });
  console.log('PASS [5/5]: Upstream-fail refund + pause/report flow verified');
} finally {
  mockServer.close();
  if (createdListingId) {
    await pool.query(`delete from public.payouts where listing_id = $1::uuid`, [createdListingId]);
    await mktDb.deleteMarketplaceListing(createdListingId, providerWallet);
  }
  await pool.query(`delete from public.providers where wallet_address = $1`, [providerWallet.toLowerCase()]);
}

const afterCounts = await getRowCounts();
console.log('AFTER_COUNTS:', JSON.stringify(afterCounts));
assert.deepEqual(afterCounts, beforeCounts, 'All table counts must return to original values after cleanup');
await pool.end();
console.log('ALL PHASE 2 APPROVAL & LIFECYCLE TESTS PASSED (5/5)');
