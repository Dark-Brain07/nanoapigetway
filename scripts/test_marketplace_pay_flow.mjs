import assert from 'node:assert/strict';
import {
  validateMarketplaceChallenge,
  computeDisplayFeeSplit,
  classifyMarketplacePayError,
  savePendingMarketplacePayment,
  loadPendingMarketplacePayment,
  clearPendingMarketplacePayment,
  getPendingPaymentStorageKey,
  PENDING_PAYMENT_STALE_MS,
} from '../lib/marketplacePayHelpers';

const VALID_PAYTO = '0x194CCC94BD4d2302f85d9F711b38D4B34cF1aA3d';
const ARC_USDC = '0x3600000000000000000000000000000000000000';
const VALID_CHALLENGE = {
  x402Version: 2,
  accepts: [
    {
      scheme: 'direct-arc',
      network: 'eip155:5042',
      asset: ARC_USDC,
      amount: '1000',
      payTo: VALID_PAYTO,
    },
  ],
};

/**
 * Simulates the MarketplaceListingCard client state machine with mocked wallet/network calls.
 */
async function simulatePayClick(opts) {
  const {
    challengeRes,
    expectedPriceUsdc = 0.001,
    expectedAtomicAmount = '1000',
    pendingTxHash = null,
    sendTransfer,
    waitReceipt,
    callProxy,
  } = opts;

  let txHash = pendingTxHash;
  let transferCalls = 0;
  let proxyCalls = 0;

  // 1. Pre-wallet challenge validation
  const validation = validateMarketplaceChallenge(
    challengeRes,
    expectedPriceUsdc,
    expectedAtomicAmount
  );
  if (!validation.valid) {
    return {
      ok: false,
      blockedBeforeWallet: true,
      error: validation.error,
      txHash,
      transferCalls,
      proxyCalls,
    };
  }

  // 2. Reuse existing txHash if retrying after receipt timeout
  if (!txHash) {
    try {
      transferCalls += 1;
      txHash = await sendTransfer(validation.payTo, validation.atomicAmount);
    } catch (err) {
      return {
        ok: false,
        blockedBeforeWallet: false,
        error: classifyMarketplacePayError(err),
        txHash: null,
        transferCalls,
        proxyCalls,
      };
    }
  }

  // 3. Receipt wait
  try {
    await waitReceipt(txHash);
  } catch (err) {
    return {
      ok: false,
      error: `Payment sent (${txHash}), confirmation timed out. Click Retry to reuse the same transaction without paying again.`,
      txHash,
      transferCalls,
      proxyCalls,
    };
  }

  // 4. Call marketplace proxy with payment-signature
  proxyCalls += 1;
  const proxyRes = await callProxy(txHash);
  if (!proxyRes.ok) {
    return {
      ok: false,
      status: proxyRes.status,
      error: classifyMarketplacePayError(null, proxyRes.status, proxyRes.body),
      body: proxyRes.body,
      txHash,
      transferCalls,
      proxyCalls,
    };
  }

  return {
    ok: true,
    data: proxyRes.body,
    txHash,
    transferCalls,
    proxyCalls,
    feeSplit: computeDisplayFeeSplit(expectedPriceUsdc),
  };
}

// 1. Mocked wallet/challenge success flow
{
  const res = await simulatePayClick({
    challengeRes: VALID_CHALLENGE,
    sendTransfer: async () => '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    waitReceipt: async () => ({ status: 'success' }),
    callProxy: async () => ({
      ok: true,
      status: 200,
      body: { ok: true, service: 'NanoAPI Live Status Check' },
    }),
  });
  assert.equal(res.ok, true, 'Mocked success flow should succeed');
  assert.equal(res.transferCalls, 1);
  assert.equal(res.proxyCalls, 1);
  assert.equal(res.feeSplit.grossUsd, '$0.001');
  assert.equal(res.feeSplit.feeUsd, '$0.0001');
  assert.equal(res.feeSplit.netUsd, '$0.0009');
  assert.equal(res.feeSplit.feePercent, 10);
  assert.equal(res.feeSplit.providerPercent, 90);
}

// 2. Wrong amount / wrong payTo / wrong network blocked before wallet prompt
{
  const wrongAmount = {
    ...VALID_CHALLENGE,
    accepts: [{ ...VALID_CHALLENGE.accepts[0], amount: '999999' }],
  };
  const r1 = await simulatePayClick({
    challengeRes: wrongAmount,
    sendTransfer: async () => {
      throw new Error('Wallet must NOT be prompted on amount mismatch');
    },
    waitReceipt: async () => ({}),
    callProxy: async () => ({ ok: true, status: 200, body: {} }),
  });
  assert.equal(r1.ok, false);
  assert.equal(r1.blockedBeforeWallet, true);
  assert.equal(r1.transferCalls, 0);
  assert.match(r1.error, /does not match listing price/i);

  const wrongPayTo = {
    ...VALID_CHALLENGE,
    accepts: [
      { ...VALID_CHALLENGE.accepts[0], payTo: '0x0000000000000000000000000000000000000000' },
    ],
  };
  const r2 = await simulatePayClick({
    challengeRes: wrongPayTo,
    sendTransfer: async () => {
      throw new Error('Wallet must NOT be prompted on zero payTo');
    },
    waitReceipt: async () => ({}),
    callProxy: async () => ({ ok: true, status: 200, body: {} }),
  });
  assert.equal(r2.ok, false);
  assert.equal(r2.blockedBeforeWallet, true);
  assert.equal(r2.transferCalls, 0);
  assert.match(r2.error, /Invalid payment receiver/i);

  const wrongNetwork = {
    ...VALID_CHALLENGE,
    accepts: [{ ...VALID_CHALLENGE.accepts[0], network: 'eip155:8453' }],
  };
  const r3 = await simulatePayClick({
    challengeRes: wrongNetwork,
    sendTransfer: async () => {
      throw new Error('Wallet must NOT be prompted on wrong network');
    },
    waitReceipt: async () => ({}),
    callProxy: async () => ({ ok: true, status: 200, body: {} }),
  });
  assert.equal(r3.ok, false);
  assert.equal(r3.blockedBeforeWallet, true);
  assert.equal(r3.transferCalls, 0);
  assert.match(r3.error, /eip155:5042/);
}

// 3. User rejection shows clean error and makes 0 proxy calls
{
  const res = await simulatePayClick({
    challengeRes: VALID_CHALLENGE,
    sendTransfer: async () => {
      const e = new Error('User rejected the request.');
      e.code = 4001;
      throw e;
    },
    waitReceipt: async () => ({}),
    callProxy: async () => {
      throw new Error('Proxy must NOT be called after user rejection');
    },
  });
  assert.equal(res.ok, false);
  assert.equal(res.proxyCalls, 0);
  assert.equal(res.txHash, null);
  assert.equal(res.error, 'Wallet payment cancelled by user. No USDC was sent.');
}

// 4. Receipt timeout retry reuses same txHash without sending a second payment
{
  const firstHash = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
  const firstAttempt = await simulatePayClick({
    challengeRes: VALID_CHALLENGE,
    sendTransfer: async () => firstHash,
    waitReceipt: async () => {
      throw new Error('Timed out waiting for transaction receipt');
    },
    callProxy: async () => {
      throw new Error('Proxy should not be called when receipt timed out');
    },
  });
  assert.equal(firstAttempt.ok, false);
  assert.equal(firstAttempt.txHash, firstHash);
  assert.equal(firstAttempt.transferCalls, 1);
  assert.equal(firstAttempt.proxyCalls, 0);

  let retriedWithHash = null;
  const retryAttempt = await simulatePayClick({
    challengeRes: VALID_CHALLENGE,
    pendingTxHash: firstAttempt.txHash,
    sendTransfer: async () => {
      throw new Error('sendTransfer must NOT be called on retry with pendingTxHash');
    },
    waitReceipt: async () => ({ status: 'success' }),
    callProxy: async (h) => {
      retriedWithHash = h;
      return { ok: true, status: 200, body: { ok: true } };
    },
  });
  assert.equal(retryAttempt.ok, true);
  assert.equal(retryAttempt.transferCalls, 0, 'Retry must not send a second transfer');
  assert.equal(retryAttempt.proxyCalls, 1);
  assert.equal(retriedWithHash, firstHash);
}

// 5. Upstream 502 shows refundStatus manual_review cleanly
{
  const res = await simulatePayClick({
    challengeRes: VALID_CHALLENGE,
    sendTransfer: async () => '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
    waitReceipt: async () => ({ status: 'success' }),
    callProxy: async () => ({
      ok: false,
      status: 502,
      body: {
        error: 'Upstream provider returned HTTP 503',
        refundStatus: 'manual_review',
        refundTransactionHash: null,
      },
    }),
  });
  assert.equal(res.ok, false);
  assert.equal(res.status, 502);
  assert.match(res.error, /Upstream provider returned HTTP 503/i);
  assert.match(res.error, /Refund status: manual_review/i);
}

// 6. Pending payment localStorage persistence: refresh/remount, retry, wrong wallet, old warning, clear on success
{
  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k),
  };

  const listingId = 'listing-persist-1';
  const payerA = '0x1111111111111111111111111111111111111111';
  const payerB = '0x2222222222222222222222222222222222222222';
  const savedHash = '0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd';

  // Step A: Payment sent, saved to storage before tab closes/refreshes
  savePendingMarketplacePayment(
    {
      listingId,
      proxyPath: '/api/marketplace/194ccc94bd/live-status-check',
      payer: payerA,
      txHash: savedHash,
      amount: '1000',
      payTo: VALID_PAYTO,
      createdAt: 1_700_000_000_000,
    },
    mockStorage
  );

  // Verify no secrets/signatures/upstreamUrl stored
  const rawStored = mockStorage.getItem(getPendingPaymentStorageKey(listingId, payerA));
  assert.ok(rawStored, 'Pending record should exist in storage');
  assert.equal(rawStored.includes('upstreamUrl'), false);
  assert.equal(rawStored.includes('signature'), false);
  assert.equal(rawStored.includes('secret'), false);

  // Step B: Wrong payer wallet does NOT restore payerA's pending payment
  const wrongWalletRestore = loadPendingMarketplacePayment(listingId, payerB, mockStorage);
  assert.equal(wrongWalletRestore, null, 'Wrong wallet must not restore another wallet pending payment');

  // Step C: Simulate refresh/remount with matching wallet (within 24h)
  const restored = loadPendingMarketplacePayment(
    listingId,
    payerA.toUpperCase(),
    mockStorage,
    1_700_000_000_000 + 60_000
  );
  assert.ok(restored, 'Matching wallet should restore pending payment after refresh');
  assert.equal(restored.record.txHash, savedHash);
  assert.equal(restored.record.amount, '1000');
  assert.equal(restored.isOld, false);

  // Step D: Very old record (>24h) warns isOld=true and does NOT auto-delete
  const staleRestored = loadPendingMarketplacePayment(
    listingId,
    payerA,
    mockStorage,
    1_700_000_000_000 + PENDING_PAYMENT_STALE_MS + 1000
  );
  assert.ok(staleRestored, 'Old pending record must NOT be auto-deleted');
  assert.equal(staleRestored.isOld, true);

  // Step E: Retry after refresh reuses saved txHash with transferCalls === 0 and clears on success
  const retryAfterRefresh = await simulatePayClick({
    challengeRes: VALID_CHALLENGE,
    pendingTxHash: restored.record.txHash,
    sendTransfer: async () => {
      throw new Error('Must NOT send a second transfer on retry after refresh');
    },
    waitReceipt: async () => ({ status: 'success' }),
    callProxy: async (h) => {
      assert.equal(h, savedHash);
      return { ok: true, status: 200, body: { ok: true } };
    },
  });
  assert.equal(retryAfterRefresh.ok, true);
  assert.equal(retryAfterRefresh.transferCalls, 0);
  clearPendingMarketplacePayment(listingId, payerA, mockStorage);
  assert.equal(loadPendingMarketplacePayment(listingId, payerA, mockStorage), null);
}

console.log('ALL MARKETPLACE 1-CLICK PAY FLOW TESTS PASSED (LOCAL MOCKED, $0 SPENT)');
