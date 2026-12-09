import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const authResult = await protectWithX402(req, '/api/country');
  if (!authResult.success) return authResult.response;

  const { searchParams } = new URL(req.url);
  const code = (searchParams.get('code') || 'BD').trim().toUpperCase();

  if (!/^[A-Z]{2,3}$/.test(code)) {
    return NextResponse.json({ error: 'Country code must be 2 or 3 letters (e.g. BD, US)' }, { status: 400 });
  }

  try {
    const { data, cached } = await getOrSetCache(`country:${code}`, 60, async () => {
      const res = await fetch(`https://restcountries.com/v3.1/alpha/${encodeURIComponent(code)}`, {
        signal: AbortSignal.timeout(5000),
        cache: 'no-store',
      });
      if (!res.ok) {
        throw new Error(`REST Countries returned HTTP ${res.status}`);
      }
      const list = await res.json();
      const c = Array.isArray(list) ? list[0] : list;
      if (!c) {
        throw new Error(`Country '${code}' not found`);
      }

      return {
        cca2: c.cca2,
        cca3: c.cca3,
        name: c.name?.common,
        officialName: c.name?.official,
        capital: c.capital?.[0] || null,
        region: c.region,
        subregion: c.subregion,
        population: c.population,
        currencies: c.currencies,
        languages: c.languages,
        timezones: c.timezones,
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch country data', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
