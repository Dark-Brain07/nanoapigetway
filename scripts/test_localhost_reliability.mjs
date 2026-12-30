import assert from 'node:assert/strict';

const BASE = process.env.TEST_BASE_URL || 'http://127.0.0.1:3099';

// 1. Simulated delayed receipt polling test (LOCAL MOCK ONLY — NOT REAL PROOF)
async function simulateReceiptPolling() {
  let calls = 0;
  const delays = [10, 10, 10];
  const mockGetReceipt = async (hash) => {
    calls++;
    if (calls < 3) {
      throw new Error(`Transaction receipt with hash "${hash}" could not be found.`);
    }
    return { status: 'success', blockNumber: 38852224n, logs: [] };
  };

  let receipt = null;
  for (let i = 0; i <= delays.length; i++) {
    try {
      receipt = await mockGetReceipt('0xmock_delayed_tx');
      if (receipt) break;
    } catch (err) {
      if (i === delays.length) throw err;
      await new Promise((r) => setTimeout(r, delays[i]));
    }
  }
  assert.equal(calls, 3);
  assert.equal(receipt.status, 'success');
  console.log('PASS [LOCAL MOCK]: Delayed direct-arc receipt polling recovered on attempt 3');
}

await simulateReceiptPolling();

// 2. Invalid input probes MUST return 400 before 402
const invalidProbes = [
  { name: 'gas invalid chain', url: '/api/gas?chain=dogechain' },
  { name: 'dex-pair invalid pair', url: '/api/dex-pair?chain=solana&pair=invalid' },
  { name: 'wallet bad address', url: '/api/wallet?address=not_an_address&chain=arc' },
  { name: 'token-info bad address', url: '/api/token-info?contractAddress=bad' },
  { name: 'country bad code', url: '/api/country?code=1234' },
  { name: 'fx bad base', url: '/api/fx?base=12' },
  { name: 'time bad tz', url: '/api/time?timezone=Invalid/Timezone' },
  { name: 'rug-check bad addr', url: '/api/rug-check?address=bad&chain=base' },
  { name: 'wallet-pnl EVM addr', url: '/api/wallet-pnl?address=0x194CCC94BD4d2302f85d9F711b38D4B34cF1aA3d' },
  { name: 'whale-watch EVM addr', url: '/api/whale-watch?token=0x194CCC94BD4d2302f85d9F711b38D4B34cF1aA3d' },
];

for (const probe of invalidProbes) {
  const res = await fetch(`${BASE}${probe.url}`);
  assert.equal(res.status, 400, `${probe.name} expected 400, got ${res.status}`);
}
console.log(`PASS [LOCALHOST]: All ${invalidProbes.length} invalid-input probes returned HTTP 400 before 402`);

// 3. Chain alias normalization probe
const ethGas = await fetch(`${BASE}/api/gas?chain=eth`);
assert.equal(ethGas.status, 402, `/api/gas?chain=eth expected 402, got ${ethGas.status}`);
console.log('PASS [LOCALHOST]: /api/gas?chain=eth normalized to ethereum and returned 402');

// 4. Probe /api/status (includes upstreamConfig and all 25 endpoints)
const statusRes = await fetch(`${BASE}/api/status`);
assert.equal(statusRes.status, 200);
const statusJson = await statusRes.json();
console.log('=== LOCALHOST /api/status upstreamConfig ===');
console.log(JSON.stringify(statusJson.upstreamConfig, null, 2));
console.log('=== LOCALHOST /api/status endpoints ===');
for (const ep of statusJson.endpoints) {
  console.log(`${ep.endpoint} | status=${ep.status} | ok=${ep.ok} | latency=${ep.latencyMs}ms${ep.detail ? ' | ' + ep.detail : ''}`);
}

// 5. Upstream health checks (public feeds without spending money)
const upstreams = [
  { name: 'Open-Meteo Weather', url: 'https://api.open-meteo.com/v1/forecast?latitude=23.81&longitude=90.41&current=temperature_2m' },
  { name: 'CoinGecko Simple Price', url: 'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd' },
  { name: 'Binance 24hr Ticker (Fallback)', url: 'https://api.binance.com/api/v3/ticker/24hr?symbol=BTCUSDT' },
  { name: 'Frankfurter FX', url: 'https://api.frankfurter.app/latest?from=USD&to=EUR' },
  { name: 'REST Countries', url: 'https://restcountries.com/v3.1/alpha/BD' },
  { name: 'DexScreener Pair', url: 'https://api.dexscreener.com/latest/dex/pairs/base/0xd0b53D9277642d899DF5C87A3966A349A798F224' },
  { name: 'Alternative.me Fear & Greed', url: 'https://api.alternative.me/fng/?limit=1' },
  { name: 'Hacker News Top Stories', url: 'https://hacker-news.firebaseio.com/v0/topstories.json' },
  { name: 'MyMemory Translate', url: 'https://api.mymemory.translated.net/get?q=hello&langpair=en|es' },
  { name: 'Lingva Translate (Fallback)', url: 'https://lingva.ml/api/v1/en/es/hello' },
];

console.log('=== PUBLIC UPSTREAM HEALTH (NO REAL MONEY SPENT) ===');
for (const u of upstreams) {
  try {
    const r = await fetch(u.url, { signal: AbortSignal.timeout(5000) });
    console.log(`${u.name}: HTTP ${r.status}`);
  } catch (err) {
    console.log(`${u.name}: ERROR ${err.message}`);
  }
}
