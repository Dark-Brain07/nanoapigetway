import Link from 'next/link';
import Footer from '@/components/Footer';

export default function PrivacyPage() {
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
        <h1 className="text-3xl font-black text-white">Privacy Policy</h1>
        <p className="text-xs font-mono text-slate-500">Effective Date: 2026-12-09</p>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-white">1. Wallet-Only Authentication</h2>
          <p>
            NanoAPI Gateway does not require email addresses, passwords, or credit cards. Authentication and API payments occur strictly via Web3 wallet addresses and cryptographic x402 signatures.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-white">2. Data We Record</h2>
          <p>
            To prevent payment replay attacks and display settlement history, the gateway stores public payment metadata: payer wallet address, seller address, endpoint path, USDC amount, nonce, settlement ID, transaction hash, and timestamp.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-white">3. What We Never Collect or Sell</h2>
          <p>
            We never ask for or store private keys, seed phrases, or credit card numbers. We do not sell personal data or payment logs to third parties.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-lg font-bold text-white">4. Upstream API Providers</h2>
          <p>
            When you call a paid endpoint (e.g. weather, translation, AI summary), your query parameters are forwarded to the respective upstream provider solely to fulfill that request.
          </p>
        </section>
      </main>

      <Footer />
    </div>
  );
}
