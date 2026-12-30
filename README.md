# NanoAPI Gateway ⚡

**Real-Time Pay-Per-Request AI API Infrastructure on Arc Mainnet with Circle Gateway Unified Balance and x402 V2 Nanopayments.**

[![Arc Mainnet](https://img.shields.io/badge/Network-Arc%20Mainnet%20(5042)-blue.svg)](https://explorer.arc.io)
[![Circle Gateway](https://img.shields.io/badge/Settlement-Circle%20Gateway%20Domain%2026-green.svg)](https://gateway-api.circle.com)
[![x402 V2](https://img.shields.io/badge/Protocol-x402%20V2-orange.svg)](https://x402.org)
[![USDC](https://img.shields.io/badge/Currency-USDC%20(6%20Decimals)-2775CA.svg)](https://circle.com/usdc)
[![Live Production](https://img.shields.io/badge/Live%20Demo-nanoapigateway.vercel.app-cyan.svg)](https://nanoapigateway.vercel.app)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

---

> **Live Deployment:** [https://nanoapigateway.vercel.app](https://nanoapigateway.vercel.app)  
> **Interactive Agentic Chat:** [https://nanoapigateway.vercel.app/chat](https://nanoapigateway.vercel.app/chat)  
> **Gateway Deposit Portal:** [https://nanoapigateway.vercel.app/add-funds](https://nanoapigateway.vercel.app/add-funds)

## 1. What is NanoAPI Gateway?

NanoAPI Gateway is a production payment gateway for autonomous AI agents and web developers that enables sub-cent micropayments ($0.001 – $0.005 USDC) for paid REST APIs without subscriptions, API keys, or credit card fees.

Traditional payment processors charge $0.30 + 2.9% per transaction, making sub-cent API calls impossible. By combining:
1. **Arc Mainnet** (Ultra-low latency EVM execution with sub-cent gas fees)
2. **Circle Gateway** (Cross-chain unified balance liquidity layer across Domain 26)
3. **x402 V2 Protocol** (HTTP 402 Payment Required machine-to-machine payment protocol)
4. **Server-Side Authoritative Verification & Settlement**

NanoAPI Gateway delivers true pay-per-use APIs where clients pay only for the exact compute and data they consume.

---

## 2. Architecture, Who Pays & Payment Flow

> **Who Pays:** The human/operator funds an Arc USDC wallet (or Circle Gateway Unified Balance) and grants the agent an allowance. Chat assistants without a funded wallet cannot sign paid calls on their own; autonomous agents with a wallet sign HTTP 402 challenges automatically. See [`/docs/who-pays`](https://nanoapigateway.online/docs/who-pays) for details.

```text
Human funds wallet -> Agent uses wallet -> Agent calls API -> Gateway returns 402
-> Agent signs EIP-712 -> Gateway settles USDC -> Gateway returns data -> Provider is paid
```

```
+------------------+         HTTP GET /api/weather
|                  | -------------------------------------> +---------------------+
|  User / Agent    |                                         |                     |
|  Client          | <------------------------------------- |   NanoAPI Gateway   |
|                  |       HTTP 402 Payment Required         |   (Arc Mainnet)     |
+------------------+     (x402 V2 + Domain 26 Requirements)  +---------------------+
        |                                                              |
        | 1. Sign Typed Authorization                                  |
        |    (EIP-712 TransferWithAuthorization)                       |
        v                                                              v
+------------------+    HTTP GET with Authorization Header    +---------------------+
|  Signed Payload  | -------------------------------------> |  Server Middleware  |
+------------------+                                         |  - Nonce Check      |
                                                            |  - Amount Validate  |
                                                            +---------------------+
                                                                       |
                                                                       | 2. Settle Authorization
                                                                       v
                                                            +---------------------+
                                                            | Circle Gateway API  |
                                                            | /v1/x402/settle     |
                                                            | (Domain 26 / Batch) |
                                                            +---------------------+
                                                                       |
                                                                       | 3. Settlement ID Generated
                                                                       v
+------------------+         HTTP 200 OK + Live Data        +---------------------+
|  Client Receives | <------------------------------------- |  Execute API Route  |
|  API Payload     |                                         |  + Record to DB     |
+------------------+                                         +---------------------+
```

---

## 3. Core Network & Infrastructure Parameters

### Arc Mainnet
- **Chain ID**: `5042`
- **CAIP-2 Identifier**: `eip155:5042`
- **Public RPC**: `https://rpc.mainnet.arc.io`
- **Block Explorer**: `https://explorer.arc.io`
- **USDC Token Contract**: `0x3600000000000000000000000000000000000000`
- **USDC Decimals**: `6` (Atomic Units: $0.001 = `1000` units)
- **Native Gas Accounting**: `18` decimals

### Circle Gateway
- **Gateway REST API**: `https://gateway-api.circle.com`
- **Arc Gateway Domain**: `26`
- **Circle Gateway Wallet**: `0x77777777Dcc4d5A8B6E418Fd04D8997ef11000eE`
- **Circle Gateway Minter**: `0x2222222d7164433c4C09B0b0D809a9b52C04C205`
- **Batching Name**: `GatewayWalletBatched`
- **Batching Version**: `1`

---

## 4. Circle Unified Balance Integration

Circle Gateway Unified Balance allows users to aggregate USDC liquidity across EVM networks (Arc, Base, Ethereum, Polygon, Arbitrum, Avalanche) into a single spendable balance.

### Funding Workflow & Cross-Chain Finality
1. **User Wallet**: Connects Web3 wallet (MetaMask, Rabby, Coinbase Wallet) to Arc Mainnet or any supported source chain.
2. **Gateway Deposit**: User transfers USDC directly to the official Circle Gateway Wallet contract (`0x77777777Dcc4d5A8B6E418Fd04D8997ef11000eE`).
3. **Gateway Indexing**: Circle Gateway indexes the on-chain deposit event and updates the user's Unified Balance.
4. **Instant Spending**: The user's Unified Balance is immediately available to authorize gasless x402 V2 nanopayments.

| Source Chain | Domain | Confirmations Required | Confirmation Time | Notes |
| :--- | :---: | :---: | :---: | :--- |
| **Arc Mainnet** | `Domain 26` | **1 Block** | **~1–2s (Instant)** | Native chain; zero cross-chain delay |
| **Avalanche** | `Domain 1` | **1 Block** | **~1–2s (Instant)** | Snowman sub-second finality |
| **Polygon PoS** | `Domain 7` | **~128–256 Blocks** | **~5–8m** | Heimdall validator checkpoint milestones |
| **Base** | `Domain 6` | **~200 Blocks** | **~7–10m** | OP Stack L1 batch posting finality |
| **Arbitrum One** | `Domain 3` | **~1000 Blocks** | **~10–12m** | Nitro sequencer L1 rollup batch posting |
| **Ethereum L1** | `Domain 0` | **64 Blocks** | **~12–15m** | 2 Casper FFG epochs for finality |

---

## 5. Authoritative Server-Side Pricing

Pricing is defined and enforced strictly on the server in [`lib/arcConfig.ts`](lib/arcConfig.ts) and registered in [`lib/endpoints.ts`](lib/endpoints.ts). Clients cannot manipulate price, recipient, asset, network, or scheme.

**16 Core Endpoints** are live, plus community-listed APIs on [`/marketplace`](https://nanoapigateway.online/marketplace):

| Endpoint | Price (USD) | USDC Atomic Units (6 Decimals) | Description |
| :--- | :--- | :--- | :--- |
| `/api/weather` | **$0.001** | `1000` | Real-time global meteorological data |
| `/api/crypto` | **$0.001** | `1000` | Live cryptocurrency market quotes |
| `/api/crypto-price` | **$0.001** | `1000` | Live cryptocurrency prices with exchange fallback |
| `/api/news` | **$0.002** | `2000` | Breaking financial & technology headlines |
| `/api/ai-summary` | **$0.005** | `5000` | Real-time LLM document synthesis |
| `/api/translate` | **$0.003** | `3000` | Real-time multi-lingual translation |
| `/api/token-info` | **$0.001** | `1000` | Live on-chain ERC-20 introspection on Arc |
| `/api/chat` | **$0.0001** | `100` | Autonomous conversational agent inference |
| `/api/dex-pair` | **$0.001** | `1000` | DexScreener pair price, liquidity & volume |
| `/api/market` | **$0.001** | `1000` | CoinGecko market cap, price & 24h change |
| `/api/gas` | **$0.001** | `1000` | Live EVM gas tracker (Arc, Base, Ethereum) |
| `/api/fx` | **$0.001** | `1000` | ECB foreign exchange rates via Frankfurter |
| `/api/fear-greed` | **$0.001** | `1000` | Daily Crypto Fear & Greed Index |
| `/api/wallet` | **$0.001** | `1000` | On-chain native & USDC wallet balance |
| `/api/time` | **$0.0005** | `500` | Authoritative world time for any IANA timezone |
| `/api/country` | **$0.0005** | `500` | Country metadata, currencies & population |

---

## 6. Settlement IDs vs. Blockchain Transaction Hashes

Understanding Circle Gateway settlement identifiers:

- **Settlement ID (`set_...`)**: Returned when payments are verified and settled through Circle Gateway's off-chain batching facilitator. These represent cryptographically finalized transfers within the Gateway Unified Balance ledger before or during on-chain batching.
- **Transaction Hash (`0x...`)**: Generated when an on-chain state transition occurs directly on Arc Mainnet (such as an initial Gateway deposit transfer, a direct on-chain EIP-3009 transfer, or a batch settlement checkpoint).

The NanoAPI Gateway transaction feed explicitly differentiates between `[GATEWAY BATCHED]` settlement IDs and `[ARC ON-CHAIN]` transaction hashes. It never fabricates fake transaction hashes.

---

## 7. Replay Protection & Persistent Database

Payment records and nonces are persisted in an ACID JSON database with concurrency locks ([`lib/db.ts`](file:///f:/ARC%20Ai%20Project%20x402/nanoapigateway/lib/db.ts)):

- **Nonce Replay Prevention**: Every EIP-712/EIP-3009 authorization nonce is verified against past processed transactions. If an authorization nonce has been used previously, the request is immediately rejected with HTTP 402/400.
- **Cold-Start Resilience**: Payment records survive serverless cold starts, container restarts, and deployments in `./data/gateway_db.json`.
- **Concurrency Safety**: In-flight requests lock the database mutex to ensure zero race conditions or double charges.

---

## 8. Environment Configuration

Copy `.env.example` to `.env.local` to configure the environment:

```bash
cp .env.example .env.local
```

### Key Environment Variables
```env
# Arc Mainnet (Public)
NEXT_PUBLIC_ARC_CHAIN_ID=5042
NEXT_PUBLIC_ARC_RPC=https://rpc.mainnet.arc.io
NEXT_PUBLIC_ARC_EXPLORER=https://explorer.arc.io
NEXT_PUBLIC_ARC_USDC_CONTRACT=0x3600000000000000000000000000000000000000
NEXT_PUBLIC_GATEWAY_WALLET=0x77777777Dcc4d5A8B6E418Fd04D8997ef11000eE
NEXT_PUBLIC_GATEWAY_DOMAIN=26

# Server Privileged Settings
PAYMENT_RECEIVER_ADDRESS=0xYourArcMainnetAddress
CIRCLE_GATEWAY_API_URL=https://gateway-api.circle.com
MAX_SINGLE_PAYMENT_USDC=1.0
MAX_DAILY_SPEND_USDC=10.0

# External API Providers (honest upstream errors if omitted)
OPENWEATHER_API_KEY=
NEWS_API_KEY=
GEMINI_API_KEY=
GROQ_API_KEY=
```

---

## 9. Installation, Validation & Testing

### Installation
```bash
npm install
```

### Typecheck & Lint
```bash
npm run typecheck
npm run lint
```

### Production Build
```bash
npm run build
```

### Automated Test Suite
To execute the automated test suite testing live Arc RPC, Circle Gateway, x402 V2 challenges, rejection security, and persistent database:
```bash
# In terminal 1: Start production server
npm run start

# In terminal 2: Run automated test suite
npm test
```

---

## 10. Security, Privacy & Credential Hygiene

- **Server-Side Payment Verification:** Every paid request is verified server-side against Arc Mainnet RPC (`direct-arc`) or Circle Gateway Facilitator (`https://gateway-api.circle.com/v1/x402/settle`).
- **Marketplace Secret Encryption:** Provider upstream keys are encrypted at rest with AES-256-GCM (`MARKETPLACE_ENCRYPTION_KEY`), injected only server-side, and stripped from responses and logs.
- **No Secrets in Frontend:** `NEXT_PUBLIC_` variables are strictly restricted to public parameters (Chain ID 5042, RPC URL, Explorer URL, Token Contract, Gateway Wallet).
- **Fail-Honest External APIs:** If an upstream API provider key is missing, endpoints fail honestly with HTTP 502/503 rather than returning mock responses.
- **What We Never Ask For:** NanoAPI Gateway never asks for private keys, seed phrases, or full API keys in chat, email, or public forms.
- **Full Audit Report:** See [`docs/security-audit.md`](docs/security-audit.md).

---

## 11. Agent Discovery, MCP & Technical Documentation

- **Developer Docs & OpenAPI:** [`/docs`](https://nanoapigateway.online/docs) | [`/api/openapi.json`](https://nanoapigateway.online/api/openapi.json)
- **MCP Server (Streamable HTTP):** [`/api/mcp`](https://nanoapigateway.online/api/mcp) ([`README-MCP.md`](README-MCP.md), [`mcp.json`](mcp.json))
- **Agent Discovery:** [`/.well-known/x402`](https://nanoapigateway.online/.well-known/x402) | [`/.well-known/agent.json`](https://nanoapigateway.online/.well-known/agent.json) | [`/llms.txt`](https://nanoapigateway.online/llms.txt)
- **API Marketplace & Provider Console:** [`/marketplace`](https://nanoapigateway.online/marketplace) | [`/provider`](https://nanoapigateway.online/provider)
- **Implementation Plan & Changelog:** [`IMPLEMENTATION_PLAN.md`](IMPLEMENTATION_PLAN.md) | [`CHANGELOG.md`](CHANGELOG.md)
- **External References:** [Circle Gateway Docs](https://developers.circle.com/gateway) | [x402 Protocol](https://x402.org) | [Arc Network Docs](https://docs.arc.io)

---

## 12. Future Roadmap & Ecosystem Milestones

### 🌟 Milestone 1: P2P AI API & Compute Rental Marketplace (DePIN Layer)
Turn idle AI compute and private API endpoints into an automated income stream while freeing users from expensive monthly SaaS subscriptions:
- **Provider Account & Node Registration:** Any developer or user can connect their Arc wallet, register their custom AI endpoints (self-hosted Ollama, vLLM, private GPU clusters, or specialized fine-tuned models), and set their custom pricing per request.
- **Zero-Subscription Consumer Renting:** Renters and AI agents **never pay monthly subscriptions** ($20–$50/mo lock-ins) or upfront commitments. They pay purely for their exact real-time consumption ($0.0001 USDC/request). If a user makes 3 calls, they pay for 3 calls—no recurring bills, no credit cards, no expiring credits.
- **Permissionless Compute Renting:** Autonomous AI agents discover and rent compute capacity on-demand. When an agent queries the endpoint, NanoAPI Gateway handles the x402 payment validation automatically.
- **Approval & Ledger-Backed Payouts:** New marketplace listings default to `MARKETPLACE_REQUIRE_APPROVAL=true` (`pending_approval` until operator approval, with same-origin `healthCheckUrl` validation and EIP-191 wallet signature auth for private non-live listings). Consumer payments deduct a 10% platform fee and record net 90% payouts in Postgres (`manual_review` until the operator configures a low-balance payout hot wallet). Owner-tested first-party `direct-arc` calls, owner-tested marketplace `direct-arc` listing/call (`NanoAPI Live Status Check`, `$0.001` gross / `$0.0009` net `manual_review`), and upstream `503` `manual_review` refund queuing are verified on Arc Mainnet (`0` external active users yet); automatic hot-wallet payouts/refunds and a fresh Circle Gateway `exact` mainnet test remain to be proven.
- **Totals, WalletConnect & Free Calls:** Exposes **25 paid endpoints** and **27 MCP tools** (2 free + 25 paid). Browser wallet connection supports injected wallets (MetaMask/Rabby/Trust) and WalletConnect QR when `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is configured (falling back gracefully when unset). Free newcomer calls are fully wired behind `FREE_CALLS_ENABLED=false` (operator-disabled by default; MCP stays paid-only).
- **Decentralized SLA & Uptime Staking:** Providers stake a small USDC bond; an automated health checker routes traffic only to high-performance, responsive nodes, creating a reliable, trustless market for decentralized AI compute.

### 🛠️ Milestone 2: Developer Middleware SDK (`@nanoapi/sdk`)
- Release lightweight npm and Python SDKs allowing Web2 & Web3 developers to paywall any Express, Next.js, or FastAPI endpoint with 2 lines of code (`app.use(nanoApiGuard({ price: '$0.001' }))`).

### 🤖 Milestone 3: Autonomous AI Agent Plugins (LangChain / ElizaOS / CrewAI)
- Native tools for autonomous agents to manage an Arc USDC micropayment allowance, allowing LLMs to autonomously pay for web browsing, search, and compute without human intervention.

### ⚡ Milestone 4: Dynamic Per-Token Streaming Billing
- Transition from fixed per-request pricing to real-time per-token / per-millisecond streaming micropayments for live LLM completions and media processing on Arc.

### 📦 Milestone 5: High-Frequency Settlement Rollups
- Aggregate millions of off-chain EIP-712 authorizations into periodic cryptographic batch settlements on Arc Mainnet, pushing per-request network overhead to near zero.

---

## License

Licensed under the [MIT License](LICENSE). Copyright (c) 2026 Md Raju Ahmed.


