import { NextRequest, NextResponse } from 'next/server';
import { ENDPOINT_REGISTRY } from '@/lib/endpoints';
import { ARC_CAIP2_NETWORK, ARC_CHAIN_ID, ARC_USDC_CONTRACT, CIRCLE_GATEWAY_DOMAIN } from '@/lib/arcConfig';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;

  const lines = [
    '# NanoAPI Gateway',
    '',
    '> Pay-per-request AI and real-time data APIs on Arc Mainnet with Circle Gateway Unified Balance and x402 V2 USDC micropayments.',
    '',
    `- Base URL: ${origin}`,
    `- Network: Arc Mainnet (Chain ID ${ARC_CHAIN_ID}, CAIP-2 ${ARC_CAIP2_NETWORK})`,
    `- Settlement: Circle Gateway Domain ${CIRCLE_GATEWAY_DOMAIN} (USDC, 6 decimals, contract ${ARC_USDC_CONTRACT})`,
    '- Auth: HTTP 402 (x402 V2) via `X-Payment` or `Payment-Signature` header (no API keys, no subscriptions)',
    '- Free Newcomer Calls: Operator-gated (`FREE_CALLS_ENABLED=false` by default). When enabled, `GET /api/free-calls/nonce?wallet=0x...` + EIP-191 `personal_sign` (`X-Free-Call-Wallet`, `X-Free-Call-Nonce`, `X-Free-Call-Signature`) on 13 low-cost first-party endpoints; MCP tools stay paid-only.',
    '',
    '## Endpoints & Prices',
    ...ENDPOINT_REGISTRY.map(
      (ep) => `- ${ep.method} ${ep.path} — ${ep.priceUsd} USDC (${ep.atomicAmount} atomic): ${ep.description}`
    ),
    '',
    '## Machine-Readable Discovery',
    `- OpenAPI 3.1 Spec: ${origin}/api/openapi.json`,
    `- x402 Discovery: ${origin}/.well-known/x402`,
    `- Agent Manifest: ${origin}/.well-known/agent.json`,
    `- Full LLM Reference: ${origin}/llms-full.txt`,
    `- Human Documentation: ${origin}/docs`,
    `- Live Status: ${origin}/status`,
    '',
  ];

  return new NextResponse(lines.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
