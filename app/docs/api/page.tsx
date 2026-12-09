'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import Footer from '@/components/Footer';

export default function OpenApiViewerPage() {
  const [spec, setSpec] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/openapi.json', { cache: 'no-store' })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(setSpec)
      .catch((err) => setError(err?.message || 'Failed to load OpenAPI spec'));
  }, []);

  const paths = spec?.paths ? Object.entries(spec.paths as Record<string, Record<string, any>>) : [];

  return (
    <div className="min-h-screen bg-black text-slate-200 flex flex-col">
      <header className="border-b border-slate-800/80 bg-black/90">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link href="/" className="font-bold text-white text-lg tracking-tight">
            NanoAPI<span className="text-cyan-400">Gateway</span>
          </Link>
          <div className="flex items-center gap-4 text-xs">
            <Link href="/docs" className="text-slate-300 hover:text-white">
              ← Docs
            </Link>
            <a href="/api/openapi.json" target="_blank" rel="noreferrer" className="text-cyan-400 hover:text-cyan-300 font-mono">
              Raw JSON
            </a>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-10 flex-1 space-y-6">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-cyan-400">OpenAPI 3.1.0</p>
          <h1 className="text-3xl font-black text-white mt-1">
            {spec?.info?.title || 'NanoAPI Gateway'} — API Specification
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {spec?.info?.description || 'Loading specification from /api/openapi.json...'}
          </p>
        </div>

        {error && (
          <div className="p-4 rounded-xl border border-red-800 bg-red-950/30 text-red-300 text-sm">
            {error}
          </div>
        )}

        <div className="space-y-4">
          {paths.map(([pathKey, methodsObj]) =>
            Object.entries(methodsObj).map(([method, op]) => (
              <div key={`${method}-${pathKey}`} className="p-4 rounded-xl border border-slate-800 bg-slate-950/70 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 text-xs font-mono font-bold uppercase rounded bg-emerald-950 text-emerald-300 border border-emerald-800">
                      {method}
                    </span>
                    <span className="font-mono text-white font-semibold">{pathKey}</span>
                  </div>
                  <span className="text-xs font-mono text-cyan-400">{op.summary}</span>
                </div>
                <p className="text-xs text-slate-400">{op.description}</p>
              </div>
            ))
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
