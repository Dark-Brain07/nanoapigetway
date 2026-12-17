import { NextRequest, NextResponse } from 'next/server';
import { ENDPOINT_REGISTRY } from '@/lib/endpoints';
import {
  ARC_CAIP2_NETWORK,
  ARC_CHAIN_ID,
  ARC_RPC_URL,
  ARC_USDC_CONTRACT,
  CIRCLE_GATEWAY_API_URL,
  CIRCLE_GATEWAY_DOMAIN,
  CIRCLE_GATEWAY_WALLET,
} from '@/lib/arcConfig';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;

  const sections = [
    '# NanoAPI Gateway — Full Agent Reference',
    '',
    '## Overview',
    'NanoAPI Gateway provides pay-per-request REST APIs for autonomous AI agents and developers.',
    'All prices are enforced server-side in USDC (6 decimals). Calling any paid endpoint without a payment header returns HTTP 402 with x402 V2 payment requirements.',
    '',
    '## Network & Settlement Parameters',
    `- Base URL: ${origin}`,
    `- Primary Chain: Arc Mainnet (Chain ID: ${ARC_CHAIN_ID}, CAIP-2: ${ARC_CAIP2_NETWORK})`,
    `- Arc RPC: ${ARC_RPC_URL}`,
    `- USDC Contract: ${ARC_USDC_CONTRACT} (6 decimals)`,
    `- Circle Gateway Domain: ${CIRCLE_GATEWAY_DOMAIN}`,
    `- Circle Gateway Wallet: ${CIRCLE_GATEWAY_WALLET}`,
    `- Circle Facilitator: ${CIRCLE_GATEWAY_API_URL}/v1/x402/settle`,
    '',
    '## Payment Flow (x402 V2)',
    '1. Send request without payment header -> receive HTTP 402 JSON with `accepts` array.',
    '2. Choose `exact` (Circle Gateway EIP-712 TransferWithAuthorization, gasless) or `direct-arc` (on-chain USDC transfer txHash).',
    '3. Re-send the same request with `X-Payment: <base64-or-json-payload>` or `Payment-Signature`.',
    '4. Receive HTTP 200 JSON with `_payment` settlement receipt.',
    '',
    '## Free Newcomer Calls (Operator-Gated)',
    '- Disabled by default (`FREE_CALLS_ENABLED=false`, `GET /api/free-calls/nonce` returns HTTP 403 `FREE_CALLS_DISABLED`).',
    '- When enabled by the operator: up to 10 lifetime free calls per wallet (300/day global UTC cap) on 13 low-cost first-party endpoints only (no LLM, Helius, or marketplace listings; MCP tools remain paid-only).',
    '- Flow: `GET /api/free-calls/nonce?wallet=0x...` -> sign `message` with EIP-191 `personal_sign` -> pass `X-Free-Call-Wallet`, `X-Free-Call-Nonce`, `X-Free-Call-Signature` headers.',
    '',
    '## Endpoints',
    ...ENDPOINT_REGISTRY.flatMap((ep) => [
      `### ${ep.method} ${ep.path} (${ep.priceUsd} USDC / ${ep.atomicAmount} atomic)`,
      `- Description: ${ep.description}`,
      `- Category: ${ep.category}`,
      `- MCP Tool: ${ep.mcpToolName}`,
      `- Parameters: ${ep.params.map((p) => `${p.name} (${p.in}, ${p.type}, ${p.required ? 'required' : 'optional'})`).join(', ')}`,
      `- Example Request: ${ep.exampleRequest}`,
      `- Example 200: ${JSON.stringify(ep.example200Response)}`,
      '',
    ]),
    '## Discovery Links',
    `- ${origin}/api/openapi.json`,
    `- ${origin}/.well-known/x402`,
    `- ${origin}/.well-known/agent.json`,
    `- ${origin}/docs`,
    `- ${origin}/pricing`,
    `- ${origin}/status`,
  ];

  return new NextResponse(sections.join('\n'), {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}
