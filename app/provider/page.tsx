'use client';
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import { useAccount, useSignMessage } from 'wagmi';
import Footer from '@/components/Footer';
import MobileMenu from '@/components/MobileMenu';
import WalletConnector from '@/components/WalletConnector';
import { buildProviderAccessMessage, PROVIDER_AUTH_TTL_MS } from '@/lib/providerAuth';
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_PLATFORM_FEE_PERCENT,
  MAX_LISTING_PRICE_USDC,
  MIN_LISTING_PRICE_USDC,
} from '@/lib/marketplaceConfig';

interface ProviderListing {
  id: string;
  name: string;
  description: string;
  category: string;
  method: 'GET' | 'POST';
  proxyPath: string;
  priceUsdc: number;
  priceUsd: string;
  status: 'live' | 'paused' | 'flagged' | 'rejected';
  callsSold: number;
  successRate: number | null;
  avgLatencyMs: number | null;
  revenueGrossUsdc: number;
  providerEarnedUsdc: number;
  hasSecret: boolean;
  secretLast4: string | null;
}

interface PayoutItem {
  id: string;
  listingName: string;
  consumerWallet: string;
  grossUsdc: number;
  platformFeeUsdc: number;
  netProviderUsdc: number;
  settlementId: string;
  transactionHash?: string | null;
  createdAt: string;
}

export default function ProviderDashboardPage() {
  const { address, isConnected } = useAccount();
  const { signMessageAsync } = useSignMessage();

  const [listings, setListings] = useState<ProviderListing[]>([]);
  const [payouts, setPayouts] = useState<PayoutItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [providerAuthUnlocked, setProviderAuthUnlocked] = useState(false);

  // Create form state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(MARKETPLACE_CATEGORIES[0]);
  const [tags, setTags] = useState('');
  const [upstreamUrl, setUpstreamUrl] = useState('');
  const [healthCheckUrl, setHealthCheckUrl] = useState('');
  const [method, setMethod] = useState<'GET' | 'POST'>('GET');
  const [pathSlug, setPathSlug] = useState('');
  const [priceUsdc, setPriceUsdc] = useState('0.002');
  const [upstreamSecret, setUpstreamSecret] = useState('');
  const [secretHeaderName, setSecretHeaderName] = useState('Authorization');
  const [ownsRightToResell, setOwnsRightToResell] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [rotateKeyId, setRotateKeyId] = useState<string | null>(null);
  const [rotateKeyVal, setRotateKeyVal] = useState('');

  const getCachedAuthHeaders = useCallback((wallet: string): Record<string, string> | null => {
    try {
      const raw = sessionStorage.getItem(`nanoapi_prov_auth_${wallet.toLowerCase()}`);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Date.now() - Number(parsed.timestamp) > PROVIDER_AUTH_TTL_MS - 15_000) return null;
      return {
        'x-provider-wallet': wallet,
        'x-provider-timestamp': String(parsed.timestamp),
        'x-provider-nonce': String(parsed.nonce),
        'x-provider-signature': String(parsed.signature),
      };
    } catch {
      return null;
    }
  }, []);

  const loadProviderData = useCallback(async () => {
    if (!address) {
      setListings([]);
      setPayouts([]);
      setProviderAuthUnlocked(false);
      return;
    }
    setLoading(true);
    try {
      const authHeaders = getCachedAuthHeaders(address);
      setProviderAuthUnlocked(Boolean(authHeaders));
      const [lRes, pRes] = await Promise.all([
        fetch(`/api/marketplace/listings?providerWallet=${address}`, {
          cache: 'no-store',
          headers: authHeaders || undefined,
        }),
        fetch(`/api/marketplace/payouts?providerWallet=${address}`, { cache: 'no-store' }),
      ]);
      const lJson = await lRes.json();
      const pJson = await pRes.json();
      setListings(lJson.listings || []);
      setPayouts(pJson.payouts || []);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [address, getCachedAuthHeaders]);

  const handleUnlockPendingListings = async () => {
    if (!address) return;
    try {
      const timestamp = Date.now().toString();
      const nonce = Math.random().toString(36).slice(2, 12);
      const message = buildProviderAccessMessage(address, timestamp, nonce);
      const signature = await signMessageAsync({ message });
      sessionStorage.setItem(
        `nanoapi_prov_auth_${address.toLowerCase()}`,
        JSON.stringify({ timestamp, nonce, signature })
      );
      await loadProviderData();
    } catch {
      // user rejected signature
    }
  };

  useEffect(() => {
    loadProviderData();
  }, [loadProviderData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!address) return;
    setSubmitting(true);
    setFormMsg(null);

    try {
      const res = await fetch('/api/marketplace/listings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          providerWallet: address,
          name,
          description,
          category,
          tags,
          upstreamUrl,
          healthCheckUrl,
          method,
          pathSlug,
          priceUsdc: Number(priceUsdc),
          upstreamSecret,
          secretHeaderName,
          ownsRightToResell,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFormMsg({ type: 'err', text: json.error || 'Failed to publish listing' });
      } else {
        setFormMsg({
          type: 'ok',
          text: `Listing live at ${json.listing.proxyPath} (Health check HTTP ${json.validationStatus})`,
        });
        setName('');
        setDescription('');
        setUpstreamUrl('');
        setHealthCheckUrl('');
        setPathSlug('');
        setUpstreamSecret('');
        setOwnsRightToResell(false);
        loadProviderData();
      }
    } catch (err: any) {
      setFormMsg({ type: 'err', text: err?.message || 'Network error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePause = async (item: ProviderListing) => {
    if (!address) return;
    const action = item.status === 'live' ? 'pause' : 'resume';
    await fetch('/api/marketplace/listings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, providerWallet: address, action }),
    });
    loadProviderData();
  };

  const handleDelete = async (id: string) => {
    if (!address) return;
    await fetch(`/api/marketplace/listings?id=${id}&providerWallet=${address}`, {
      method: 'DELETE',
    });
    loadProviderData();
  };

  const handleRotateSecret = async (id: string) => {
    if (!address || !rotateKeyVal.trim()) return;
    await fetch('/api/marketplace/listings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, providerWallet: address, newSecret: rotateKeyVal.trim() }),
    });
    setRotateKeyId(null);
    setRotateKeyVal('');
    loadProviderData();
  };

  const totalCallsSold = listings.reduce((s, l) => s + l.callsSold, 0);
  const totalEarned = listings.reduce((s, l) => s + l.providerEarnedUsdc, 0);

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
              href="/marketplace"
              className="hidden sm:inline-flex px-3.5 py-1.5 text-xs font-semibold text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              Public Marketplace
            </Link>
            <WalletConnector variant="navbar" />
            <MobileMenu />
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-10 flex-1 space-y-10">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-cyan-400 mb-1">
            Provider Console
          </p>
          <h1 className="text-3xl font-bold text-white tracking-tight">
            Monetize Your APIs with x402 USDC
          </h1>
          <p className="text-sm text-slate-400 mt-2 max-w-2xl">
            Connect your Arc Mainnet wallet to list an API. Your upstream URL and secret are encrypted server-side and never exposed to consumers. Platform fee: {MARKETPLACE_PLATFORM_FEE_PERCENT}% per paid call.
          </p>
        </div>

        {!isConnected || !address ? (
          <div className="p-8 rounded-2xl border border-slate-800 bg-slate-950/70 max-w-md space-y-4">
            <h2 className="text-lg font-bold text-white">Connect Your Payout Wallet</h2>
            <p className="text-xs text-slate-400">
              Your Arc wallet is your provider identity and instant USDC payout address.
            </p>
            <WalletConnector />
          </div>
        ) : (
          <>
            {/* Summary Stats */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/70">
                <div className="text-xs text-slate-400">Active / Total Listings</div>
                <div className="text-2xl font-bold font-mono text-white mt-1">
                  {listings.filter((l) => l.status === 'live').length} / {listings.length}
                </div>
              </div>
              <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/70">
                <div className="text-xs text-slate-400">Total Calls Sold</div>
                <div className="text-2xl font-bold font-mono text-cyan-400 mt-1">{totalCallsSold}</div>
              </div>
              <div className="p-4 rounded-xl border border-slate-800 bg-slate-950/70">
                <div className="text-xs text-slate-400">Net Provider Earnings (90%)</div>
                <div className="text-2xl font-bold font-mono text-emerald-400 mt-1">
                  ${totalEarned.toFixed(4)} USDC
                </div>
              </div>
            </div>

            {/* Create Listing Form */}
            <section className="p-6 rounded-2xl border border-slate-800 bg-slate-950/80 space-y-5">
              <h2 className="text-xl font-bold text-white">Publish a New API Listing</h2>
              {formMsg && (
                <div
                  className={`p-3 rounded-xl text-xs border ${
                    formMsg.type === 'ok'
                      ? 'bg-emerald-950/40 border-emerald-800 text-emerald-300'
                      : 'bg-red-950/40 border-red-800 text-red-300'
                  }`}
                >
                  {formMsg.text}
                </div>
              )}
              <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="p-name" className="block text-xs font-medium text-slate-300 mb-1">
                    API Name *
                  </label>
                  <input
                    id="p-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Sentiment Signal API"
                    className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label htmlFor="p-slug" className="block text-xs font-medium text-slate-300 mb-1">
                    Endpoint Slug * (lowercase, no spaces)
                  </label>
                  <input
                    id="p-slug"
                    required
                    value={pathSlug}
                    onChange={(e) => setPathSlug(e.target.value)}
                    placeholder="e.g. sentiment-signal"
                    className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-sm font-mono text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="p-desc" className="block text-xs font-medium text-slate-300 mb-1">
                    Description *
                  </label>
                  <input
                    id="p-desc"
                    required
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Concise description of what this API returns"
                    className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label htmlFor="p-cat" className="block text-xs font-medium text-slate-300 mb-1">
                    Category
                  </label>
                  <select
                    id="p-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
                  >
                    {MARKETPLACE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="p-method" className="block text-xs font-medium text-slate-300 mb-1">
                      Method
                    </label>
                    <select
                      id="p-method"
                      value={method}
                      onChange={(e) => setMethod(e.target.value as 'GET' | 'POST')}
                      className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
                    >
                      <option value="GET">GET</option>
                      <option value="POST">POST</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="p-price" className="block text-xs font-medium text-slate-300 mb-1">
                      Price (USDC: ${MIN_LISTING_PRICE_USDC}–${MAX_LISTING_PRICE_USDC})
                    </label>
                    <input
                      id="p-price"
                      type="number"
                      step="0.001"
                      min={MIN_LISTING_PRICE_USDC}
                      max={MAX_LISTING_PRICE_USDC}
                      required
                      value={priceUsdc}
                      onChange={(e) => setPriceUsdc(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-sm font-mono text-white focus:outline-none focus:border-cyan-500"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="p-upstream" className="block text-xs font-medium text-slate-300 mb-1">
                    Private Upstream URL * (never shown publicly)
                  </label>
                  <input
                    id="p-upstream"
                    type="url"
                    required
                    value={upstreamUrl}
                    onChange={(e) => setUpstreamUrl(e.target.value)}
                    placeholder="https://api.yourdomain.com/v1/endpoint"
                    className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-sm font-mono text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label htmlFor="p-health" className="block text-xs font-medium text-slate-300 mb-1">
                    Health Check URL (optional, defaults to Upstream URL)
                  </label>
                  <input
                    id="p-health"
                    type="url"
                    value={healthCheckUrl}
                    onChange={(e) => setHealthCheckUrl(e.target.value)}
                    placeholder="https://api.yourdomain.com/health"
                    className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-sm font-mono text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label htmlFor="p-secret" className="block text-xs font-medium text-slate-300 mb-1">
                    Upstream API Key / Secret (optional, AES-256 encrypted)
                  </label>
                  <input
                    id="p-secret"
                    type="password"
                    value={upstreamSecret}
                    onChange={(e) => setUpstreamSecret(e.target.value)}
                    placeholder="Injected server-side only"
                    className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-sm font-mono text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div>
                  <label htmlFor="p-header" className="block text-xs font-medium text-slate-300 mb-1">
                    Secret Header Name
                  </label>
                  <input
                    id="p-header"
                    value={secretHeaderName}
                    onChange={(e) => setSecretHeaderName(e.target.value)}
                    placeholder="Authorization or X-API-Key"
                    className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-sm font-mono text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div className="md:col-span-2">
                  <label htmlFor="p-tags" className="block text-xs font-medium text-slate-300 mb-1">
                    Tags (comma-separated)
                  </label>
                  <input
                    id="p-tags"
                    value={tags}
                    onChange={(e) => setTags(e.target.value)}
                    placeholder="defi, ai, real-time"
                    className="w-full px-3 py-2 rounded-lg bg-black border border-slate-800 text-sm text-white focus:outline-none focus:border-cyan-500"
                  />
                </div>
                <div className="md:col-span-2 flex items-start gap-2.5 pt-1">
                  <input
                    id="p-own"
                    type="checkbox"
                    checked={ownsRightToResell}
                    onChange={(e) => setOwnsRightToResell(e.target.checked)}
                    className="mt-1 rounded border-slate-700 bg-black"
                  />
                  <label htmlFor="p-own" className="text-xs text-slate-300 leading-relaxed">
                    I confirm that I own this API or have the legal right to resell access to it, it does not serve illegal or scraped data, and I agree to the {MARKETPLACE_PLATFORM_FEE_PERCENT}% platform fee.
                  </label>
                </div>
                <div className="md:col-span-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-5 py-2.5 text-sm font-semibold text-black bg-cyan-400 hover:bg-cyan-300 rounded-xl transition-colors disabled:opacity-50"
                  >
                    {submitting ? 'Validating Upstream & Publishing...' : 'Validate & Publish Listing'}
                  </button>
                </div>
              </form>
            </section>

            {/* My Listings */}
            <section className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-xl font-bold text-white">My Listings</h2>
                {!providerAuthUnlocked && (
                  <button
                    type="button"
                    onClick={handleUnlockPendingListings}
                    className="px-3.5 py-1.5 text-xs font-semibold rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 hover:bg-amber-500/25 transition-colors"
                  >
                    Sign to View Pending &amp; Paused Listings
                  </button>
                )}
              </div>
              {loading ? (
                <div className="text-sm text-slate-400">Loading your listings...</div>
              ) : listings.length === 0 ? (
                <div className="text-sm text-slate-500">You have not published any API listings yet.</div>
              ) : (
                <div className="space-y-4">
                  {listings.map((item) => (
                    <div key={item.id} className="p-4 rounded-xl border border-slate-800 bg-slate-950/70 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-white">{item.name}</span>
                            <span
                              className={`px-2 py-0.5 text-[11px] font-mono rounded-full ${
                                item.status === 'live'
                                  ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                                  : 'bg-amber-950 text-amber-300 border border-amber-800'
                              }`}
                            >
                              {item.status}
                            </span>
                          </div>
                          <div className="font-mono text-xs text-cyan-400 mt-0.5">{item.proxyPath}</div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="font-mono text-emerald-400 font-bold">{item.priceUsd}</span>
                          {item.hasSecret && (
                            <span className="font-mono text-slate-400 bg-slate-900 px-2 py-0.5 rounded border border-slate-800">
                              Key: {item.secretLast4 || '••••'}
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleTogglePause(item)}
                            className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
                          >
                            {item.status === 'live' ? 'Pause' : 'Resume'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setRotateKeyId(rotateKeyId === item.id ? null : item.id)}
                            className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200"
                          >
                            Rotate Key
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            className="px-2.5 py-1 rounded bg-red-950/50 hover:bg-red-900/60 border border-red-800/60 text-red-300"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      {rotateKeyId === item.id && (
                        <div className="flex gap-2 pt-2">
                          <input
                            type="password"
                            value={rotateKeyVal}
                            onChange={(e) => setRotateKeyVal(e.target.value)}
                            placeholder="New upstream secret"
                            className="flex-1 px-3 py-1.5 rounded-lg bg-black border border-slate-800 text-xs font-mono text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleRotateSecret(item.id)}
                            className="px-3 py-1.5 rounded-lg bg-cyan-400 text-black text-xs font-semibold"
                          >
                            Save Key
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Payout History */}
            <section className="space-y-4">
              <h2 className="text-xl font-bold text-white">Payout History</h2>
              {payouts.length === 0 ? (
                <div className="text-sm text-slate-500">No payouts recorded yet.</div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900 text-slate-400 uppercase border-b border-slate-800">
                      <tr>
                        <th className="py-3 px-4">Listing</th>
                        <th className="py-3 px-4">Gross</th>
                        <th className="py-3 px-4">Fee ({MARKETPLACE_PLATFORM_FEE_PERCENT}%)</th>
                        <th className="py-3 px-4">Net Payout</th>
                        <th className="py-3 px-4">Settlement ID</th>
                        <th className="py-3 px-4">Time</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {payouts.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 px-4 text-white font-medium">{p.listingName}</td>
                          <td className="py-3 px-4 font-mono">${p.grossUsdc}</td>
                          <td className="py-3 px-4 font-mono text-slate-400">${p.platformFeeUsdc}</td>
                          <td className="py-3 px-4 font-mono text-emerald-400 font-bold">${p.netProviderUsdc}</td>
                          <td className="py-3 px-4 font-mono text-cyan-400">{p.settlementId}</td>
                          <td className="py-3 px-4 text-slate-400">{new Date(p.createdAt).toLocaleString()}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
