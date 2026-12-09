import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const authResult = await protectWithX402(req, '/api/fx');
  if (!authResult.success) return authResult.response;

  const { searchParams } = new URL(req.url);
  const base = (searchParams.get('base') || 'USD').trim().toUpperCase();
  const symbols = (searchParams.get('symbols') || 'EUR,GBP,JPY,BDT').trim().toUpperCase();

  if (!/^[A-Z]{3}$/.test(base)) {
    return NextResponse.json({ error: 'Base currency must be a 3-letter ISO code (e.g. USD)' }, { status: 400 });
  }

  try {
    const { data, cached } = await getOrSetCache(`fx:${base}:${symbols}`, 60, async () => {
      const url = `https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}&to=${encodeURIComponent(symbols)}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(5000), cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`Frankfurter FX API returned HTTP ${res.status}`);
      }
      const json = await res.json();
      return {
        base: json.base,
        date: json.date,
        rates: json.rates,
        source: 'European Central Bank via Frankfurter',
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch exchange rates', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
