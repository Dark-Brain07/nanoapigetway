'use client';
import { useEffect, useState, useCallback } from 'react';
import Link from 'next/link';
import Footer from '@/components/Footer';
import MobileMenu from '@/components/MobileMenu';

interface InfraStatus {
  name: string;
  ok: boolean;
  latencyMs: number;
  detail: string;
}

interface EndpointStatus {
  endpoint: string;
  priceUsd: string;
  ok: boolean;
  status: number;
  latencyMs: number;
  error?: string;
}

interface QuotaInfo {
  provider: string;
  used: number;
  limit: number;
  percent: number;
  warning: boolean;
}

interface StatusPayload {
  ok: boolean;
  checkedAt: string;
  infrastructure: InfraStatus[];
  quotas?: QuotaInfo[];
  endpoints: EndpointStatus[];
}

export default function StatusPage() {
  const [data, setData] = useState<StatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/status', { cache: 'no-store' });
      if (!res.ok) throw new Error(`Status check returned HTTP ${res.status}`);
      const json = await res.json();
      setData(json);
    } catch (err: any) {
      setError(err?.message || 'Failed to run live status checks');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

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
            <MobileMenu />
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-12 flex-1 space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-mono uppercase tracking-widest text-cyan-400 mb-1">
              Live Telemetry
            </p>
            <h1 className="text-3xl font-black text-white">System Status</h1>
            <p className="text-xs text-slate-400 mt-1 font-mono">
              Last checked: {data?.checkedAt ? new Date(data.checkedAt).toLocaleString() : loading ? 'Checking...' : '—'}
            </p>
          </div>
          <button
            type="button"
            onClick={loadStatus}
            disabled={loading}
            className="px-4 py-2 text-xs font-bold bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-xl text-white transition-colors disabled:opacity-50 self-start sm:self-auto"
          >
            {loading ? 'Checking...' : 'Refresh Checks'}
          </button>
        </div>

        {error && (
          <div className="p-4 rounded-xl border border-red-800/60 bg-red-950/30 text-red-300 text-sm">
            {error}
          </div>
        )}

        {data && (
          <>
            {data.quotas && data.quotas.some((q) => q.warning) && (
              <div className="p-4 rounded-xl border border-amber-800/60 bg-amber-950/30 text-amber-300 text-xs font-mono">
                {data.quotas
                  .filter((q) => q.warning)
                  .map((q) => `⚠️ ${q.provider.toUpperCase()} daily free-tier quota at ${q.percent}% (${q.used}/${q.limit})`)
                  .join(' • ')}
              </div>
            )}
            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
                Core Infrastructure
              </h2>
              <div className="grid sm:grid-cols-2 gap-4">
                {data.infrastructure.map((item) => (
                  <div key={item.name} className="p-4 rounded-xl border border-slate-800 bg-slate-950/70 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-white text-sm">{item.name}</div>
                      <div className="text-xs text-slate-400 font-mono mt-0.5">{item.detail}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${
                        item.ok ? 'bg-emerald-950/60 text-emerald-400 border border-emerald-800/60' : 'bg-red-950/60 text-red-400 border border-red-800/60'
                      }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${item.ok ? 'bg-emerald-400' : 'bg-red-400'}`} />
                        {item.ok ? 'Reachable' : 'Down'}
                      </span>
                      <div className="text-[11px] font-mono text-slate-500 mt-1">{item.latencyMs}ms</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
                x402 Paid Endpoints
              </h2>
              <div className="overflow-x-auto rounded-xl border border-slate-800 bg-slate-950/70">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-900/90 text-slate-400 text-xs uppercase border-b border-slate-800">
                    <tr>
                      <th className="py-3 px-4">Endpoint</th>
                      <th className="py-3 px-4">Price</th>
                      <th className="py-3 px-4">Challenge</th>
                      <th className="py-3 px-4">Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {data.endpoints.map((ep) => (
                      <tr key={ep.endpoint}>
                        <td className="py-3 px-4 font-mono text-cyan-400">{ep.endpoint}</td>
                        <td className="py-3 px-4 font-mono text-slate-300">{ep.priceUsd}</td>
                        <td className="py-3 px-4">
                          <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${ep.ok ? 'text-emerald-400' : 'text-red-400'}`}>
                            {ep.ok ? 'UP (HTTP 402)' : `DOWN (${ep.status || 'ERR'})`}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-500">{ep.latencyMs}ms</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>

      <Footer />
    </div>
  );
}
