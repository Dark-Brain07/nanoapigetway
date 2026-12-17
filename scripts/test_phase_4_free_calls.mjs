import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import ts from 'typescript';
import { privateKeyToAccount } from 'viem/accounts';

const require = createRequire(import.meta.url);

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
      return require(id);
    },
    mod,
    fullPath,
    path.dirname(fullPath)
  );
  return mod.exports;
}

const pgMod = loadTsModule('lib/postgres.ts');
const freeCfg = loadTsModule('lib/freeCallsConfig.ts');
const freeMod = loadTsModule('lib/freeCalls.ts');
const pool = pgMod.getPgPool();
assert.ok(pool, 'Postgres pool required');

async function getRowCounts() {
  const counts = {};
  for (const t of ['wallet_free_nonces', 'wallet_free_credits', 'free_call_daily_usage', 'calls']) {
    const r = await pool.query(`select count(*)::int as c from public.${t}`);
    counts[t] = r.rows[0].c;
  }
  return counts;
}

const beforeCounts = await getRowCounts();
console.log('BEFORE_COUNTS:', JSON.stringify(beforeCounts));

// Ephemeral test wallets generated strictly in memory (never real wallets)
const accountA = privateKeyToAccount(('0x' + crypto.randomBytes(32).toString('hex')));
const accountB = privateKeyToAccount(('0x' + crypto.randomBytes(32).toString('hex')));
const walletA = accountA.address.toLowerCase();

async function makeSignedHeaders(account, nonce, overrideWallet) {
  const msg = freeMod.buildFreeCallMessage(overrideWallet || account.address, nonce);
  const sig = await account.signMessage({ message: msg });
  return new Headers({
    'x-free-call-wallet': overrideWallet || account.address,
    'x-free-call-nonce': nonce,
    'x-free-call-signature': sig,
  });
}

try {
  // 1. Flag OFF regression: free headers must be ignored
  delete process.env.FREE_CALLS_ENABLED;
  assert.equal(freeCfg.isFreeCallsEnabled(), false, 'Default FREE_CALLS_ENABLED must be false');
  const offIssued = await freeMod.issueFreeCallNonce(walletA);
  const offHeaders = await makeSignedHeaders(accountA, offIssued.nonce);
  const offRes = await freeMod.verifyFreeCallHeaders(offHeaders, '/api/weather');
  assert.equal(offRes.eligible, false);
  assert.equal(offRes.reason, 'FREE_CALLS_DISABLED');
  console.log('PASS [1/7]: Flag OFF ignores free headers (normal 402 flow preserved)');

  // Enable flag in test process only
  process.env.FREE_CALLS_ENABLED = 'true';
  process.env.FREE_CALLS_PER_WALLET = '2';
  process.env.FREE_CALLS_GLOBAL_DAILY_CAP = '300';

  // 2. Non-allowlisted endpoint (LLM / Helius / marketplace) rejected -> 402
  const n1 = await freeMod.issueFreeCallNonce(walletA);
  const h1 = await makeSignedHeaders(accountA, n1.nonce);
  const nonAllow = await freeMod.verifyFreeCallHeaders(h1, '/api/research-summary');
  assert.equal(nonAllow.eligible, false);
  assert.equal(nonAllow.reason, 'ENDPOINT_NOT_FREE_ELIGIBLE');
  console.log('PASS [2/7]: Non-allowlisted LLM/Helius endpoint rejected (falls back to 402)');

  // 3. Wrong signer rejected -> 402
  const wrongSigHeaders = await makeSignedHeaders(accountB, n1.nonce, accountA.address);
  const wrongSigRes = await freeMod.verifyFreeCallHeaders(wrongSigHeaders, '/api/weather');
  assert.equal(wrongSigRes.eligible, false);
  assert.equal(wrongSigRes.reason, 'INVALID_SIGNATURE');
  console.log('PASS [3/7]: Wrong signer rejected');

  // 4. Valid signature succeeds & decrements ONLY on commitFreeCall (upstream success)
  const n2 = await freeMod.issueFreeCallNonce(walletA);
  const h2 = await makeSignedHeaders(accountA, n2.nonce);
  const ok1 = await freeMod.verifyFreeCallHeaders(h2, '/api/weather');
  assert.equal(ok1.eligible, true);
  await ok1.commitFreeCall(45);

  const credAfter1 = await pool.query(`select remaining_calls from public.wallet_free_credits where wallet_address = $1`, [walletA]);
  assert.equal(credAfter1.rows[0].remaining_calls, 1);

  // 5. Replayed nonce rejected -> 402
  const replay = await freeMod.verifyFreeCallHeaders(h2, '/api/weather');
  assert.equal(replay.eligible, false);
  assert.equal(replay.reason, 'NONCE_INVALID_OR_REPLAYED');
  console.log('PASS [4/7]: Valid signature decrements on success & replayed nonce rejected');

  // 6. Upstream failure does NOT decrement remaining_calls
  const n3 = await freeMod.issueFreeCallNonce(walletA);
  const h3 = await makeSignedHeaders(accountA, n3.nonce);
  const failUpstream = await freeMod.verifyFreeCallHeaders(h3, '/api/weather');
  assert.equal(failUpstream.eligible, true);
  // Simulate upstream 502 -> do NOT call failUpstream.commitFreeCall()
  const credAfterFail = await pool.query(`select remaining_calls from public.wallet_free_credits where wallet_address = $1`, [walletA]);
  assert.equal(credAfterFail.rows[0].remaining_calls, 1, 'Upstream failure must NOT decrement credits');
  console.log('PASS [5/7]: Upstream failure does not decrement credits');

  // 7. Exhausted wallet gets 402 & Global daily cap reached gets 402
  const n4 = await freeMod.issueFreeCallNonce(walletA);
  const h4 = await makeSignedHeaders(accountA, n4.nonce);
  const ok2 = await freeMod.verifyFreeCallHeaders(h4, '/api/weather');
  assert.equal(ok2.eligible, true);
  await ok2.commitFreeCall(30); // remaining_calls -> 0

  const n5 = await freeMod.issueFreeCallNonce(walletA);
  const h5 = await makeSignedHeaders(accountA, n5.nonce);
  const exhausted = await freeMod.verifyFreeCallHeaders(h5, '/api/weather');
  assert.equal(exhausted.eligible, false);
  assert.equal(exhausted.reason, 'WALLET_FREE_CREDITS_EXHAUSTED');
  console.log('PASS [6/7]: Exhausted wallet falls back to 402');

  // Global cap reached
  process.env.FREE_CALLS_GLOBAL_DAILY_CAP = '2'; // used_calls is already 2
  const n6 = await freeMod.issueFreeCallNonce(accountB.address.toLowerCase());
  const h6 = await makeSignedHeaders(accountB, n6.nonce);
  const capped = await freeMod.verifyFreeCallHeaders(h6, '/api/weather');
  assert.equal(capped.eligible, false);
  assert.equal(capped.reason, 'GLOBAL_DAILY_FREE_CAP_REACHED');
  console.log('PASS [7/7]: Global daily cap enforced (falls back to 402)');
} finally {
  // Clean up all test rows
  const today = new Date().toISOString().slice(0, 10);
  await pool.query(`delete from public.calls where payment_id like $1`, [`free:${walletA}:%`]);
  await pool.query(`delete from public.wallet_free_nonces where wallet_address in ($1, $2)`, [walletA, accountB.address.toLowerCase()]);
  await pool.query(`delete from public.wallet_free_credits where wallet_address in ($1, $2)`, [walletA, accountB.address.toLowerCase()]);
  await pool.query(`delete from public.free_call_daily_usage where usage_date = $1::date`, [today]);
  await pool.query(`delete from public.rate_limits where rate_key like 'free_wallet:%'`);
}

const afterCounts = await getRowCounts();
console.log('AFTER_COUNTS:', JSON.stringify(afterCounts));
assert.deepEqual(afterCounts, beforeCounts, 'All test rows cleaned up');
await pool.end();
console.log('ALL PHASE 4 FREE CALLS TESTS PASSED (7/7)');
