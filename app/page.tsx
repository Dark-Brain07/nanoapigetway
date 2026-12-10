import Link from 'next/link';
import WalletConnector from '../components/WalletConnector';
import HomeWrapper from '../components/HomeWrapper';
import UsdcBalance from '../components/UsdcBalance';
import MobileMenu from '../components/MobileMenu';
import Footer from '../components/Footer';
import LiveDemoCard from '../components/LiveDemoCard';
import { API_PRICING, ARC_CHAIN_ID, ARC_ESTIMATED_GAS_USD } from '../lib/arcConfig';
import { ENDPOINT_REGISTRY } from '../lib/endpoints';

export default function Home() {
  const endpointCount = ENDPOINT_REGISTRY.length;
  const chatPrice = API_PRICING['/api/chat']?.priceUsd || '$0.0001';

  return (
    <HomeWrapper>
      <div className="min-h-screen bg-[#050608] text-slate-200 flex flex-col">
        {/* Top Navbar */}
        <header className="border-b border-slate-800/80 bg-[#050608]/95 backdrop-blur sticky top-0 z-40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
            <Link href="/" className="flex items-center gap-2.5 group shrink-0">
              <img
                src="/nanoapigateway_logo.png"
                alt="NanoAPI Gateway Logo"
                className="w-8 h-8 rounded-lg object-cover shrink-0"
              />
              <span className="font-bold text-white text-base sm:text-lg tracking-tight whitespace-nowrap">
                NanoAPI<span className="text-cyan-400">Gateway</span>
              </span>
            </Link>

            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-xs font-medium text-slate-300">
              <Link href="/dashboard" className="hover:text-white transition-colors whitespace-nowrap">
                Playground
              </Link>
              <Link href="/marketplace" className="hover:text-white transition-colors whitespace-nowrap">
                Marketplace
              </Link>
              <Link href="/pricing" className="hover:text-white transition-colors whitespace-nowrap">
                Pricing
              </Link>
              <Link href="/docs" className="hover:text-white transition-colors whitespace-nowrap">
                Docs
              </Link>
              <Link href="/status" className="hover:text-white transition-colors whitespace-nowrap">
                Status
              </Link>
            </nav>

            <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
              <Link
                href="/chat"
                className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-black bg-cyan-400 hover:bg-cyan-300 px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap"
              >
                Agentic Chat
              </Link>
              <Link
                href="/add-funds"
                className="hidden sm:inline-flex items-center text-xs font-semibold text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap"
              >
                + Deposit Gateway
              </Link>
              <UsdcBalance />
              <MobileMenu />
            </div>
          </div>
        </header>

        <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 lg:py-20 flex-1 space-y-20">
          {/* Hero */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            <div className="lg:col-span-7 space-y-6">
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white leading-[1.08]">
                Pay-per-request APIs for{' '}
                <span className="text-cyan-400">autonomous AI agents</span>.
              </h1>

              <p className="text-base sm:text-lg text-slate-400 max-w-2xl leading-relaxed">
                No monthly SaaS subscriptions, no credit card minimums, and no static API keys. Agents discover endpoints via{' '}
                <code className="text-slate-200 font-mono text-sm">x402 V2</code> or{' '}
                <code className="text-slate-200 font-mono text-sm">MCP</code> and settle sub-cent{' '}
                <span className="text-white font-semibold">USDC</span> micropayments starting at{' '}
                <span className="text-emerald-400 font-mono font-semibold">{chatPrice}</span> per call.
              </p>

              {/* Quick Metrics */}
              <div className="grid grid-cols-3 gap-4 pt-2 max-w-lg">
                <div className="p-3 rounded-xl border border-slate-800/80 bg-[#0A0D12]">
                  <div className="text-xs text-slate-400">Core Endpoints</div>
                  <div className="text-xl font-bold font-mono text-white mt-0.5">{endpointCount}</div>
                </div>
                <div className="p-3 rounded-xl border border-slate-800/80 bg-[#0A0D12]">
                  <div className="text-xs text-slate-400">Starting Price</div>
                  <div className="text-xl font-bold font-mono text-emerald-400 mt-0.5">{chatPrice}</div>
                </div>
                <div className="p-3 rounded-xl border border-slate-800/80 bg-[#0A0D12]">
                  <div className="text-xs text-slate-400">Arc Gas</div>
                  <div className="text-xl font-bold font-mono text-cyan-400 mt-0.5">{ARC_ESTIMATED_GAS_USD}</div>
                </div>
              </div>

              {/* Primary CTAs */}
              <div className="flex flex-wrap gap-3 pt-2">
                <Link
                  href="/dashboard"
                  className="px-5 py-3 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-black font-semibold text-sm transition-colors whitespace-nowrap"
                >
                  Open API Playground →
                </Link>
                <Link
                  href="/marketplace"
                  className="px-5 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white font-semibold text-sm transition-colors whitespace-nowrap"
                >
                  Browse Marketplace
                </Link>
                <Link
                  href="/docs"
                  className="px-5 py-3 rounded-xl bg-transparent hover:bg-slate-900 border border-slate-800 text-slate-300 font-medium text-sm transition-colors whitespace-nowrap"
                >
                  Read Docs
                </Link>
              </div>
            </div>

            {/* Right Column: Looping GIF matched to website cream background */}
            <div className="lg:col-span-5 flex items-center justify-center">
              <div
                className="w-full overflow-hidden bg-[#FAF6EE]"
                style={{
                  WebkitMaskImage: 'radial-gradient(ellipse 92% 90% at 50% 50%, #000 78%, transparent 100%)',
                  maskImage: 'radial-gradient(ellipse 92% 90% at 50% 50%, #000 78%, transparent 100%)',
                }}
              >
                <img
                  src="/hero_agent_mcp.webp"
                  alt="AI Agents paying USDC to NanoAPI Gateway MCP for real-time data"
                  className="w-full h-auto object-contain mix-blend-multiply select-none"
                />
              </div>
            </div>
          </section>

          {/* Interactive Wallet & Live x402 Challenge Section */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start border-t border-slate-800/80 pt-12">
            <div className="lg:col-span-5 rounded-2xl border border-slate-800 bg-[#0A0D12] p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800/80 pb-3">
                <h2 className="text-sm font-semibold text-white">Wallet Authentication</h2>
                <span className="text-[11px] font-mono text-slate-400">Arc / Multi-Chain</span>
              </div>
              <WalletConnector />
            </div>

            <div className="lg:col-span-7">
              <LiveDemoCard />
            </div>
          </section>

          {/* 3-Column Architecture */}
          <section className="grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-slate-800/80 pt-14">
            <div className="group p-6 rounded-2xl border border-slate-800 hover:border-cyan-500/50 hover:-translate-y-1 bg-[#0A0D12] space-y-4 transition-all duration-300">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-xl border border-slate-800 group-hover:border-cyan-500/40 bg-black p-2 transition-all duration-300 group-hover:scale-110">
                  <img
                    src="/usdc_logo.png"
                    alt="USDC Settlement Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="text-xs font-mono uppercase tracking-wider text-cyan-400">01 / Settlement</span>
              </div>
              <h3 className="text-lg font-semibold text-white group-hover:text-cyan-300 transition-colors">
                Native USDC on Arc Mainnet
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Transactions settle in native 6-decimal USDC on Arc Mainnet (Chain {ARC_CHAIN_ID}) with {ARC_ESTIMATED_GAS_USD} gas and sub-second finality.
              </p>
            </div>

            <div className="group p-6 rounded-2xl border border-slate-800 hover:border-cyan-500/50 hover:-translate-y-1 bg-[#0A0D12] space-y-4 transition-all duration-300">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-xl border border-slate-800 group-hover:border-cyan-500/40 bg-black p-2 transition-all duration-300 group-hover:scale-110">
                  <img
                    src="/x402_logo.png"
                    alt="x402 Protocol Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="text-xs font-mono uppercase tracking-wider text-cyan-400">02 / Protocol</span>
              </div>
              <h3 className="text-lg font-semibold text-white group-hover:text-cyan-300 transition-colors">
                x402 V2 &amp; MCP Ready
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Every endpoint returns standard HTTP 402 payment requirements and exposes a typed MCP tool at{' '}
                <code className="text-slate-200 font-mono text-xs">/api/mcp</code> for Claude, Cursor, and Gemini.
              </p>
            </div>

            <div className="group p-6 rounded-2xl border border-slate-800 hover:border-cyan-500/50 hover:-translate-y-1 bg-[#0A0D12] space-y-4 transition-all duration-300">
              <div className="flex items-center justify-between">
                <div className="w-12 h-12 rounded-xl border border-slate-800 group-hover:border-cyan-500/40 bg-black p-2 transition-all duration-300 group-hover:scale-110">
                  <img
                    src="/gateway_unified_logo.png"
                    alt="Unified Gateway Balance Logo"
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="text-xs font-mono uppercase tracking-wider text-cyan-400">03 / Liquidity</span>
              </div>
              <h3 className="text-lg font-semibold text-white group-hover:text-cyan-300 transition-colors">
                Circle Gateway Unified Balance
              </h3>
              <p className="text-sm text-slate-400 leading-relaxed">
                Deposit USDC once across Arc, Base, Ethereum, Polygon, Arbitrum, or Avalanche and sign gasless EIP-712 authorizations per call.
              </p>
            </div>
          </section>
        </main>

        <Footer />
      </div>
    </HomeWrapper>
  );
}
