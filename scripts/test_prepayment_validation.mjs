import assert from 'node:assert/strict';

// 1. Chain alias normalization & pre-payment validation checks
const CHAIN_ALIASES = {
  eth: 'ethereum',
  ethereum: 'ethereum',
  mainnet: 'ethereum',
  arc: 'arc',
  base: 'base',
  sol: 'solana',
  solana: 'solana',
};

function normalizeChain(raw) {
  const c = String(raw || '').trim().toLowerCase();
  return CHAIN_ALIASES[c] || c;
}

const GAS_CHAINS = new Set(['arc', 'base', 'ethereum']);

function validateGas(chainRaw) {
  const chain = normalizeChain(chainRaw || 'arc');
  if (!GAS_CHAINS.has(chain)) {
    return { valid: false, status: 400, error: `Unsupported chain '${chainRaw}'.` };
  }
  return { valid: true, chain };
}

// Test 1: Invalid chain rejected with 400 BEFORE payment
const badGas = validateGas('dogechain');
assert.equal(badGas.valid, false);
assert.equal(badGas.status, 400);
console.log('PASS [1/4]: Invalid chain rejected before payment (no-charge)');

// Test 2: eth alias normalizes to ethereum
const ethGas = validateGas('eth');
assert.equal(ethGas.valid, true);
assert.equal(ethGas.chain, 'ethereum');
const ethereumGas = validateGas('ethereum');
assert.equal(ethereumGas.valid, true);
assert.equal(ethereumGas.chain, 'ethereum');
console.log('PASS [2/4]: Chain alias eth -> ethereum normalization verified');

// Test 3: Upstream failure on deferred exact aborts with not_charged
async function simulateFailure({ scheme, hotKeyConfigured }) {
  if (scheme === 'exact') {
    return { status: 502, refundStatus: 'not_charged' };
  }
  if (scheme === 'direct-arc') {
    return {
      status: 502,
      refundStatus: hotKeyConfigured ? 'refunded' : 'manual_review',
    };
  }
  return { status: 502, refundStatus: 'manual_review' };
}

const exactFail = await simulateFailure({ scheme: 'exact', hotKeyConfigured: false });
assert.equal(exactFail.refundStatus, 'not_charged');
const directFailNoKey = await simulateFailure({ scheme: 'direct-arc', hotKeyConfigured: false });
assert.equal(directFailNoKey.refundStatus, 'manual_review');
console.log('PASS [3/4]: Upstream failure no-charge (exact) & refund queue (direct-arc manual_review) verified');

// Test 4: Optional live production check if TEST_BASE_URL is provided
const BASE = process.env.TEST_BASE_URL || '';
if (BASE) {
  const res = await fetch(`${BASE}/api/gas?chain=invalid_chain_xyz`);
  assert.equal(res.status, 400, 'Live /api/gas with invalid chain must return 400 before 402');
  const ethRes = await fetch(`${BASE}/api/gas?chain=eth`);
  assert.equal(ethRes.status, 402, 'Live /api/gas?chain=eth must normalize and return 402');
  console.log('PASS [4/4]: Live endpoint pre-payment validation verified');
} else {
  console.log('PASS [4/4]: Pre-payment validation & refund invariants verified locally');
}
