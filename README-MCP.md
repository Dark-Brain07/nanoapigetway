# NanoAPI Gateway — MCP Server Setup Guide

Connect **NanoAPI Gateway** to any Model Context Protocol (MCP) client—including Claude Desktop, Cursor, VS Code, and Gemini CLI—to discover and call pay-per-request APIs settled in USDC on Arc Mainnet via x402 V2.

- **MCP Endpoint (Streamable HTTP):** `https://nanoapigetway.vercel.app/api/mcp`
- **Free Tools (No Payment Required):** `get_pricing`, `get_status`
- **Paid Tools (x402 V2 USDC):** `get_weather`, `get_crypto_price`, `get_crypto_price_feed`, `get_news`, `summarize_text`, `translate_text`, `get_token_info`, `agentic_chat`

---

## 1. Cursor / VS Code / Generic Streamable HTTP Config

Add this to `.cursor/mcp.json` or `.vscode/mcp.json`:

```json
{
  "mcpServers": {
    "nanoapi-gateway": {
      "url": "https://nanoapigetway.vercel.app/api/mcp"
    }
  }
}
```

## 2. Claude Desktop (via `mcp-remote`)

Claude Desktop supports remote Streamable HTTP MCP servers via `npx mcp-remote`:

```json
{
  "mcpServers": {
    "nanoapi-gateway": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://nanoapigetway.vercel.app/api/mcp"]
    }
  }
}
```

## 3. Gemini / CLI MCP Clients

```json
{
  "mcpServers": {
    "nanoapi-gateway": {
      "httpUrl": "https://nanoapigetway.vercel.app/api/mcp"
    }
  }
}
```

---

## 4. How Paid Tools Work in MCP

1. Call `get_pricing` or `get_status` anytime for free.
2. When you call a paid tool (e.g., `get_weather`) without payment, the server returns an actionable x402 V2 payment instruction showing the exact USDC cost, Arc Mainnet (Chain ID `5042`) / Circle Gateway (`Domain 26`) details, and the `accepts` payload.
3. Pass the signed x402 payload in the `x402Payment` tool argument (or `X-Payment` HTTP header) to receive the live upstream response.

---

## 5. Testing with MCP Inspector

```bash
npx @modelcontextprotocol/inspector https://nanoapigetway.vercel.app/api/mcp
```

Or test locally after running `npm run dev` / `npm run start`:

```bash
curl -s http://localhost:3000/api/mcp -X POST \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```
