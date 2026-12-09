import { NextRequest, NextResponse } from 'next/server';
import { ENDPOINT_REGISTRY } from '@/lib/endpoints';
import { ARC_CHAIN_ID, ARC_CAIP2_NETWORK, CIRCLE_GATEWAY_API_URL, CIRCLE_GATEWAY_DOMAIN } from '@/lib/arcConfig';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;

  const paths: Record<string, Record<string, unknown>> = {};

  for (const ep of ENDPOINT_REGISTRY) {
    paths[ep.path] = {};
    for (const method of ep.methods) {
      const m = method.toLowerCase();
      const queryParams = ep.params
        .filter((p) => p.in === 'query' || m === 'get')
        .map((p) => ({
          name: p.name,
          in: 'query',
          required: p.required,
          description: p.description,
          schema: {
            type: p.type === 'number' ? 'number' : 'string',
            default: p.defaultValue,
            ...(p.options ? { enum: p.options } : {}),
          },
        }));

      const bodyProps = ep.params.filter((p) => p.in === 'body' && m === 'post');
      const requestBody =
        bodyProps.length > 0
          ? {
              required: true,
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    required: bodyProps.filter((p) => p.required).map((p) => p.name),
                    properties: Object.fromEntries(
                      bodyProps.map((p) => [
                        p.name,
                        {
                          type: p.type === 'array' ? 'array' : 'string',
                          description: p.description,
                          example: p.type === 'array' ? [] : p.defaultValue,
                        },
                      ])
                    ),
                  },
                },
              },
            }
          : undefined;

      paths[ep.path][m] = {
        operationId: `${ep.id}_${m}`,
        summary: `${ep.title} (${ep.priceUsd} USDC)`,
        description: `${ep.description} Requires x402 V2 USDC payment (${ep.atomicAmount} atomic units on Arc Mainnet Chain ${ARC_CHAIN_ID} / Circle Gateway Domain ${CIRCLE_GATEWAY_DOMAIN}).`,
        tags: [ep.category],
        parameters: [
          {
            name: 'X-Payment',
            in: 'header',
            required: false,
            description: 'Base64 or JSON-encoded x402 V2 payment payload (EIP-712 TransferWithAuthorization or direct-arc txHash).',
            schema: { type: 'string' },
          },
          ...queryParams,
        ],
        ...(requestBody ? { requestBody } : {}),
        responses: {
          '200': {
            description: 'Successful API response with _payment settlement receipt.',
            content: {
              'application/json': {
                example: {
                  ...ep.example200Response,
                  _payment: {
                    settlementId: 'gw_settle_example',
                    payer: '0x...',
                    amount: ep.atomicAmount,
                    network: ARC_CAIP2_NETWORK,
                  },
                },
              },
            },
          },
          '402': {
            description: 'Payment Required — returns x402 V2 accepts array with direct-arc and Circle Gateway exact requirements.',
          },
          '400': { description: 'Bad Request — missing or invalid parameters.' },
          '409': { description: 'Conflict — payment nonce/txHash replay detected.' },
          '502': { description: 'Bad Gateway — upstream data provider error.' },
        },
      };
    }
  }

  const spec = {
    openapi: '3.1.0',
    info: {
      title: 'NanoAPI Gateway',
      version: '2.0.0',
      description:
        'Pay-per-request AI and data API infrastructure on Arc Mainnet with Circle Gateway Unified Balance (Domain 26) and x402 V2 nanopayments.',
      contact: {
        name: 'NanoAPI Gateway',
        url: origin,
      },
      license: {
        name: 'MIT',
        url: 'https://opensource.org/licenses/MIT',
      },
    },
    servers: [{ url: origin, description: 'NanoAPI Gateway Production' }],
    'x-x402': {
      version: 2,
      network: ARC_CAIP2_NETWORK,
      chainId: ARC_CHAIN_ID,
      facilitator: `${CIRCLE_GATEWAY_API_URL}/v1/x402/settle`,
      discoveryUrl: `${origin}/.well-known/x402`,
    },
    paths,
  };

  return NextResponse.json(spec, {
    headers: {
      'Cache-Control': 'no-store',
    },
  });
}
