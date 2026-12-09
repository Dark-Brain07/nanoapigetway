import { NextRequest, NextResponse } from 'next/server';
import { ENDPOINT_REGISTRY } from '@/lib/endpoints';
import { ARC_CAIP2_NETWORK, ARC_CHAIN_ID, CIRCLE_GATEWAY_DOMAIN } from '@/lib/arcConfig';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;

  return NextResponse.json(
    {
      name: 'NanoAPI Gateway',
      description:
        'Autonomous AI and data API gateway on Arc Mainnet using Circle Gateway Unified Balance and x402 V2 USDC micropayments.',
      version: '2.0.0',
      baseUrl: origin,
      auth: {
        type: 'x402',
        version: 2,
        schemes: ['exact', 'direct-arc'],
        currency: 'USDC',
        decimals: 6,
        network: ARC_CAIP2_NETWORK,
        chainId: ARC_CHAIN_ID,
        circleGatewayDomain: CIRCLE_GATEWAY_DOMAIN,
      },
      discovery: {
        llmsTxt: `${origin}/llms.txt`,
        llmsFullTxt: `${origin}/llms-full.txt`,
        openApi: `${origin}/api/openapi.json`,
        x402: `${origin}/.well-known/x402`,
        docs: `${origin}/docs`,
        status: `${origin}/status`,
      },
      endpoints: ENDPOINT_REGISTRY.map((ep) => ({
        id: ep.id,
        mcpTool: ep.mcpToolName,
        method: ep.method,
        path: ep.path,
        priceUsd: ep.priceUsd,
        atomicAmount: ep.atomicAmount,
        description: ep.description,
      })),
    },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}
