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

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;

  const [arcRpc, circleGateway] = await Promise.all([checkArcRpc(), checkCircleGateway()]);

  const endpointPaths = Object.keys(API_PRICING);
  const endpoints = await Promise.all(
    endpointPaths.map(async (path) => {
      const start = Date.now();
      const method = path === '/api/chat' || path === '/api/ai-summary' ? 'POST' : 'GET';
      try {
        const res = await fetch(`${origin}${path}`, {
          method,
          headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
          body: method === 'POST' ? JSON.stringify({}) : undefined,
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
    quotas,
    endpoints,
  });
}
