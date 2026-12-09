import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit } from './lib/rateLimit';

// Lightweight middleware — CORS headers + per-IP sliding-window rate limit
export function middleware(req: NextRequest) {
  if (req.method === 'OPTIONS') {
    return new NextResponse(null, {
      status: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Payment, Payment-Signature',
      },
    });
  }

  const ip =
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown';

  const rl = checkRateLimit(`ip:${ip}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded. Please retry after 60 seconds.', code: 'RATE_LIMITED' },
      {
        status: 429,
        headers: {
          'Retry-After': String(Math.ceil((rl.resetAt - Date.now()) / 1000)),
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  }

  const res = NextResponse.next();
  res.headers.set('Access-Control-Allow-Origin', '*');
  res.headers.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Payment, Payment-Signature');
  res.headers.set('X-RateLimit-Remaining', String(rl.remaining));

  return res;
}

export const config = {
  matcher: ['/api/:path*'],
};
