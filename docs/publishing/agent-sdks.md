# Agent SDKs & Framework Plugins Plan (Future Phase)

> **Status:** Planning document only. Not built yet unless explicitly approved.

## 1. `@nanoapi/sdk` (npm & PyPI)
2-line client and server middleware:
- **Client (Agent):** `const client = new NanoApiClient({ privateKey, chain: 'arc' }); const data = await client.get('/api/dex-pair?chain=base&pair=...');`
- **Server Guard:** `app.use(nanoApiGuard({ priceUsd: '$0.001', payTo: '0x...' }))`

## 2. Framework Plugins
- **LangChain (`@nanoapi/langchain`):** Wraps `/api/openapi.json` and `/.well-known/x402` into an auto-paying `DynamicStructuredTool`.
- **ElizaOS (`plugin-nanoapi`):** Adds Arc USDC spending cap + x402 action handler for autonomous agents.
- **CrewAI (`nanoapi-crewai`):** Python toolset reading `/llms.txt` and settling via Circle Gateway.
