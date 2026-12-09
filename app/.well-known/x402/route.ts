import { NextRequest, NextResponse } from 'next/server';
import { ENDPOINT_REGISTRY } from '@/lib/endpoints';
import {
  ARC_CAIP2_NETWORK,
  ARC_CHAIN_ID,
  ARC_USDC_CONTRACT,
  CIRCLE_GATEWAY_API_URL,
  CIRCLE_GATEWAY_DOMAIN,
  CIRCLE_GATEWAY_WALLET,
} from '@/lib/arcConfig';
import { getSellerAddress } from '@/lib/x402Server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  const payTo = getSellerAddress();

  return NextResponse.json(
    {
      x402Version: 2,
      name: 'NanoAPI Gateway',
      baseUrl: origin,
      schemes: ['exact', 'direct-arc'],
      networks: [
        ARC_CAIP2_NETWORK,
        'eip155:8453',
        'eip155:137',
        'eip155:42161',
        'eip155:1',
      ],
      primaryChain: {
        name: 'Arc Mainnet',
        chainId: ARC_CHAIN_ID,
        caip2: ARC_CAIP2_NETWORK,
        circleGatewayDomain: CIRCLE_GATEWAY_DOMAIN,
        gatewayWallet: CIRCLE_GATEWAY_WALLET,
      },
      assets: [
        {
          symbol: 'USDC',
          decimals: 6,
          network: ARC_CAIP2_NETWORK,
          address: ARC_USDC_CONTRACT,
        },
      ],
      payTo,
      facilitator: {
        verify: `${CIRCLE_GATEWAY_API_URL}/v1/x402/verify`,
        settle: `${CIRCLE_GATEWAY_API_URL}/v1/x402/settle`,
      },
      documentation: `${origin}/docs`,
      openApi: `${origin}/api/openapi.json`,
      endpoints: ENDPOINT_REGISTRY.map((ep) => ({
        id: ep.id,
        path: ep.path,
        url: `${origin}${ep.path}`,
        methods: ep.methods,
        priceUsd: ep.priceUsd,
        atomicAmount: ep.atomicAmount,
        asset: ARC_USDC_CONTRACT,
        network: ARC_CAIP2_NETWORK,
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
