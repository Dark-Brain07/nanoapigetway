'use client';
import { useState } from 'react';
import Link from 'next/link';

const DEMO_ENDPOINTS = [
  { label: 'GET /api/weather?city=Dhaka', url: '/api/weather?city=Dhaka', price: '$0.001' },
  { label: 'GET /api/gas?chain=arc', url: '/api/gas?chain=arc', price: '$0.001' },
  { label: 'GET /api/fx?base=USD&symbols=EUR', url: '/api/fx?base=USD&symbols=EUR', price: '$0.001' },
];

export default function LiveDemoCard() {
  const [selected, setSelected] = useState(0);
  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState<string | null>(null);

  const runChallenge = async () => {
    setLoading(true);
    try {
      const res = await fetch(DEMO_ENDPOINTS[selected].url, { cache: 'no-store' });
      const json = await res.json();
      setOutput(`HTTP ${res.status} ${res.statusText}\n${JSON.stringify(json, null, 2)}`);
    } catch (err: any) {
      setOutput(`Request error: ${err?.message || 'Failed'}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-800 bg-[#0A0D12] p-5 space-y-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
        <div>
          <span className="text-[11px] font-mono uppercase tracking-wider text-cyan-400">Live Example</span>
          <h3 className="text-sm font-semibold text-white">Test x402 Payment Challenge</h3>
        </div>
        <span className="text-xs font-mono text-emerald-400 bg-emerald-950/50 border border-emerald-800/60 px-2.5 py-0.5 rounded-full">
          {DEMO_ENDPOINTS[selected].price} USDC
        </span>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <label htmlFor="home-demo-select" className="sr-only">
          Select demo endpoint
        </label>
        <select
          id="home-demo-select"
          value={selected}
          onChange={(e) => {
            setSelected(Number(e.target.value));
            setOutput(null);
          }}
          className="flex-1 px-3 py-2 rounded-xl bg-black border border-slate-800 text-xs font-mono text-slate-200 focus:outline-none focus:border-cyan-500"
        >
          {DEMO_ENDPOINTS.map((ep, idx) => (
            <option key={ep.url} value={idx}>
              {ep.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={runChallenge}
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-black text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-50"
        >
          {loading ? 'Calling...' : 'Send Request'}
        </button>
      </div>

      {output ? (
        <pre className="p-3 rounded-xl bg-black border border-slate-800 text-[11px] font-mono text-cyan-300 overflow-x-auto max-h-48">
          {output}
        </pre>
      ) : (
        <pre className="p-3 rounded-xl bg-black border border-slate-800 text-[11px] font-mono text-slate-400 overflow-x-auto">
{`curl -i "${DEMO_ENDPOINTS[selected].url}"
# Returns HTTP 402 with x402 V2 accepts[] for Arc & Circle Gateway`}
        </pre>
      )}

      <div className="flex items-center justify-between text-xs text-slate-400 pt-1">
        <span>Sign &amp; pay in one click inside the playground</span>
        <Link href="/dashboard" className="text-cyan-400 hover:text-cyan-300 font-medium whitespace-nowrap">
          Open Playground →
        </Link>
      </div>
    </div>
  );
}
