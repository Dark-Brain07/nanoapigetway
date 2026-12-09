import { NextRequest, NextResponse } from 'next/server';
import { ENDPOINT_REGISTRY } from '@/lib/endpoints';
import { ARC_CAIP2_NETWORK, ARC_CHAIN_ID, ARC_USDC_CONTRACT, CIRCLE_GATEWAY_DOMAIN, CIRCLE_GATEWAY_WALLET } from '@/lib/arcConfig';

export const dynamic = 'force-dynamic';

const MCP_PROTOCOL_VERSION = '2025-03-26';

interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, unknown>;
    required?: string[];
  };
}

function buildMcpTools(): McpToolDefinition[] {
  const freeTools: McpToolDefinition[] = [
    {
      name: 'get_pricing',
      description: 'List all NanoAPI Gateway endpoints, HTTP methods, parameters, and exact USDC prices (free, no payment required).',
      inputSchema: {
        type: 'object',
        properties: {},
      },
    },
    {
      name: 'get_status',
      description: 'Check live health of Arc Mainnet RPC, Circle Gateway Domain 26, and all x402 endpoints (free, no payment required).',
      inputSchema: {
        type: 'object',
        properties: {},
      },
    },
  ];

  const paidTools: McpToolDefinition[] = ENDPOINT_REGISTRY.map((ep) => {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];

    for (const p of ep.params) {
      properties[p.name] = {
        type: p.type === 'array' ? 'array' : p.type === 'number' ? 'number' : 'string',
        description: `${p.description} (Default: ${p.defaultValue})`,
        ...(p.options ? { enum: p.options } : {}),
      };
      if (p.required) {
        required.push(p.name);
      }
    }

    properties.x402Payment = {
      type: 'string',
      description: 'Optional base64 or JSON-encoded x402 V2 payment payload (or pass via X-Payment HTTP header).',
    };

    return {
      name: ep.mcpToolName,
      description: `${ep.description} Price: ${ep.priceUsd} USDC (${ep.atomicAmount} atomic units) via x402 V2 on Arc Mainnet (${ARC_CAIP2_NETWORK}) or Circle Gateway Domain ${CIRCLE_GATEWAY_DOMAIN}. Example: ${ep.exampleRequest}`,
      inputSchema: {
        type: 'object',
        properties,
        ...(required.length > 0 ? { required } : {}),
      },
    };
  });

  return [...freeTools, ...paidTools];
}

function jsonRpcSuccess(id: unknown, result: unknown) {
  return NextResponse.json({
    jsonrpc: '2.0',
    id: id ?? null,
    result,
  });
}

function jsonRpcError(id: unknown, code: number, message: string, data?: unknown) {
  return NextResponse.json(
    {
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code, message, ...(data !== undefined ? { data } : {}) },
    },
    { status: 400 }
  );
}

export async function GET(req: NextRequest) {
  const origin = req.nextUrl.origin;
  return NextResponse.json({
    name: 'nanoapi-gateway',
    version: '2.0.0',
    protocol: 'MCP Streamable HTTP',
    protocolVersion: MCP_PROTOCOL_VERSION,
    endpoint: `${origin}/api/mcp`,
    tools: buildMcpTools(),
  });
}

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return jsonRpcError(null, -32700, 'Parse error: invalid JSON');
  }

  const { id, method, params } = body || {};

  if (method === 'initialize') {
    return jsonRpcSuccess(id, {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {
        tools: { listChanged: false },
      },
      serverInfo: {
        name: 'nanoapi-gateway',
        version: '2.0.0',
      },
    });
  }

  if (method === 'notifications/initialized') {
    return new NextResponse(null, { status: 204 });
  }

  if (method === 'ping') {
    return jsonRpcSuccess(id, {});
  }

  if (method === 'tools/list') {
    return jsonRpcSuccess(id, {
      tools: buildMcpTools(),
    });
  }

  if (method === 'tools/call') {
    const toolName = params?.name as string | undefined;
    const args = (params?.arguments || {}) as Record<string, any>;

    if (!toolName) {
      return jsonRpcError(id, -32602, 'Invalid params: tool name is required');
    }

    const origin = req.nextUrl.origin;

    if (toolName === 'get_pricing') {
      const pricing = ENDPOINT_REGISTRY.map((ep) => ({
        tool: ep.mcpToolName,
        endpoint: ep.path,
        method: ep.method,
        priceUsd: ep.priceUsd,
        atomicAmount: ep.atomicAmount,
        network: ARC_CAIP2_NETWORK,
        circleGatewayDomain: CIRCLE_GATEWAY_DOMAIN,
        params: ep.params.map((p) => ({ name: p.name, required: p.required, default: p.defaultValue })),
      }));
      return jsonRpcSuccess(id, {
        content: [{ type: 'text', text: JSON.stringify({ endpoints: pricing }, null, 2) }],
      });
    }

    if (toolName === 'get_status') {
      try {
        const statusRes = await fetch(`${origin}/api/status`, { cache: 'no-store' });
        const statusData = await statusRes.json();
        return jsonRpcSuccess(id, {
          content: [{ type: 'text', text: JSON.stringify(statusData, null, 2) }],
        });
      } catch (err: any) {
        return jsonRpcSuccess(id, {
          isError: true,
          content: [{ type: 'text', text: `Failed to check status: ${err?.message || 'Unknown error'}` }],
        });
      }
    }

    const endpointSpec = ENDPOINT_REGISTRY.find((ep) => ep.mcpToolName === toolName);
    if (!endpointSpec) {
      return jsonRpcError(id, -32602, `Unknown tool: ${toolName}`);
    }

    const paymentHeader =
      (typeof args.x402Payment === 'string' && args.x402Payment.trim()) ||
      req.headers.get('payment-signature') ||
      req.headers.get('x-payment') ||
      req.headers.get('authorization') ||
      '';

    const headers: Record<string, string> = {};
    if (paymentHeader) {
      headers['X-Payment'] = paymentHeader;
    }

    let targetUrl = `${origin}${endpointSpec.path}`;
    const fetchOptions: RequestInit = {
      method: endpointSpec.method,
      headers,
      cache: 'no-store',
    };

    if (endpointSpec.method === 'GET') {
      const qs = new URLSearchParams();
      for (const p of endpointSpec.params) {
        const val = args[p.name] ?? p.defaultValue;
        if (val !== undefined && val !== '') {
          qs.set(p.name, String(val));
        }
      }
      const queryStr = qs.toString();
      if (queryStr) targetUrl += `?${queryStr}`;
    } else {
      const queryParams = new URLSearchParams();
      const bodyObj: Record<string, unknown> = {};
      for (const p of endpointSpec.params) {
        const val = args[p.name] ?? p.defaultValue;
        if (p.in === 'query') {
          if (val !== undefined && val !== '') queryParams.set(p.name, String(val));
        } else {
          bodyObj[p.name] = val;
        }
      }
      const queryStr = queryParams.toString();
      if (queryStr) targetUrl += `?${queryStr}`;
      headers['Content-Type'] = 'application/json';
      fetchOptions.body = JSON.stringify(bodyObj);
    }

    try {
      const apiRes = await fetch(targetUrl, fetchOptions);
      const apiData = await apiRes.json().catch(() => ({ error: `HTTP ${apiRes.status}` }));

      if (apiRes.status === 402) {
        const instruction = {
          status: 402,
          message: `Payment Required: ${endpointSpec.priceUsd} USDC (${endpointSpec.atomicAmount} atomic units).`,
          howToPay: [
            `1. Fund USDC on Arc Mainnet (Chain ID ${ARC_CHAIN_ID}, USDC ${ARC_USDC_CONTRACT}) or deposit to Circle Gateway Wallet (${CIRCLE_GATEWAY_WALLET}, Domain ${CIRCLE_GATEWAY_DOMAIN}).`,
            `2. Sign an EIP-712 TransferWithAuthorization (scheme: "exact") or send a direct Arc USDC transfer (scheme: "direct-arc").`,
            `3. Retry this MCP tool with argument "x402Payment" (or HTTP header "X-Payment") containing the signed x402 V2 payload.`,
          ],
          x402Challenge: apiData,
        };
        return jsonRpcSuccess(id, {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify(instruction, null, 2) }],
        });
      }

      if (!apiRes.ok) {
        return jsonRpcSuccess(id, {
          isError: true,
          content: [{ type: 'text', text: JSON.stringify({ status: apiRes.status, ...apiData }, null, 2) }],
        });
      }

      return jsonRpcSuccess(id, {
        content: [{ type: 'text', text: JSON.stringify(apiData, null, 2) }],
      });
    } catch (err: any) {
      return jsonRpcSuccess(id, {
        isError: true,
        content: [{ type: 'text', text: `Upstream call failed: ${err?.message || 'Network error'}` }],
      });
    }
  }

  return jsonRpcError(id, -32601, `Method not found: ${method}`);
}
