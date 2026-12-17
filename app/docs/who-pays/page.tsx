import Link from 'next/link';
import Footer from '@/components/Footer';
import MobileMenu from '@/components/MobileMenu';
import { MARKETPLACE_PLATFORM_FEE_PERCENT } from '@/lib/marketplaceConfig';

export default function WhoPaysPage() {
  return (
    <div className="min-h-screen bg-black text-slate-200 flex flex-col">
      <header className="border-b border-slate-800/80 bg-black/90 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 sm:gap-3 shrink-0">
            <img src="/nanoapigateway_logo.png" alt="NanoAPI Gateway Logo" className="w-8 h-8 rounded-lg object-cover shrink-0" />
            <span className="font-bold text-white text-base sm:text-lg tracking-tight whitespace-nowrap">
              NanoAPI<span className="text-cyan-400">Gateway</span>
            </span>
          </Link>
          <div className="flex items-center gap-3">
            <Link href="/docs" className="hidden sm:inline-flex px-3 py-1.5 text-xs font-semibold text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg">
              ← Back to Docs
            </Link>
            <Link href="/dashboard" className="hidden sm:inline-flex px-3 py-1.5 text-xs font-bold text-black bg-cyan-400 hover:bg-cyan-300 rounded-lg">
              Playground
            </Link>
            <MobileMenu />
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 flex-1 space-y-10">
        <div className="space-y-3">
          <p className="text-xs font-mono uppercase tracking-widest text-cyan-400">Payment Model</p>
          <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
            Who Pays, and How It Works
          </h1>
          <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
            AI agents do not own money on their own. Here is the exact payment responsibility model enforced by NanoAPI Gateway.
          </p>
        </div>

        {/* Visual Flow Diagram */}
        <section className="p-5 rounded-2xl border border-slate-800 bg-slate-950/70 space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-cyan-400">End-to-End Flow</h2>
          <pre className="p-4 rounded-xl bg-black border border-slate-800 overflow-x-auto text-xs font-mono text-slate-200 leading-relaxed">
{`Human / Operator funds Arc wallet with USDC (or Circle Gateway Unified Balance)
   │
   ▼
Agent uses wallet (with operator-defined spending allowance)
   │
   ├──► 1. Agent calls API (/api/weather, /api/token-intel, /api/mcp, etc.)
   ◄──  2. Gateway returns HTTP 402 with exact USDC price & payTo
   │
   ├──► 3. Agent signs EIP-712 TransferWithAuthorization (or sends Arc USDC tx)
   │       Gateway verifies signature & settles via Circle Gateway (Domain 26)
   ◄──  4. Gateway returns real-time data + settlement receipt
   │
   └──► 5. (Marketplace) Provider receives net USDC (${100 - MARKETPLACE_PLATFORM_FEE_PERCENT}%) — ${MARKETPLACE_PLATFORM_FEE_PERCENT}% platform fee`}
          </pre>
        </section>

        <section className="space-y-4 text-sm text-slate-300 leading-relaxed">
          <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/60 space-y-2">
            <h2 className="text-lg font-bold text-white">1. The Human / Operator Pays Through the Agent&apos;s Wallet</h2>
            <p>
              An AI agent does not have its own bank account or personal USDC. The person or company running the agent funds a Web3 wallet with USDC on Arc Mainnet (or Circle Gateway Unified Balance) and grants the agent an allowance to sign x402 payments.
            </p>
          </div>

          <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/60 space-y-2">
            <h2 className="text-lg font-bold text-white">2. The Agent&apos;s Wallet Is the Account</h2>
            <p>
              There is no email signup, no password, and no static API key. The connected wallet address is the payer identity. NanoAPI Gateway verifies every EIP-712 signature or on-chain transaction server-side and settles via Circle Gateway before returning any data.
            </p>
          </div>

          <div className="p-5 rounded-xl border border-amber-800/50 bg-amber-950/30 space-y-2">
            <h2 className="text-lg font-bold text-white">3. Standard Chat Assistants Cannot Pay by Themselves</h2>
            <p>
              Chat assistants without a funded wallet (such as Claude, Gemini, or Muse in a standard chat window) have no crypto wallet, no USDC, and no private key. They can read <code className="font-mono text-cyan-400">/llms.txt</code>, <code className="font-mono text-cyan-400">get_pricing</code>, and <code className="font-mono text-cyan-400">get_status</code>, and show you the exact x402 request—but they cannot complete a paid call unless you connect a funded Arc wallet or pass a signed <code className="font-mono text-cyan-400">x402Payment</code> payload.
            </p>
          </div>

          <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/60 space-y-2">
            <h2 className="text-lg font-bold text-white">4. Autonomous Agents Pay Automatically</h2>
            <p>
              Agents configured with a funded wallet (for example Coinbase AgentKit, ElizaOS, LangChain with a wallet tool, or custom scripts) call an endpoint or MCP tool, receive HTTP 402, sign the EIP-712 authorization within their allowance, and receive the live response with no human click per call.
            </p>
          </div>

          <div className="p-5 rounded-xl border border-slate-800 bg-slate-950/60 space-y-2">
            <h2 className="text-lg font-bold text-white">5. Marketplace Approval &amp; Provider Payouts</h2>
            <p>
              New community listings on <Link href="/marketplace" className="text-cyan-400 underline">/marketplace</Link> start in <code className="font-mono text-cyan-400">pending_approval</code> by default (<code className="font-mono text-cyan-400">MARKETPLACE_REQUIRE_APPROVAL=true</code>) until approved by the operator. When a consumer pays for a live listing, the gateway deducts the {MARKETPLACE_PLATFORM_FEE_PERCENT}% platform fee and records the net {100 - MARKETPLACE_PLATFORM_FEE_PERCENT}% payout in the ledger; payouts remain queued (<code className="font-mono text-cyan-400">pending</code> / <code className="font-mono text-cyan-400">manual_review</code>) until the operator configures a low-balance payout hot wallet.
            </p>
          </div>
        </section>
      </main>

      <Footer />
    </div>
  );
}
