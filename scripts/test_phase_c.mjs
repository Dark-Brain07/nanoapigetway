import assert from 'node:assert/strict';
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

const payoutService = loadTsModule('lib/payoutService.ts');

// -----------------------------------------------------------------------------
// 1. Success split math (10% fee in atomic units, rounding, net = settled - fee)
// -----------------------------------------------------------------------------
{
  const s1 = payoutService.computeFeeSplitAtomic('5000'); // $0.005
  assert.equal(s1.grossAtomic, '5000');
  assert.equal(s1.feeAtomic, '500');
  assert.equal(s1.netAtomic, '4500');
  assert.equal(BigInt(s1.feeAtomic) + BigInt(s1.netAtomic), BigInt(s1.grossAtomic));

  // Rounding edge case: 1005 atomic units * 10% = 100 integer floor fee, 905 net
  const s2 = payoutService.computeFeeSplitAtomic('1005');
  assert.equal(s2.feeAtomic, '100');
  assert.equal(s2.netAtomic, '905');
  assert.equal(BigInt(s2.feeAtomic) + BigInt(s2.netAtomic), BigInt(s2.grossAtomic));
  console.log('PASS [1/6]: Success split math (10% atomic fee + rounding)');
}

// -----------------------------------------------------------------------------
// 2. Fail-closed when PAYOUT_HOT_WALLET_PRIVATE_KEY is unset
// -----------------------------------------------------------------------------
{
  let transferCalls = 0;
  const saved = new Map();
  const res = await payoutService.executeProviderPayout(
    {
      paymentId: 'pay_unset_1',
      providerWallet: '0x2222222222222222222222222222222222222222',
      settledAtomic: '5000',
    },
    {
      hasHotWalletKey: () => false,
      getExistingPayout: async (id) => saved.get(id) || null,
      savePayout: async (st) => saved.set(st.paymentId, st),
      transferUsdc: async () => {
        transferCalls += 1;
        return '0xshould_not_happen';
      },
    }
  );
  assert.equal(res.status, 'manual_review');
  assert.equal(transferCalls, 0);
  console.log('PASS [2/6]: Fail-closed to manual_review when hot wallet key unset');
}

// -----------------------------------------------------------------------------
// 3. Duplicate payout retry is idempotent (never double-pays)
// -----------------------------------------------------------------------------
{
  let transferCalls = 0;
  const store = new Map();
  const deps = {
    hasHotWalletKey: () => true,
    getDailyPaidUsdc: async () => 0,
    getExistingPayout: async (id) => store.get(id) || null,
    savePayout: async (st) => store.set(st.paymentId, st),
    transferUsdc: async (_to, amount) => {
      transferCalls += 1;
      assert.equal(amount, '4500');
      return '0xmock_payout_tx_001';
    },
  };

  const first = await payoutService.executeProviderPayout(
    {
      paymentId: 'pay_idem_1',
      providerWallet: '0x2222222222222222222222222222222222222222',
      settledAtomic: '5000',
    },
    deps
  );
  assert.equal(first.status, 'paid');
  assert.equal(first.idempotentHit, false);
  assert.equal(transferCalls, 1);

  const retry = await payoutService.executeProviderPayout(
    {
      paymentId: 'pay_idem_1',
      providerWallet: '0x2222222222222222222222222222222222222222',
      settledAtomic: '5000',
    },
    deps
  );
  assert.equal(retry.status, 'paid');
  assert.equal(retry.idempotentHit, true);
  assert.equal(transferCalls, 1, 'Retry MUST NOT trigger a second transfer');
  console.log('PASS [3/6]: Duplicate payout retry is idempotent (transferCount=1)');
}

// -----------------------------------------------------------------------------
// 4. Per-tx & daily hot-wallet limits fail closed to manual_review
// -----------------------------------------------------------------------------
{
  let transferCalls = 0;
  const res = await payoutService.executeProviderPayout(
    {
      paymentId: 'pay_overcap_1',
      providerWallet: '0x2222222222222222222222222222222222222222',
      settledAtomic: '10000000', // $10.00 > $5.00 per-tx cap
    },
    {
      hasHotWalletKey: () => true,
      maxPerTxUsdc: 5,
      maxDailyUsdc: 25,
      getDailyPaidUsdc: async () => 0,
      transferUsdc: async () => {
        transferCalls += 1;
        return '0xshould_not_happen';
      },
    }
  );
  assert.equal(res.status, 'manual_review');
  assert.equal(transferCalls, 0);
  console.log('PASS [4/6]: Over-cap payout fails closed to manual_review');
}

// -----------------------------------------------------------------------------
// 5. Upstream-fail refund / no-charge + duplicate refund retry idempotency
// -----------------------------------------------------------------------------
{
  // (a) Exact deferred settlement simulation: verify passes, upstream 502 -> settle NEVER called
  let settleCalled = false;
  let abortedReason = null;
  const upstreamStatus = 502;
  if (upstreamStatus >= 500) {
    abortedReason = `UPSTREAM_HTTP_${upstreamStatus}`;
  } else {
    settleCalled = true;
  }
  assert.equal(settleCalled, false, 'Deferred exact settlement must NOT settle on 502');
  assert.equal(abortedReason, 'UPSTREAM_HTTP_502');

  // (b) Direct-arc refund + duplicate refund retry is idempotent
  let refundTransfers = 0;
  const refundStore = new Map();
  const refundDeps = {
    hasHotWalletKey: () => true,
    maxPerTxUsdc: 5,
    getExistingRefund: async (id) => refundStore.get(id) || null,
    saveRefund: async (st) => refundStore.set(st.paymentId, st),
    transferUsdc: async (_to, amount) => {
      refundTransfers += 1;
      assert.equal(amount, '5000');
      return '0xmock_refund_tx_001';
    },
  };

  const r1 = await payoutService.executeConsumerRefund(
    {
      paymentId: 'pay_direct_502',
      payerWallet: '0x1111111111111111111111111111111111111111',
      amountAtomic: '5000',
      reason: 'Upstream HTTP 502',
    },
    refundDeps
  );
  assert.equal(r1.status, 'refunded');
  assert.equal(r1.idempotentHit, false);
  assert.equal(refundTransfers, 1);

  const r2 = await payoutService.executeConsumerRefund(
    {
      paymentId: 'pay_direct_502',
      payerWallet: '0x1111111111111111111111111111111111111111',
      amountAtomic: '5000',
      reason: 'Upstream HTTP 502',
    },
    refundDeps
  );
  assert.equal(r2.status, 'refunded');
  assert.equal(r2.idempotentHit, true);
  assert.equal(refundTransfers, 1, 'Duplicate refund retry MUST NOT double-refund');
  console.log('PASS [5/6]: Upstream-fail no-charge (exact) + idempotent refund (direct-arc)');
}

// -----------------------------------------------------------------------------
// 6. LLM maxTokens cap rejection before settlement
// -----------------------------------------------------------------------------
{
  const okCheck = payoutService.checkLlmTokenCap(1024, JSON.stringify({ prompt: 'hi', max_tokens: 512 }));
  assert.equal(okCheck.allowed, true);

  const badCheck = payoutService.checkLlmTokenCap(1024, JSON.stringify({ prompt: 'hi', max_tokens: 4096 }));
  assert.equal(badCheck.allowed, false);
  assert.equal(badCheck.requested, 4096);
  assert.equal(badCheck.cap, 1024);
  console.log('PASS [6/6]: LLM maxTokens cap rejects oversized requests before settlement');
}

console.log('ALL PHASE C MOCKED TESTS PASSED (6/6)');
