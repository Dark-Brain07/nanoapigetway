import Link from 'next/link';
import Footer from '@/components/Footer';

export default function TermsPage() {
  return (
    <div className="min-h-screen bg-black text-slate-200 flex flex-col">
      <header className="border-b border-slate-800/80 bg-black/90">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="font-bold text-white text-lg tracking-tight">
            NanoAPI<span className="text-cyan-400">Gateway</span>
          </Link>
          <Link href="/dashboard" className="text-xs font-semibold text-cyan-400 hover:text-cyan-300">
            ← Back to Dashboard
          </Link>
        </div>
      </header>

      <main className="max-w-4xl mx-auto w-full px-4 sm:px-6 py-12 flex-1 space-y-6 text-sm leading-relaxed text-slate-300">
        <h1 className="text-3xl font-black text-white">Terms of Use</h1>
        <p className="text-xs font-mono text-slate-500">Effective Date: 2026-12-09</p>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-white">1. Finality of USDC Payments</h2>
          <p>
            All API calls paid via Arc Mainnet (`direct-arc`) or Circle Gateway Unified Balance (`exact` / x402 V2) are settled in USDC and are final and non-reversible once settled.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-white">2. Service Availability</h2>
          <p>
            NanoAPI Gateway provides real-time access to third-party data and AI providers on an &ldquo;as-is&rdquo; basis. If an upstream provider is unavailable, the gateway returns an honest HTTP 502/503 error.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-white">3. Acceptable Use</h2>
          <p>
            You agree not to abuse rate limits, attempt payment replay attacks, probe internal infrastructure, or use the gateway for unlawful activity.
          </p>
        </section>
      </main>

      <Footer />
    </div>
  );
}
