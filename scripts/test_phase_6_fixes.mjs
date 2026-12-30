import assert from 'node:assert/strict';
import { privateKeyToAccount } from 'viem/accounts';

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3099';

function buildProviderAccessMessage(wallet, timestamp, nonce) {
  return [
    'NanoAPI Provider Listings Access',
    `Wallet: ${wallet.trim().toLowerCase()}`,
    `Timestamp: ${String(timestamp).trim()}`,
    `Nonce: ${nonce.trim()}`,
  ].join('\n');
}

// 1. Ephemeral test wallets (never real keys)
const providerAcc = privateKeyToAccount('0x1111111111111111111111111111111111111111111111111111111111111111');
const wrongAcc = privateKeyToAccount('0x2222222222222222222222222222222222222222222222222222222222222222');

// Test 1: Mismatched healthCheckUrl origin rejected with 400 before approval
const mismatchRes = await fetch(`${BASE}/api/marketplace/listings`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    providerWallet: providerAcc.address,
    name: 'Mismatch Origin Test',
    description: 'Should fail origin check',
    category: 'Developer Tools',
    upstreamUrl: 'https://httpbin.org/status/503',
    healthCheckUrl: 'https://nanoapigateway.online/api/status',
    pathSlug: `mismatch-${Date.now()}`,
    priceUsdc: 0.001,
    ownsRightToResell: true,
  }),
});
assert.equal(mismatchRes.status, 400, `Expected 400 for mismatched origin, got ${mismatchRes.status}`);
const mismatchJson = await mismatchRes.json();
assert.ok(mismatchJson.error.includes('origin'), 'Error must explain origin mismatch');
console.log('PASS [1/6]: Mismatched healthCheckUrl origin rejected with 400');

// Test 2: Same-origin healthCheckUrl accepted (creates pending_approval listing)
const sameSlug = `same-orig-${Date.now()}`;
const sameRes = await fetch(`${BASE}/api/marketplace/listings`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    providerWallet: providerAcc.address,
    name: 'Same Origin Test',
    description: 'Temporary localhost test',
    category: 'Developer Tools',
    upstreamUrl: 'https://nanoapigateway.online/api/status',
    healthCheckUrl: 'https://nanoapigateway.online/api/status',
    pathSlug: sameSlug,
    priceUsdc: 0.001,
    ownsRightToResell: true,
  }),
});
assert.equal(sameRes.status, 200, `Expected 200 for same-origin health check, got ${sameRes.status}`);
const sameJson = await sameRes.json();
const createdId = sameJson.listing.id;
assert.equal(sameJson.listing.status, 'pending_approval');
console.log('PASS [2/6]: Same-origin healthCheckUrl accepted (pending_approval)');

try {
  // Test 3: Unauthenticated providerWallet query CANNOT see pending_approval listing
  const unauthRes = await fetch(`${BASE}/api/marketplace/listings?providerWallet=${providerAcc.address}`);
  assert.equal(unauthRes.status, 200);
  const unauthJson = await unauthRes.json();
  assert.equal(
    unauthJson.listings.some((l) => l.id === createdId),
    false,
    'Unauthenticated providerWallet query must NOT return pending_approval listing'
  );
  console.log('PASS [3/6]: Unauthenticated providerWallet query hides pending_approval listing');

  // Test 4: Wrong wallet signature rejected with 401
  const ts = Date.now().toString();
  const nonce = 'testnonce123';
  const msg = buildProviderAccessMessage(providerAcc.address, ts, nonce);
  const wrongSig = await wrongAcc.signMessage({ message: msg });
  const wrongRes = await fetch(`${BASE}/api/marketplace/listings?providerWallet=${providerAcc.address}`, {
    headers: {
      'x-provider-wallet': providerAcc.address,
      'x-provider-timestamp': ts,
      'x-provider-nonce': nonce,
      'x-provider-signature': wrongSig,
    },
  });
  assert.equal(wrongRes.status, 401, `Expected 401 for wrong signature, got ${wrongRes.status}`);
  console.log('PASS [4/6]: Wrong wallet signature rejected with 401');

  // Test 5: Correct provider signature CAN see own pending_approval listing (without upstreamUrl or secret)
  const goodSig = await providerAcc.signMessage({ message: msg });
  const goodRes = await fetch(`${BASE}/api/marketplace/listings?providerWallet=${providerAcc.address}`, {
    headers: {
      'x-provider-wallet': providerAcc.address,
      'x-provider-timestamp': ts,
      'x-provider-nonce': nonce,
      'x-provider-signature': goodSig,
    },
  });
  assert.equal(goodRes.status, 200);
  const goodJson = await goodRes.json();
  const found = goodJson.listings.find((l) => l.id === createdId);
  assert.ok(found, 'Authenticated provider must see own pending_approval listing');
  assert.equal(found.upstreamUrl, undefined, 'upstreamUrl must never be exposed');
  console.log('PASS [5/6]: Correct provider signature sees own pending_approval listing without upstreamUrl');

  // Test 6: Public live listings, /api/status, and /api/mcp still work
  const pubRes = await fetch(`${BASE}/api/marketplace/listings`);
  assert.equal(pubRes.status, 200);
  const pubJson = await pubRes.json();
  assert.ok(pubJson.listings.some((l) => l.status === 'live'));
  const stRes = await fetch(`${BASE}/api/status`);
  assert.equal(stRes.status, 200);
  const mcpRes = await fetch(`${BASE}/api/mcp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
  });
  assert.equal(mcpRes.status, 200);
  console.log('PASS [6/6]: Public live listings, /api/status, and /api/mcp still work');
} finally {
  // Clean up temporary test listing
  await fetch(`${BASE}/api/marketplace/listings?id=${createdId}&providerWallet=${providerAcc.address}`, {
    method: 'DELETE',
  });
}
