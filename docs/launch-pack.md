# NanoAPI Gateway — Launch & Directory Pack (Prepare-Only)

> All submissions below are **prepare-only**. Review every URL and description, then submit manually from your own accounts.

## Quick Links
- **Live App:** https://nanoapigetway.vercel.app
- **MCP Endpoint (Streamable HTTP):** `https://nanoapigetway.vercel.app/api/mcp`
- **OpenAPI Spec:** https://nanoapigetway.vercel.app/api/openapi.json
- **x402 Discovery:** https://nanoapigetway.vercel.app/.well-known/x402
- **Agent Manifest:** https://nanoapigetway.vercel.app/.well-known/agent.json
- **Docs & Who Pays:** https://nanoapigetway.vercel.app/docs and https://nanoapigetway.vercel.app/docs/who-pays
- **GitHub Repo:** https://github.com/Dark-Brain07/nanoapigetway
- **MCP Registry Manifest:** `server.json` (`io.github.Dark-Brain07/nanoapi-gateway`)

## Core Facts (Verified)
- **Network:** Arc Mainnet (Chain ID `5042`, CAIP-2 `eip155:5042`)
- **Settlement:** Native 6-decimal USDC (`0x3600000000000000000000000000000000000000`) & Circle Gateway Domain `26`
- **Protocol:** x402 V2 (`exact` gasless EIP-712 + `direct-arc` on-chain)
- **MCP Tools:** 27 tools total (2 free discovery tools: `get_pricing`, `get_status` + 25 paid endpoints/bundles)
- **Pricing Range:** `$0.0001` – `$0.005` USDC per call (no subscriptions, no static API keys)
- **Test Suite Status:** `node scripts/test_x402_gateway.mjs` — 32/32 passed

---

## 1. Short One-Liner (Directories / Bio)
Pay-per-request AI & real-time crypto intelligence API gateway for autonomous agents using x402 V2, MCP, and sub-cent USDC micropayments on Arc Mainnet.

---

## 2. MCP Directory Listing (Official MCP Registry / Smithery / Glama / PulseMCP)
- **Name:** `nanoapi-gateway`
- **Namespace / ID:** `io.github.Dark-Brain07/nanoapi-gateway`
- **Transport:** `streamable-http`
- **Endpoint URL:** `https://nanoapigetway.vercel.app/api/mcp`
- **Category:** Finance / Crypto / Web3 / Developer Tools
- **Description:**
  NanoAPI Gateway exposes 27 MCP tools (2 free discovery tools and 25 pay-per-request endpoints) for autonomous AI agents. Agents can check token intel bundles (`/api/token-intel`, `$0.005`), fast GoPlus rug checks (`/api/rug-check`, `$0.002`), Solana wallet PnL (`/api/wallet-pnl`, `$0.005`), Solana whale transfers (`/api/whale-watch`, `$0.003`), perpetual funding rates (`/api/funding`, `$0.002`), trending DEX pairs (`/api/trending`, `$0.002`), combined Fear & Greed + 24h news sentiment (`/api/sentiment`, `$0.002`), live-data-grounded AI research briefs (`/api/research-summary`, `$0.005`), and an all-in-one market bundle (`/api/market-bundle`, `$0.005`). Every paid request settles per call in USDC on Arc Mainnet (Chain `5042`) or gaslessly via Circle Gateway Domain `26` using x402 V2.

---

## 3. Pre-Launch Checklist (Before Submitting Publicly)
- [ ] Push `agentic-upgrade` branch to GitHub (only when you approve).
- [ ] Confirm production Vercel deploy returns HTTP `402` on `/api/token-intel`, `/api/rug-check`, `/api/funding`, `/api/trending`, `/api/sentiment`, `/api/research-summary`, and `/api/market-bundle`.
- [ ] Confirm `https://nanoapigetway.vercel.app/api/mcp` `tools/list` returns 25 tools on production.
- [ ] *(Recommended before scaling traffic)* Complete Phase 5 Supabase Postgres migration (`DATABASE_URL` + `SECRET_ENCRYPTION_KEY`) so payments and replay checks survive serverless restarts.
- [ ] *(Optional)* Add `HELIUS_API_KEY` to unblock `/api/wallet-pnl` and `/api/whale-watch`.
- [ ] Submit manually in this exact order:
  1. Official MCP Registry (`server.json` via `mcp-publisher publish`)
  2. Glama
  3. mcp.so
  4. Smithery
  5. PulseMCP
  6. x402-list (`x402-list.com`)
  7. Coinbase CDP Bazaar
  8. Google Search Console (`sitemap.xml`)
  9. Circle / Arc Community Showcase

---

## 4. Admin Marketplace Approval Commands (`MARKETPLACE_REQUIRE_APPROVAL=true` by default)
New marketplace listings start in `pending_approval` and are hidden from `/marketplace` and `/api/marketplace/*` until approved. Set `ADMIN_API_SECRET` in Vercel Environment Variables (server-only) and run:
```bash
# Approve a listing (re-runs SSRF-safe health check before going live)
curl -X POST "https://nanoapigetway.vercel.app/api/admin/listings/<LISTING_ID>/approve" \
  -H "Authorization: Bearer $ADMIN_API_SECRET"

# Reject a listing
curl -X POST "https://nanoapigetway.vercel.app/api/admin/listings/<LISTING_ID>/reject" \
  -H "Authorization: Bearer $ADMIN_API_SECRET"
```

---

## 5. Custom Domain Note & Domain-Day File List
- **Is a custom domain required for Official MCP Registry?** **No.** With the `io.github.Dark-Brain07/nanoapi-gateway` namespace, `https://nanoapigetway.vercel.app/api/mcp` is valid under the MCP Registry schema. A custom domain is for branding and trust, not a technical blocker.
- **Exact files/settings to update on Domain Day:**
  1. **Vercel Env Var:** Set `NEXT_PUBLIC_APP_URL=https://your-new-domain.com` (automatically updates `app/sitemap.ts`, `app/robots.ts`, `app/layout.tsx` canonical/OG URL, `app/docs/page.tsx` curl examples, and `lib/wagmiConfig.ts` metadata).
  2. `server.json` — update `websiteUrl` and `remotes[0].url`.
  3. `mcp.json` — update `baseUrl`, `mcpEndpoint`, `documentation`, and `openApi`.
  4. `docs/launch-pack.md` — replace `https://nanoapigetway.vercel.app` with your new domain.

---

## 4. Environment Variable Guide — Owner Keys vs Provider Keys
- **Gateway Owner Keys (Vercel Env + `.env.local` only):**
  `NEXT_PUBLIC_APP_URL`, `PAYMENT_RECEIVER_ADDRESS`, `DATABASE_URL`, `SECRET_ENCRYPTION_KEY`, `ADMIN_API_SECRET`, `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`, `MARKETPLACE_REQUIRE_APPROVAL`, `FREE_CALLS_ENABLED`, `FREE_CALLS_PER_WALLET`, `FREE_CALLS_GLOBAL_DAILY_CAP`, `OPENWEATHER_API_KEY`, `NEWS_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `GOPLUS_APP_KEY`, `HELIUS_API_KEY`, and (later) `PAYOUT_HOT_WALLET_PRIVATE_KEY`, `PAYOUT_MAX_TX_USDC`, `PAYOUT_MAX_DAILY_USDC`.
- **Marketplace Provider Keys (Never in Vercel Env):**
  Stored encrypted with AES-256-GCM in the `provider_secrets` table (one row per listing), decrypted strictly in memory for a single upstream call, and never returned in API responses or logs.

---

## 5. Final Owner Launch Checklist (In Exact Order)

1. **[OWNER-ONLY — Optional] Buy Custom Domain:** Optional (`nanoapigetway.vercel.app` is valid for Official MCP Registry). If purchased, update `NEXT_PUBLIC_APP_URL`, `server.json`, `mcp.json`, and `docs/launch-pack.md`.
2. **[OWNER-ONLY] Set Vercel Environment Variables:** Add all production env vars in Vercel Project Settings:
   - Core & DB: `NEXT_PUBLIC_APP_URL`, `PAYMENT_RECEIVER_ADDRESS`, `DATABASE_URL`, `SECRET_ENCRYPTION_KEY`, `ADMIN_API_SECRET`
   - WalletConnect QR: `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (from `cloud.reown.com`)
   - Feature Flags: `MARKETPLACE_REQUIRE_APPROVAL=true`, `FREE_CALLS_ENABLED=false`, `FREE_CALLS_PER_WALLET=10`, `FREE_CALLS_GLOBAL_DAILY_CAP=300`
   - Upstream Keys: `OPENWEATHER_API_KEY`, `NEWS_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`, `GOPLUS_APP_KEY`, `HELIUS_API_KEY`
3. **[OWNER-ONLY] Back Up `SECRET_ENCRYPTION_KEY` Offline:** Store an encrypted offline backup; losing it makes existing `provider_secrets` rows unrecoverable.
4. **[OWNER-ONLY] Push & Deploy:** Push branch `agentic-upgrade` (or merge to `main`) to GitHub and deploy to Vercel Production.
5. **[OWNER-ONLY] Verify Live Production Endpoints:** Confirm HTTP 200 on `/api/mcp`, `/docs`, `/status`, and HTTP 402 on a paid endpoint (e.g. `/api/crypto-price?symbol=BTC`).
6. **[OWNER-ONLY] Run Real ~$1 USDC Settlement Test:** Fund a separate test wallet with ~$1 Arc USDC + gas and run `node scripts/test_real_settlement.mjs` to record a real Arc Mainnet settlement tx hash.
7. **[OWNER-ONLY] Configure Low-Balance Payout Hot Wallet:** Create a dedicated low-balance Arc payout wallet, fund only a small float, and set `PAYOUT_HOT_WALLET_PRIVATE_KEY`, `PAYOUT_MAX_TX_USDC`, and `PAYOUT_MAX_DAILY_USDC` in Vercel env.
8. **[OWNER-ONLY] Submit Directories & Registries in Order:**
   1. Official MCP Registry (`mcp-publisher publish`)
   2. Glama (`glama.ai/mcp/servers`)
   3. mcp.so (`mcp.so`)
   4. Smithery (`smithery.ai`)
   5. PulseMCP (`pulsemcp.com`)
   6. x402-list (`x402-list.com`)
   7. Coinbase CDP Bazaar
   8. Google Search Console (`sitemap.xml`)
