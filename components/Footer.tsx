import Link from 'next/link';

export default function Footer() {
  return (
    <footer className="border-t border-slate-800/80 bg-black/95 mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-200">NanoAPI Gateway</span>
          <span className="text-slate-600">•</span>
          <span>© 2026 NanoAPI Gateway</span>
        </div>

        <nav aria-label="Footer navigation" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
          <Link href="/marketplace" className="hover:text-cyan-400 transition-colors">
            Marketplace
          </Link>
          <Link href="/provider" className="hover:text-cyan-400 transition-colors">
            Providers
          </Link>
          <Link href="/docs" className="hover:text-cyan-400 transition-colors">
            Docs
          </Link>
          <Link href="/pricing" className="hover:text-cyan-400 transition-colors">
            Pricing
          </Link>
          <Link href="/status" className="hover:text-cyan-400 transition-colors">
            Status
          </Link>
          <Link href="/dashboard" className="hover:text-cyan-400 transition-colors">
            Dashboard
          </Link>
          <Link href="/privacy" className="hover:text-cyan-400 transition-colors">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-cyan-400 transition-colors">
            Terms
          </Link>
          <a
            href="https://github.com/Dark-Brain07/nanoapigetway"
            target="_blank"
            rel="noreferrer"
            className="hover:text-cyan-400 transition-colors"
          >
            GitHub
          </a>
          <a
            href="https://x.com/buildonarc"
            target="_blank"
            rel="noreferrer"
            className="hover:text-cyan-400 transition-colors"
          >
            Contact / X
          </a>
        </nav>
      </div>
    </footer>
  );
}
