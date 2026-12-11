# NanoAPI Gateway — MCP Server Setup Guide

Connect **NanoAPI Gateway** to Claude Desktop, Cursor, VS Code, or Gemini via Streamable HTTP.

> **No local install, no `npx`, and no API key required to connect.**  
> Native Streamable HTTP clients connect directly to `https://nanoapigetway.vercel.app/api/mcp`.  
> Free tools (`get_pricing`, `get_status`) work immediately; paid tools settle per call in USDC on Arc Mainnet via x402 V2.

---

## 1. Claude Desktop Config

* **Windows path:** `%APPDATA%\Claude\claude_desktop_config.json`
* **macOS path:** `~/Library/Application Support/Claude/claude_desktop_config.json`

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

## 2. Cursor Config

* **Project path:** `.cursor/mcp.json` (or Cursor Settings → Tools & MCP → Add Custom MCP)

```json
{
  "mcpServers": {
    "nanoapi-gateway": {
      "url": "https://nanoapigetway.vercel.app/api/mcp"
    }
  }
}
```

## 3. VS Code Config

* **Workspace path:** `.vscode/mcp.json`

```json
{
  "servers": {
    "nanoapi-gateway": {
      "type": "http",
      "url": "https://nanoapigetway.vercel.app/api/mcp"
    }
  }
}
```

## 4. Gemini / Generic HTTP MCP Clients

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

## 5. Testing with MCP Inspector

```bash
npx @modelcontextprotocol/inspector https://nanoapigetway.vercel.app/api/mcp
```

Or test with `curl`:

```bash
# 1. List tools
curl -s https://nanoapigetway.vercel.app/api/mcp -X POST \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'

# 2. Call free tool get_pricing
curl -s https://nanoapigetway.vercel.app/api/mcp -X POST \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"get_pricing","arguments":{}}}'

# 3. Call free tool get_status
curl -s https://nanoapigetway.vercel.app/api/mcp -X POST \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"get_status","arguments":{}}}'

# 4. Call paid tool without payment (returns x402 V2 payment instruction)
curl -s https://nanoapigetway.vercel.app/api/mcp -X POST \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"get_weather","arguments":{"city":"Dhaka"}}}'
```
