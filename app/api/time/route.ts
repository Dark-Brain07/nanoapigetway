import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET(req: NextRequest) {
  const authResult = await protectWithX402(req, '/api/time');
  if (!authResult.success) return authResult.response;

  const { searchParams } = new URL(req.url);
  const timezone = (searchParams.get('timezone') || 'Asia/Dhaka').trim();

  // Validate IANA timezone using Intl before fetching
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timezone });
  } catch {
    return NextResponse.json({ error: `Invalid IANA timezone '${timezone}'` }, { status: 400 });
  }

  try {
    const { data, cached } = await getOrSetCache(`time:${timezone}`, 30, async () => {
      try {
        const res = await fetch(`https://worldtimeapi.org/api/timezone/${encodeURI(timezone)}`, {
          signal: AbortSignal.timeout(3500),
          cache: 'no-store',
        });
        if (res.ok) {
          const json = await res.json();
          return {
            timezone: json.timezone || timezone,
            datetime: json.datetime,
            utcOffset: json.utc_offset,
            unixtime: json.unixtime,
            source: 'worldtimeapi.org',
          };
        }
      } catch {
        // Fallback to Node ICU timezone formatting if worldtimeapi.org times out
      }

      const now = new Date();
      const formatted = new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(now);

      return {
        timezone,
        datetime: formatted,
        utcIso: now.toISOString(),
        unixtime: Math.floor(now.getTime() / 1000),
        source: 'icu-tzdata',
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to resolve world time', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
