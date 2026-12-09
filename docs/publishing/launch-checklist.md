# Launch Checklist & 60-Second Demo Script

## 1. X Thread Outline
1. **Hook:** AI agents shouldn't manage $49/mo SaaS subscriptions or leaked API keys. NanoAPI Gateway lets agents pay $0.0005–$0.005 USDC per API call on @buildonarc using @circle Gateway & x402 V2.
2. **Live Demo (attach 60s video):** Agent calls `GET /api/dex-pair`, gets HTTP 402, signs a gasless EIP-712 authorization, and receives live DEX liquidity/price data in milliseconds.
3. **Agent & Developer Discovery:** Ready out of the box with `/api/mcp` (MCP Streamable HTTP), `/api/openapi.json`, `/.well-known/x402`, and `/llms.txt`.
4. **Open Marketplace:** Developers can now list their own APIs at `/provider` with encrypted secrets and instant USDC payouts.

## 2. 60-Second Demo Script (`/api/dex-pair`)
1. Show `GET https://nanoapigetway.vercel.app/api/dex-pair?chain=base&pair=0xd0b53D9277642d899DF5C87A3966A349A798F224` returning HTTP `402` with `amount: "1000"` ($0.001 USDC).
2. Connect test wallet in `/dashboard` (or sign via agent script) using Circle Gateway Unified Balance.
3. Re-send request with `X-Payment` header.
4. Show HTTP `200` response with live `priceUsd`, `liquidityUsd`, `volume24h`, and `_payment.settlementId`.

## 3. Free Test Credit Plan (Requires Owner Approval Before Implementing)
- **Proposal:** Grant first 5–10 calls free per new wallet (or fund a dedicated demo wallet with `$0.10 USDC` on Arc Mainnet) for hackathon/reviewer testing.
- **Status:** Not implemented—awaiting your explicit approval of the exact USDC budget.
