import { NextRequest, NextResponse } from 'next/server';
import { ARC_RPC_URL, CIRCLE_GATEWAY_API_URL, API_PRICING } from '@/lib/arcConfig';
import { getQuotaWarningsPersisted } from '@/lib/quotaTracker';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface CheckResult {
  name: string;
  ok: boolean;
  latencyMs: number;
  detail: string;
}

async function checkArcRpc(): Promise<CheckResult> {
  const start = Date.now();
  try {
    const res = await fetch(ARC_RPC_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_blockNumber', params: [] }),
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    const data = await res.json();
    const block = data?.result ? parseInt(data.result, 16) : 0;
    const ok = res.ok && block > 0;
    return {
      name: 'Arc Mainnet RPC (5042)',
      ok,
      latencyMs: Date.now() - start,
      detail: ok ? `Block #${block}` : `Unexpected RPC response (${res.status})`,
    };
  } catch (err: any) {
    return {
      name: 'Arc Mainnet RPC (5042)',
      ok: false,
      latencyMs: Date.now() - start,
      detail: err?.message || 'RPC unreachable',
    };
  }
}

async function checkCircleGateway(): Promise<CheckResult> {
  const start = Date.now();
  try {
    const res = await fetch(`${CIRCLE_GATEWAY_API_URL}/v1/info`, {
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    const data = await res.json().catch(() => null);
    const hasArc = Boolean(data?.domains?.some((d: any) => d.domain === 26));
    const ok = res.ok && hasArc;
    return {
      name: 'Circle Gateway (Domain 26)',
      ok,
      latencyMs: Date.now() - start,
      detail: ok ? 'Domain 26 active' : `Status ${res.status}`,
    };
  } catch (err: any) {
    return {
      name: 'Circle Gateway (Domain 26)',
      ok: false,
      latencyMs: Date.now() - start,
      detail: err?.message || 'Gateway unreachable',
    };
  }
}

function isEnvKeyConfigured(raw?: string): boolean {
  const v = (raw || '').trim();
  return Boolean(v) && v !== 'placeholder' && !v.includes('get_free_from') && !v.includes('aB2cD');
}

const PROBE_PARAMS: Record<string, { method?: 'GET' | 'POST'; query?: string; body?: Record<string, unknown> }> = {
  '/api/ai-summary': { method: 'POST', body: { text: 'Arc Mainnet status probe' } },
  '/api/chat': { method: 'POST', body: { message: 'ping' } },
  '/api/translate': { query: '?text=hello&targetLang=Spanish' },
  '/api/research-summary': { query: '?topic=Arc%20USDC' },
  '/api/rug-check': { query: '?address=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913&chain=base' },
  '/api/token-intel': { query: '?address=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913&chain=base' },
  '/api/wallet': { query: '?address=0x77777777Dcc4d5A8B6E418Fd04D8997ef11000eE&chain=arc' },
  '/api/wallet-pnl': { query: '?address=vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg' },
  '/api/whale-watch': { query: '?token=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v' },
};

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;

  const [arcRpc, circleGateway] = await Promise.all([checkArcRpc(), checkCircleGateway()]);

  const upstreamConfig = {
    HELIUS_API_KEY: isEnvKeyConfigured(process.env.HELIUS_API_KEY) ? 'configured' : 'missing',
    GROQ_API_KEY: isEnvKeyConfigured(process.env.GROQ_API_KEY) ? 'configured' : 'missing',
    GEMINI_API_KEY: isEnvKeyConfigured(process.env.GEMINI_API_KEY) ? 'configured' : 'missing',
    NEWS_API_KEY: isEnvKeyConfigured(process.env.NEWS_API_KEY) ? 'configured' : 'missing',
    OPENWEATHER_API_KEY: isEnvKeyConfigured(process.env.OPENWEATHER_API_KEY) ? 'configured' : 'missing',
    COINGECKO_API_KEY: isEnvKeyConfigured(process.env.COINGECKO_API_KEY) ? 'configured' : 'missing',
    GOPLUS_APP_KEY: isEnvKeyConfigured(process.env.GOPLUS_APP_KEY) ? 'configured' : 'missing',
  } as const;

  const endpointPaths = Object.keys(API_PRICING);
  const endpoints = await Promise.all(
    endpointPaths.map(async (path) => {
      const start = Date.now();
      const probe = PROBE_PARAMS[path];
      const method = probe?.method || 'GET';
      const targetUrl = `${origin}${path}${probe?.query || ''}`;
      try {
        const res = await fetch(targetUrl, {
          method,
          headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
          body: method === 'POST' ? JSON.stringify(probe?.body || {}) : undefined,
          signal: AbortSignal.timeout(4000),
          cache: 'no-store',
        });
        const ok = res.status === 402;
        return {
          endpoint: path,
          priceUsd: API_PRICING[path].priceUsd,
          ok,
          status: res.status,
          latencyMs: Date.now() - start,
          ...(res.status === 503 ? { detail: 'Missing server API key or quota exhausted (503)' } : {}),
        };
      } catch (err: any) {
        return {
          endpoint: path,
          priceUsd: API_PRICING[path].priceUsd,
          ok: false,
          status: 0,
          latencyMs: Date.now() - start,
          error: err?.message || 'Unreachable',
        };
      }
    })
  );

  const allHealthy = arcRpc.ok && circleGateway.ok && endpoints.every((e) => e.ok);

  const quotas = await getQuotaWarningsPersisted();

  return NextResponse.json({
    ok: allHealthy,
    checkedAt: new Date().toISOString(),
    infrastructure: [arcRpc, circleGateway],
    upstreamConfig,
    quotas,
    endpoints,
  });
}
