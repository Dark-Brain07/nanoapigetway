'use client';
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import Footer from '@/components/Footer';
import MobileMenu from '@/components/MobileMenu';
import WalletConnector from '@/components/WalletConnector';
import MarketplaceListingCard, { MarketplacePublicListing } from '@/components/MarketplaceListingCard';
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_PLATFORM_FEE_PERCENT,
} from '@/lib/marketplaceConfig';

export default function MarketplacePage() {
  const [listings, setListings] = useState<MarketplacePublicListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [maxPrice, setMaxPrice] = useState('');
  const [reportMsg, setReportMsg] = useState<string | null>(null);

  const loadListings = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (category !== 'All') qs.set('category', category);
      if (search.trim()) qs.set('search', search.trim());
      if (maxPrice) qs.set('maxPrice', maxPrice);
      const res = await fetch(`/api/marketplace/listings?${qs.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      setListings(data.listings || []);
    } catch {
      setListings([]);
    } finally {
      setLoading(false);
    }
  }, [category, search, maxPrice]);

  useEffect(() => {
    loadListings();
  }, [loadListings]);

  const handleReport = async (id: string) => {
    try {
      const res = await fetch('/api/marketplace/listings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, action: 'report' }),
      });
      if (res.ok) {
        setReportMsg('Listing flagged for review. Thank you.');
        loadListings();
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="min-h-screen bg-[#050608] text-slate-200 flex flex-col">
      <header className="border-b border-slate-800/80 bg-[#050608]/95 backdrop-blur sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <img src="/nanoapigateway_logo.png" alt="NanoAPI Gateway" className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg object-cover shrink-0" />
            <span className="font-bold text-white text-sm sm:text-lg tracking-tight whitespace-nowrap truncate">
              NanoAPI<span className="text-cyan-400">Gateway</span>
            </span>
          </Link>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link
              href="/provider"
              className="hidden sm:inline-flex px-3.5 py-1.5 text-xs font-semibold text-cyan-300 bg-cyan-950/50 hover:bg-cyan-900/60 border border-cyan-800/60 rounded-lg transition-colors whitespace-nowrap"
            >
              Provider Console
            </Link>
            <Link
              href="/dashboard"
              className="hidden sm:inline-flex px-3.5 py-1.5 text-xs font-semibold text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Core APIs
            </Link>
            <WalletConnector variant="navbar" />
            <MobileMenu />
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 flex-1 space-y-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-800/80 pb-6">
          <div>
            <p className="text-xs font-mono uppercase tracking-widest text-cyan-400 mb-2">
              Open Agentic API Marketplace
            </p>
            <h1 className="text-3xl sm:text-4xl font-bold text-white tracking-tight">
              Discover Community &amp; Provider APIs
            </h1>
            <p className="text-sm text-slate-400 mt-2 max-w-2xl">
              Every API below is proxied through NanoAPI Gateway with x402 V2 USDC settlement on Arc Mainnet. Upstream URLs and provider secrets are never exposed. Platform fee: {MARKETPLACE_PLATFORM_FEE_PERCENT}% (paid by provider out of call revenue).
            </p>
          </div>
          <Link
            href="/provider"
            className="px-4 py-2.5 text-sm font-semibold text-black bg-cyan-400 hover:bg-cyan-300 rounded-xl transition-colors whitespace-nowrap self-start md:self-auto"
          >
            + List Your API
          </Link>
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label htmlFor="mp-search" className="block text-xs font-medium text-slate-400 mb-1.5">
              Search APIs
            </label>
            <input
              id="mp-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, description, or tag..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
            />
          </div>
          <div>
            <label htmlFor="mp-category" className="block text-xs font-medium text-slate-400 mb-1.5">
              Category
            </label>
            <select
              id="mp-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
            >
              <option value="All">All Categories</option>
              {MARKETPLACE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="mp-price" className="block text-xs font-medium text-slate-400 mb-1.5">
              Max Price (USDC)
            </label>
            <input
              id="mp-price"
              type="number"
              step="0.001"
              min="0.001"
              max="0.05"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="e.g. 0.01"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {reportMsg && (
          <div className="p-3 rounded-xl border border-amber-800/60 bg-amber-950/30 text-amber-200 text-xs flex justify-between items-center">
            <span>{reportMsg}</span>
            <button type="button" onClick={() => setReportMsg(null)} className="text-amber-400 hover:text-white">
              Dismiss
            </button>
          </div>
        )}

        {/* Listings Grid */}
        {loading ? (
          <div className="text-sm text-slate-400 py-12 text-center">Loading marketplace listings...</div>
        ) : listings.length === 0 ? (
          <div className="p-10 rounded-2xl border border-slate-800 bg-slate-950/60 text-center space-y-3">
            <h2 className="text-lg font-semibold text-white">No community listings published yet</h2>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Be the first provider to list an API on NanoAPI Gateway, or explore the built-in core endpoints in the Dashboard.
            </p>
            <div className="flex justify-center gap-3 pt-2">
              <Link href="/provider" className="px-4 py-2 text-xs font-semibold text-black bg-cyan-400 hover:bg-cyan-300 rounded-lg">
                List an API
              </Link>
              <Link href="/dashboard" className="px-4 py-2 text-xs font-semibold text-slate-200 bg-slate-900 border border-slate-700 rounded-lg">
                Core Gateway APIs
              </Link>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {listings.map((item) => (
              <MarketplaceListingCard
                key={item.id}
                item={item}
                onPaymentSettled={loadListings}
                onReport={handleReport}
              />
            ))}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
