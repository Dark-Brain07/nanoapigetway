import fs from 'fs';
import path from 'path';

const baseUrlArg = process.argv[2];
if (!baseUrlArg || !/^https?:\/\//i.test(baseUrlArg)) {
  console.error('Usage: node scripts/verify_live.mjs <BASE_URL> [--check-env-parity]');
  process.exit(1);
}

const baseUrl = baseUrlArg.replace(/\/+$/, '');
const checkEnvParity = process.argv.includes('--check-env-parity');

function loadEnvLocal() {
  const out = {};
  const envPath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return out;
  for (const raw of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq > 0) out[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return out;
}

const secretPatterns = [
  { name: 'postgres_password_url', re: /postgres(?:ql)?:\/\/[^:\s]+:[^@\s\[\]]{8,}@[^\s'"]+/ },
  { name: 'api_key_token', re: /\b(?:sk-[A-Za-z0-9]{20,}|gsk_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,})\b/ },
  { name: 'supabase_jwt', re: /eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}/ },
];

function assertNoSecrets(label, text) {
  for (const p of secretPatterns) {
    if (p.re.test(text)) {
      throw new Error(`Secret-shaped string (${p.name}) leaked in response for ${label}`);
    }
  }
}

let passed = 0;
let failed = 0;

async function check(name, fn) {
  try {
    const detail = await fn();
    passed++;
    console.log(`PASS: ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name} — ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function run() {
  console.log(`\n=== Verifying Live Deployment: ${baseUrl} ===\n`);

  // 1. Core HTML pages return 200
  const pages = ['/', '/dashboard', '/marketplace', '/provider', '/docs', '/docs/who-pays', '/status', '/add-funds'];
  for (const p of pages) {
    await check(`GET ${p}`, async () => {
      const res = await fetch(`${baseUrl}${p}`, { redirect: 'follow' });
      const text = await res.text();
      assertNoSecrets(p, text);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      return `HTTP 200 (${text.length} bytes)`;
    });
  }

  // 2. Machine discovery & SEO routes return 200 with expected markers
  const discoveryChecks = [
    { path: '/llms.txt', marker: 'NanoAPI Gateway' },
    { path: '/llms-full.txt', marker: 'Payment Flow' },
    { path: '/api/openapi.json', marker: '"openapi"' },
    { path: '/.well-known/x402', marker: 'eip155:5042' },
    { path: '/robots.txt', marker: 'Sitemap:' },
    { path: '/sitemap.xml', marker: '<urlset' },
  ];
  for (const d of discoveryChecks) {
    await check(`GET ${d.path}`, async () => {
      const res = await fetch(`${baseUrl}${d.path}`);
      const text = await res.text();
      assertNoSecrets(d.path, text);
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
      if (!text.includes(d.marker)) throw new Error(`Missing expected marker: ${d.marker}`);
      return `HTTP 200 (marker "${d.marker}" found)`;
    });
  }

  // 3. /api/status returns persisted quota data from Postgres
  await check('GET /api/status (Postgres quotas)', async () => {
    const res = await fetch(`${baseUrl}/api/status`);
    const text = await res.text();
    assertNoSecrets('/api/status', text);
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const json = JSON.parse(text);
    if (!json.quotas && !json.upstreamQuotas && !json.arcRpc) {
      throw new Error('Missing quota/status fields');
    }
    return `HTTP 200 (status=${json.status || 'ok'})`;
  });

  // 4. Paid endpoint without payment returns 402 with eip155:5042 + expected price + receiver
  const localEnv = loadEnvLocal();
  await check('GET /api/token-intel (HTTP 402 challenge)', async () => {
    const res = await fetch(`${baseUrl}/api/token-intel?address=0x3600000000000000000000000000000000000000`);
    const text = await res.text();
    assertNoSecrets('/api/token-intel', text);
    if (res.status !== 402) throw new Error(`Expected 402, got ${res.status}`);
    const json = JSON.parse(text);
    const accept = json.accepts?.[0];
    if (!accept) throw new Error('Missing accepts[0]');
    if (accept.network !== 'eip155:5042') throw new Error(`Wrong network: ${accept.network}`);
    if (String(accept.amount) !== '5000') throw new Error(`Wrong amount: ${accept.amount}`);
    if (checkEnvParity && localEnv.PAYMENT_RECEIVER_ADDRESS) {
      if (accept.payTo?.toLowerCase() !== localEnv.PAYMENT_RECEIVER_ADDRESS.toLowerCase()) {
        throw new Error(`payTo ${accept.payTo} != local PAYMENT_RECEIVER_ADDRESS ${localEnv.PAYMENT_RECEIVER_ADDRESS}`);
      }
    }
    return `HTTP 402, network=${accept.network}, amount=${accept.amount}, payTo=${accept.payTo}`;
  });

  // 5. /api/mcp initialize + tools/list (27 tools) + free tools
  await check('POST /api/mcp (27 tools + get_pricing + get_status)', async () => {
    const initRes = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'verify_live', version: '1.0' } },
      }),
    });
    if (initRes.status !== 200) throw new Error(`initialize HTTP ${initRes.status}`);

    const listRes = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    });
    const listText = await listRes.text();
    assertNoSecrets('mcp tools/list', listText);
    const tools = JSON.parse(listText).result?.tools || [];
    if (tools.length !== 27) throw new Error(`Expected 27 tools, got ${tools.length}`);

    const priceRes = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'get_pricing', arguments: {} } }),
    });
    const priceJson = await priceRes.json();
    if (priceRes.status !== 200 || priceJson.error) throw new Error(`get_pricing failed`);

    const statusRes = await fetch(`${baseUrl}/api/mcp`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'get_status', arguments: {} } }),
    });
    const statusJson = await statusRes.json();
    if (statusRes.status !== 200 || statusJson.error) throw new Error(`get_status failed`);

    return `27 tools, get_pricing=200, get_status=200`;
  });

  // 6. Marketplace public listing endpoint returns 200
  await check('GET /api/marketplace/listings', async () => {
    const res = await fetch(`${baseUrl}/api/marketplace/listings`);
    const text = await res.text();
    assertNoSecrets('/api/marketplace/listings', text);
    if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    const json = JSON.parse(text);
    const count = Array.isArray(json.listings) ? json.listings.length : 0;
    return `HTTP 200 (listings=${count})`;
  });

  // 7. Free-calls nonce endpoint disabled while FREE_CALLS_ENABLED=false
  await check('GET /api/free-calls/nonce (disabled by default)', async () => {
    const res = await fetch(`${baseUrl}/api/free-calls/nonce?wallet=0x1111111111111111111111111111111111111111`);
    const text = await res.text();
    assertNoSecrets('/api/free-calls/nonce', text);
    if (res.status !== 403) throw new Error(`Expected 403 FREE_CALLS_DISABLED, got ${res.status}`);
    return `HTTP 403 (disabled as expected)`;
  });

  // 8. Admin approve route without secret is rejected (401/403/503), never 200
  await check('POST /api/admin/listings/.../approve (no secret rejected)', async () => {
    const res = await fetch(`${baseUrl}/api/admin/listings/00000000-0000-0000-0000-000000000000/approve`, {
      method: 'POST',
    });
    const text = await res.text();
    assertNoSecrets('/api/admin/...', text);
    if (![401, 403, 503].includes(res.status)) throw new Error(`Expected 401/403/503, got ${res.status}`);
    return `HTTP ${res.status} (rejected)`;
  });

  console.log(`\nSummary: ${passed} passed, ${failed} failed\n`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
