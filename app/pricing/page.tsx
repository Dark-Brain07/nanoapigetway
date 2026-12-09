import Link from 'next/link';
import Footer from '@/components/Footer';
import MobileMenu from '@/components/MobileMenu';
import { API_PRICING, ARC_CHAIN_ID, ARC_ESTIMATED_GAS_USD, CIRCLE_GATEWAY_DOMAIN } from '@/lib/arcConfig';

const ENDPOINT_META: Record<string, { method: string; params: string }> = {
  '/api/weather': { method: 'GET', params: 'city (string)' },
  '/api/crypto': { method: 'GET', params: 'ids (comma-separated)' },
  '/api/crypto-price': { method: 'GET', params: 'ids (comma-separated)' },
  '/api/news': { method: 'GET', params: 'category (string)' },
  '/api/ai-summary': { method: 'POST / GET', params: 'text (string, required)' },
  '/api/translate': { method: 'POST / GET', params: 'text (required), targetLang' },
  '/api/token-info': { method: 'GET', params: 'contractAddress (0x...)' },
  '/api/chat': { method: 'POST', params: 'message (string), history (array)' },
};

export default function PricingPage() {
  const entries = Object.entries(API_PRICING);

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
            <Link href="/dashboard" className="hidden sm:inline-flex px-3 py-1.5 text-xs font-bold text-black bg-yellow-400 hover:bg-yellow-300 rounded-lg transition-colors">
              Dashboard
            </Link>
            <Link href="/add-funds" className="hidden sm:inline-flex px-3 py-1.5 text-xs font-bold text-slate-900 bg-cyan-400 hover:bg-cyan-300 rounded-lg transition-colors">
              + Deposit Gateway
            </Link>
            <MobileMenu />
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 flex-1">
        <div className="mb-8">
          <p className="text-xs font-mono uppercase tracking-widest text-cyan-400 mb-2">
            Authoritative Server-Side Pricing
          </p>
          <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
            Pay-Per-Request Pricing
          </h1>
          <p className="text-slate-400 mt-3 text-sm sm:text-base max-w-2xl">
            Every price below is enforced server-side in USDC (6 decimals) on Arc Mainnet (Chain ID {ARC_CHAIN_ID}, Circle Gateway Domain {CIRCLE_GATEWAY_DOMAIN}). Estimated Arc gas: <span className="text-emerald-400 font-mono">{ARC_ESTIMATED_GAS_USD}</span> (or $0 gas via Circle Gateway Unified Balance).
          </p>
        </div>

        <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/60">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-900/90 text-slate-300 border-b border-slate-800 text-xs uppercase tracking-wider">
              <tr>
                <th className="py-3.5 px-4">Endpoint</th>
                <th className="py-3.5 px-4">Method</th>
                <th className="py-3.5 px-4">Parameters</th>
                <th className="py-3.5 px-4">Price (USDC)</th>
                <th className="py-3.5 px-4">Atomic Units</th>
                <th className="py-3.5 px-4">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {entries.map(([path, info]) => {
                const meta = ENDPOINT_META[path] || { method: 'GET', params: '—' };
                return (
                  <tr key={path} className="hover:bg-slate-900/40 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-cyan-400 whitespace-nowrap">{path}</td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-300 whitespace-nowrap">{meta.method}</td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-400">{meta.params}</td>
                    <td className="py-3.5 px-4 font-mono font-bold text-emerald-400 whitespace-nowrap">{info.priceUsd}</td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-400">{info.atomicAmount}</td>
                    <td className="py-3.5 px-4 text-slate-300">{info.description}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/dashboard" className="px-4 py-2.5 text-sm font-bold text-black bg-yellow-400 hover:bg-yellow-300 rounded-xl transition-colors">
            Test Endpoints in Dashboard →
          </Link>
          <Link href="/status" className="px-4 py-2.5 text-sm font-semibold text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-xl transition-colors">
            Check Live System Status
          </Link>
        </div>
      </main>

      <Footer />
    </div>
  );
}
