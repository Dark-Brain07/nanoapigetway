import Link from 'next/link';
import Footer from '@/components/Footer';
import MobileMenu from '@/components/MobileMenu';
import { ENDPOINT_REGISTRY } from '@/lib/endpoints';
import {
  APP_PUBLIC_URL,
  ARC_CAIP2_NETWORK,
  ARC_CHAIN_ID,
  ARC_EXPLORER_URL,
  ARC_RPC_URL,
  ARC_USDC_CONTRACT,
  CIRCLE_GATEWAY_API_URL,
  CIRCLE_GATEWAY_DOMAIN,
  CIRCLE_GATEWAY_WALLET,
} from '@/lib/arcConfig';

const ERROR_CODES = [
  { code: '402', meaning: 'Payment Required', details: 'No payment header or insufficient/failed settlement. Returns x402 V2 accepts array.' },
  { code: '400', meaning: 'Bad Request', details: 'Missing required parameter, invalid 0x address, invalid recipient, or self-transfer.' },
  { code: '401 / 403', meaning: 'Unauthorized / Forbidden', details: 'Reserved for wallet-authenticated provider actions or blocked origins.' },
  { code: '409', meaning: 'Conflict (Replay)', details: 'Authorization nonce or Arc transaction hash has already been settled.' },
  { code: '429', meaning: 'Too Many Requests', details: 'Upstream or gateway rate limit exceeded. Retry with backoff.' },
  { code: '502', meaning: 'Bad Gateway', details: 'Upstream data or AI provider returned an error or unreachable response.' },
  { code: '503', meaning: 'Service Unavailable', details: 'Upstream API credentials not configured or Circle Gateway facilitator unreachable.' },
];

export default function DocsPage() {
  return (
    <div className="min-h-screen bg-black text-slate-200 flex flex-col overflow-x-hidden">
      <header className="border-b border-slate-800/80 bg-black/90 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 sm:gap-3 min-w-0">
            <img src="/nanoapigateway_logo.png" alt="NanoAPI Gateway Logo" className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover shrink-0" />
            <span className="font-bold text-white text-sm sm:text-lg tracking-tight whitespace-nowrap truncate">
              NanoAPI<span className="text-cyan-400">Gateway</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link href="/docs/api" className="hidden sm:inline-flex px-3 py-1.5 text-xs font-semibold text-cyan-300 bg-cyan-950/50 hover:bg-cyan-900/50 border border-cyan-800/60 rounded-lg transition-colors">
              OpenAPI Explorer
            </Link>
            <Link href="/dashboard" className="hidden sm:inline-flex px-3 py-1.5 text-xs font-bold text-black bg-yellow-400 hover:bg-yellow-300 rounded-lg transition-colors">
              Dashboard
            </Link>
            <MobileMenu />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto w-full min-w-0 px-4 sm:px-6 lg:px-8 py-12 flex-1 space-y-12">
        {/* Hero */}
        <section className="space-y-4">
          <p className="text-xs font-mono uppercase tracking-widest text-cyan-400">Documentation</p>
          <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
            NanoAPI Gateway Developer &amp; Agent Docs
          </h1>
          <p className="text-slate-400 text-sm sm:text-base max-w-3xl leading-relaxed">
            Pay-per-request AI and real-time data APIs on Arc Mainnet (Chain ID {ARC_CHAIN_ID}) using Circle Gateway Unified Balance (Domain {CIRCLE_GATEWAY_DOMAIN}) and the x402 V2 protocol.
          </p>
          <div className="flex flex-wrap gap-3 pt-2 text-xs font-mono">
            <Link href="/docs/who-pays" className="px-3 py-2 rounded-lg bg-emerald-950/50 border border-emerald-800/60 text-emerald-400 hover:opacity-90">
              /docs/who-pays (Who Pays)
            </Link>
            <Link href="/docs/api" className="px-3 py-2 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-500/20">
              /docs/api (OpenAPI Viewer)
            </Link>
            <a href="/api/openapi.json" target="_blank" rel="noreferrer" className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white">
              /api/openapi.json
            </a>
            <a href="/.well-known/x402" target="_blank" rel="noreferrer" className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white">
              /.well-known/x402
            </a>
            <a href="/llms.txt" target="_blank" rel="noreferrer" className="px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-slate-300 hover:text-white">
              /llms.txt
            </a>
            <a href="#mcp" className="px-3 py-2 rounded-lg bg-cyan-950/60 border border-cyan-700/60 text-cyan-300 hover:text-white">
              /api/mcp (27 Tools)
            </a>
          </div>
        </section>

        {/* MCP Server */}
        <section id="mcp" className="space-y-4">
          <h2 className="text-2xl font-bold text-white border-b border-slate-800 pb-2">MCP Server (Remote Streamable HTTP)</h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            Connect any MCP-compatible AI agent or IDE directly to{' '}
            <code className="text-cyan-400 font-mono break-all">{APP_PUBLIC_URL}/api/mcp</code>.
            The server exposes <strong className="text-white">27 tools</strong> (<strong className="text-emerald-400">2 free</strong>: <code className="text-cyan-300 font-mono">get_pricing</code>, <code className="text-cyan-300 font-mono">get_status</code> + <strong className="text-white">25 paid</strong>), requires <strong className="text-white">no API key</strong>, and settles each paid tool call per request via <strong className="text-white">x402</strong> in USDC.
          </p>
          <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800 overflow-x-auto text-xs font-mono text-cyan-300">
{JSON.stringify(
  {
    mcpServers: {
      'nanoapi-gateway': {
        type: 'streamable-http',
        url: `${APP_PUBLIC_URL}/api/mcp`,
      },
    },
  },
  null,
  2
)}
          </pre>
        </section>

        {/* Quickstart */}
        <section className="space-y-4">
          <h2 className="text-2xl font-bold text-white border-b border-slate-800 pb-2">1. Quickstart in 5 Steps</h2>
          <ol className="list-decimal list-inside space-y-2 text-sm text-slate-300">
            <li>Connect a Web3 wallet (MetaMask, Rabby, or Trust Wallet) on Arc Mainnet (Chain ID {ARC_CHAIN_ID}).</li>
            <li>Deposit USDC into Circle Gateway Wallet (<code className="text-cyan-400 font-mono break-all">{CIRCLE_GATEWAY_WALLET}</code>) via <Link href="/add-funds" className="text-cyan-400 underline">/add-funds</Link> for gasless micropayments, or hold USDC directly on Arc.</li>
            <li>Call any endpoint without a payment header to inspect the HTTP <code className="text-amber-400 font-mono">402</code> challenge.</li>
            <li>Sign the EIP-712 <code className="text-cyan-400 font-mono">TransferWithAuthorization</code> payload (or send a direct Arc USDC transfer).</li>
            <li>Resend the request with <code className="text-cyan-400 font-mono">X-Payment</code> or <code className="text-cyan-400 font-mono">Payment-Signature</code> to receive HTTP 200 data and a settlement receipt.</li>
          </ol>
        </section>

        {/* How x402 works + curl */}
        <section className="space-y-4">
          <h2 className="text-2xl font-bold text-white border-b border-slate-800 pb-2">2. How x402 Payment Works</h2>
          <p className="text-sm text-slate-300">
            Step 1 — Request an endpoint without payment to receive the authoritative price and payment requirements:
          </p>
          <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800 overflow-x-auto text-xs font-mono text-cyan-300">
{`curl -i "${APP_PUBLIC_URL}/api/weather?city=Dhaka"`}
          </pre>
          <p className="text-sm text-slate-300">Example HTTP 402 response:</p>
          <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800 overflow-x-auto text-xs font-mono text-slate-300">
{`HTTP/1.1 402 Payment Required
X-402-Price: $0.001
X-402-Atomic-Amount: 1000

{
  "x402Version": 2,
  "error": "No payment payload provided",
  "accepts": [
    {
      "scheme": "direct-arc",
      "network": "${ARC_CAIP2_NETWORK}",
      "asset": "${ARC_USDC_CONTRACT}",
      "amount": "1000",
      "payTo": "<SELLER_ARC_ADDRESS>"
    },
    {
      "scheme": "exact",
      "network": "${ARC_CAIP2_NETWORK}",
      "asset": "${ARC_USDC_CONTRACT}",
      "amount": "1000",
      "payTo": "<SELLER_ARC_ADDRESS>",
      "extra": {
        "name": "GatewayWalletBatched",
        "version": "1",
        "verifyingContract": "${CIRCLE_GATEWAY_WALLET}"
      }
    }
  ]
}`}
          </pre>
          <p className="text-sm text-slate-300">Step 2 — Resend with your signed base64/JSON <code className="text-cyan-400 font-mono">X-Payment</code> header:</p>
          <pre className="p-4 rounded-xl bg-slate-950 border border-slate-800 overflow-x-auto text-xs font-mono text-emerald-300">
{`curl -s "${APP_PUBLIC_URL}/api/weather?city=Dhaka" \\
  -H "X-Payment: <BASE64_OR_JSON_X402_PAYLOAD>"`}
          </pre>
        </section>

        {/* Endpoints */}
        <section className="space-y-6">
          <h2 className="text-2xl font-bold text-white border-b border-slate-800 pb-2">
            3. Endpoint Reference ({ENDPOINT_REGISTRY.length} Endpoints)
          </h2>
          <div className="space-y-6">
            {ENDPOINT_REGISTRY.map((ep) => (
              <div key={ep.id} className="p-5 rounded-xl border border-slate-800 bg-slate-950/70 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 text-xs font-mono font-bold rounded bg-cyan-950 text-cyan-300 border border-cyan-800">
                      {ep.methods.join(' / ')}
                    </span>
                    <span className="font-mono text-white font-bold">{ep.path}</span>
                  </div>
                  <span className="font-mono text-sm font-bold text-emerald-400">
                    {ep.priceUsd} USDC ({ep.atomicAmount} atomic)
                  </span>
                </div>
                <p className="text-sm text-slate-300">{ep.description}</p>
                <div className="text-xs text-slate-400 space-y-1">
                  <div>
                    <strong className="text-slate-200">Parameters:</strong>{' '}
                    {ep.params.map((p) => `${p.name} (${p.in}, ${p.type}${p.required ? ', required' : ''})`).join('; ')}
                  </div>
                  <div>
                    <strong className="text-slate-200">Error Codes:</strong> {ep.errorCodes.join(', ')}
                  </div>
                </div>
                <div className="grid md:grid-cols-2 gap-3 pt-1">
                  <div>
                    <div className="text-[11px] font-mono text-slate-500 mb-1">Example Request</div>
                    <pre className="p-3 rounded-lg bg-black border border-slate-800 text-xs font-mono text-cyan-300 overflow-x-auto">
                      {ep.exampleRequest}
                    </pre>
                  </div>
                  <div>
                    <div className="text-[11px] font-mono text-slate-500 mb-1">Example 200 Response</div>
                    <pre className="p-3 rounded-lg bg-black border border-slate-800 text-xs font-mono text-emerald-300 overflow-x-auto">
                      {JSON.stringify(ep.example200Response, null, 2)}
                    </pre>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Error Codes */}
        <section className="space-y-4">
          <h2 className="text-2xl font-bold text-white border-b border-slate-800 pb-2">4. Error Codes</h2>
          <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-900 text-xs uppercase text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4">Code</th>
                  <th className="py-3 px-4">Meaning</th>
                  <th className="py-3 px-4">Behavior</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {ERROR_CODES.map((row) => (
                  <tr key={row.code}>
                    <td className="py-3 px-4 font-mono font-bold text-amber-400 whitespace-nowrap">{row.code}</td>
                    <td className="py-3 px-4 text-white font-semibold whitespace-nowrap">{row.meaning}</td>
                    <td className="py-3 px-4 text-slate-300">{row.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Rate limits & caching */}
        <section className="space-y-3">
          <h2 className="text-2xl font-bold text-white border-b border-slate-800 pb-2">5. Rate Limits, Quotas &amp; Token Intel Risk Formula</h2>
          <ul className="list-disc list-inside space-y-1.5 text-sm text-slate-300">
            <li>Default server safety limits: max single payment <code className="font-mono text-cyan-300">$1.00 USDC</code>, max daily spend <code className="font-mono text-cyan-300">$10.00 USDC</code> (configurable via env).</li>
            <li>Replay protection rejects duplicate nonces and duplicate Arc transaction hashes with HTTP <code className="font-mono text-amber-400">409</code>.</li>
            <li>Paid responses include <code className="font-mono text-cyan-300">Cache-Control: no-store</code> for dynamic AI/on-chain queries; Phase 4/4B feeds cache upstream responses server-side for 30–60s.</li>
            <li>
              <strong className="text-white">Token Intel Bundle Risk Score (0–100):</strong> Starts at <code className="font-mono text-emerald-400">100</code>. If <code className="font-mono">is_honeypot</code> is true, score is <code className="font-mono text-red-400">0</code>. Otherwise: <code className="font-mono">sell_tax &gt; 10%</code> (-40), <code className="font-mono">buy_tax &gt; 10%</code> (-20), <code className="font-mono">mintable &amp;&amp; !owner_renounced</code> (-25), <code className="font-mono">is_proxy</code> (-10), <code className="font-mono">top10_holders &gt; 50%</code> (-15). Every response includes <code className="font-mono">riskScore.factors</code> and <code className="font-mono">missingGroups</code>.
            </li>
          </ul>
        </section>

        {/* Wallet Setup */}
        <section className="space-y-3">
          <h2 className="text-2xl font-bold text-white border-b border-slate-800 pb-2">6. Wallet Setup (MetaMask, Rabby, Trust Wallet)</h2>
          <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/70 text-xs font-mono text-slate-300 space-y-1">
            <div>Network Name: <span className="text-white">Arc Mainnet</span></div>
            <div>RPC URL: <span className="text-cyan-400">{ARC_RPC_URL}</span></div>
            <div>Chain ID: <span className="text-white">{ARC_CHAIN_ID}</span></div>
            <div>Currency Symbol: <span className="text-white">USDC</span></div>
            <div>Block Explorer: <span className="text-cyan-400">{ARC_EXPLORER_URL}</span></div>
            <div>Circle Gateway Facilitator: <span className="text-cyan-400">{CIRCLE_GATEWAY_API_URL}/v1/x402/settle</span></div>
          </div>
          <p className="text-sm text-slate-300">
            To fund your Unified Balance from Arc, Base, Ethereum, Polygon, Arbitrum, or Avalanche, open <Link href="/add-funds" className="text-cyan-400 underline">/add-funds</Link> and deposit USDC into the Circle Gateway Wallet contract.
          </p>
        </section>

        {/* FAQ */}
        <section className="space-y-4">
          <h2 className="text-2xl font-bold text-white border-b border-slate-800 pb-2">7. FAQ</h2>
          <div className="space-y-3 text-sm">
            <div>
              <h3 className="font-bold text-white">Are there free newcomer calls for testing?</h3>
              <p className="text-slate-400">
                Free newcomer calls are <strong className="text-white">disabled by default</strong> (<code className="text-cyan-400 font-mono">FREE_CALLS_ENABLED=false</code>). When enabled by the gateway operator, new wallets get up to 10 lifetime free calls (capped at 300/day globally) on 13 low-cost first-party endpoints only (weather, crypto, dex-pair, market, gas, fx, fear-greed, time, country, rug-check, funding, trending — never LLM, Helius, or marketplace listings; MCP tools remain paid-only). Flow: call <code className="text-cyan-400 font-mono">GET /api/free-calls/nonce?wallet=0x...</code>, sign the returned <code className="text-cyan-400 font-mono">message</code> with EIP-191 <code className="text-cyan-400 font-mono">personal_sign</code>, and send <code className="text-cyan-400 font-mono">X-Free-Call-Wallet</code>, <code className="text-cyan-400 font-mono">X-Free-Call-Nonce</code>, and <code className="text-cyan-400 font-mono">X-Free-Call-Signature</code>.
              </p>
            </div>
            <div>
              <h3 className="font-bold text-white">How do marketplace approvals and payouts work?</h3>
              <p className="text-slate-400">
                By default (<code className="text-cyan-400 font-mono">MARKETPLACE_REQUIRE_APPROVAL=true</code>), new marketplace listings start in <code className="text-cyan-400 font-mono">pending_approval</code> until approved by the operator. Provider net earnings (90% after the 10% platform fee) are recorded in the ledger and queued as <code className="text-cyan-400 font-mono">pending</code> / <code className="text-cyan-400 font-mono">manual_review</code> until the operator configures a low-balance payout hot wallet.
              </p>
            </div>
            <div>
              <h3 className="font-bold text-white">Do I need an API key or monthly subscription?</h3>
              <p className="text-slate-400">No. Every call is authenticated and settled per request via x402 V2 in USDC.</p>
            </div>
            <div>
              <h3 className="font-bold text-white">Do I pay gas for Circle Gateway nanopayments?</h3>
              <p className="text-slate-400">No. Once you fund your Circle Gateway Unified Balance, EIP-712 authorizations are signed off-chain with zero gas.</p>
            </div>
            <div>
              <h3 className="font-bold text-white">How do LLM listings handle variable token costs?</h3>
              <p className="text-slate-400">
                x402 V2 signs a fixed USDC amount upfront per request. For LLM marketplace listings, providers should set a server-side <code className="text-cyan-400 font-mono">maxTokens</code> cap or price per call high enough to cover worst-case token output. Requests exceeding <code className="text-cyan-400 font-mono">maxTokens</code> are rejected with HTTP 400 before settlement.
              </p>
            </div>
            <div>
              <h3 className="font-bold text-white">What happens if an upstream API is down?</h3>
              <p className="text-slate-400">The gateway returns an honest HTTP 502 or 503 error and never fabricates mock data. For Circle Gateway <code className="text-cyan-400 font-mono">exact</code> marketplace calls, settlement is deferred until upstream returns 2xx (so you are not charged on 502/503).</p>
            </div>
            <div>
              <h3 className="font-bold text-white">Which LLM models power /api/research-summary ($0.005) and what is the cost?</h3>
              <p className="text-slate-400">
                <code className="text-cyan-400 font-mono">POST /api/research-summary</code> always fetches live DexScreener, GoPlus, Fear &amp; Greed, and 24h–48h news data first (returning HTTP 503 if live feeds are unavailable), then summarizes using Groq (<code className="text-cyan-400 font-mono">llama-3.1-8b-instant</code> / <code className="text-cyan-400 font-mono">openai/gpt-oss-20b</code>) or Google Gemini (<code className="text-cyan-400 font-mono">gemini-flash-latest</code>). Approximate raw LLM inference cost is <strong className="text-white">~$0.0001–$0.0005 per call</strong>; the $0.005 price covers multi-source live aggregation, compute, and gateway infrastructure.
              </p>
            </div>
          </div>
        </section>

        {/* Security & Privacy */}
        <section className="space-y-4">
          <h2 className="text-2xl font-bold text-white border-b border-slate-800 pb-2">8. Security &amp; Privacy</h2>
          <ul className="list-disc list-inside space-y-2 text-sm text-slate-300">
            <li>
              <strong className="text-white">Server-Side Payment Verification:</strong> Every paid request is verified server-side against Arc Mainnet RPC (`direct-arc`) or Circle Gateway Facilitator (`/v1/x402/settle`), enforcing authoritative pricing from `lib/arcConfig.ts` and recipient address checks.
            </li>
            <li>
              <strong className="text-white">Provider Secrets Encrypted at Rest:</strong> Marketplace upstream API keys are encrypted with AES-256-GCM (random 12-byte IV + 16-byte authentication tag) using a validated 32-byte <code className="text-cyan-400 font-mono">SECRET_ENCRYPTION_KEY</code> (server env only), decrypted strictly in server memory for a single upstream call, stripped from responses/errors via <code className="text-cyan-400 font-mono">redactSecretsFromString()</code>, and never returned in public listings or MCP output (only a masked last-4 hint like <code className="text-cyan-400 font-mono">...ab12</code> is stored).
            </li>
            <li>
              <strong className="text-white">Key Backup, Loss &amp; Rotation:</strong> Back up <code className="text-cyan-400 font-mono">SECRET_ENCRYPTION_KEY</code> securely offline. If <code className="text-cyan-400 font-mono">SECRET_ENCRYPTION_KEY</code> is lost, all stored provider secrets become permanently unrecoverable; if both the key and the database are leaked together, all stored provider keys can be decrypted. Automated key rotation is currently <strong className="text-amber-400">NOT DONE</strong>; manual rotation requires generating a new 32-byte key, running a server-side re-encryption pass using the old key before swapping env vars, and removing the old key after verification.
            </li>
            <li>
              <strong className="text-white">What We Collect &amp; Never Collect:</strong> We store public wallet addresses, endpoint paths, USDC amounts, nonces, and settlement IDs for replay protection. We never collect or ask for private keys, seed phrases, credit cards, or full API keys in chat, email, or public forms.
            </li>
            <li>
              <strong className="text-white">Reporting a Security Issue:</strong> Report vulnerabilities via GitHub Issues/Security Advisories at{' '}
              <a href="https://github.com/Dark-Brain07/nanoapigetway" target="_blank" rel="noreferrer" className="text-cyan-400 underline">
                Dark-Brain07/nanoapigetway
              </a>.
            </li>
          </ul>
        </section>
      </main>

      <Footer />
    </div>
  );
}
