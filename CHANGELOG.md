# Changelog

All notable changes to **NanoAPI Gateway** during the Agentic Upgrade on branch `agentic-upgrade`.

## [2.2.0] — 2026-12-30

### Pre-Payment Validation, Native Arc USDC, Marketplace Proofs & Security Hardening
- **Pre-Payment Validation & Upstream Reliability (`25a5431`, `7b612e5`):** Moved parameter validation (`400`) and required API key checks (`503`) before `protectWithX402` across all 20 parameterized paid routes and `ApiCard.tsx`; normalized chain aliases (`eth` -> `ethereum`); added 30s receipt polling + retry backoff on `direct-arc`, Binance/Lingva/Groq fallbacks on CoinGecko/MyMemory, `upstreamConfig` status checks in `/api/status`, and `try/catch` fallback in `lib/quotaTracker.ts`.
- **Native Arc USDC & Marketplace Persistence (`4b456f9`, `1be5529`, `1073b28`, `3675279`):** Added native Arc USDC (`0xfffffffffffffffffffffffffffffffffffffffe`, 18-decimal) receipt verification alongside ERC-20 Arc USDC (`0x3600...0000`, 6-decimal); fixed `nonce` retry handling for previously failed non-settled records; wired idempotent `public.payouts` / `public.refunds` persistence and `callRecorded` single-count metrics in `app/api/marketplace/[providerId]/[endpoint]/route.ts`.
- **Verified Production Evidence (Owner-Tested, Wallet `0x194CCC94BD4d2302f85d9F711b38D4B34cF1aA3d`):**
  - First-party `direct-arc` mainnet USDC calls verified across `/api/weather`, `/api/crypto-price`, `/api/country`, `/api/wallet-pnl`, `/api/funding`, `/api/market`, `/api/gas`, `/api/dex-pair`, and `/api/fx`.
  - Marketplace listing `NanoAPI Live Status Check` (`7e659dc0-aa01-41d6-a584-96f11da6b85b`) approved and live (`callsSold: 1`, `successRate: 100`, gross `$0.001`, 10% fee `$0.0001`, 90% provider net `$0.0009`, payout `manual_review`).
  - Upstream `503` failure test (`0x26dcb32b...`) returned `HTTP 502` with `refundStatus: "manual_review"`, `refundTransactionHash: null`, `1` idempotent `public.refunds` row, and `0` payout rows.
- **Phase 6 Internal Security Fixes & License (`9a76763`):** Enforced same-origin `healthCheckUrl` on listing creation and admin approval, added EIP-191 wallet signature authentication (`lib/providerAuth.ts`) for non-live `providerWallet` queries, and added MIT `LICENSE` (`Copyright (c) 2026 Md Raju Ahmed`).

## [2.1.1] — 2026-12-29

### Real-Money `direct-arc` Website Test & Dashboard/Recording Truth Fix (2026-12-28–2026-12-29)
- **Verified `direct-arc` Mainnet USDC Calls (Website Playground):** Owner wallet `0x194CCC94BD4d2302f85d9F711b38D4B34cF1aA3d` executed real Arc Mainnet (`eip155:5042`) USDC transfers to `0xfd4960F33670f3477ebe817B184dd59fC4961437`, verified on Arc Mainnet RPC (`status=0x1`): `/api/weather` (`$0.001`, `0x492dc0cdaab0398bb139d9e210a45a6d4e2241d340a5f79b86734c931f21492a`), crypto market data (`$0.001`, `0xec17e564f69b5575d98953bb90aa321197b91a0f406c2badf67cab4b2e7f0fda`), `/api/funding` (`$0.002`, `0xe755c95e69327a39eafc4b8e1dbcc6e29b5926eb01eef665ebb3d0c5d27ce7ce`), `/api/wallet-pnl` (`$0.005`, `0xc406181e903915811635b8fedd5be619ad8abe431c7247ea9741ee8c8c570861`), and `/api/country` (`$0.0005`, `0xc7e687139177ac3e7e8c6c8204cfa6dba71e033a5b1950682a013aeb79354886`). Circle Gateway `exact` real-money test, marketplace provider payouts (`manual_review`), and real refunds remain to be proven.
- **Recording & Dashboard Truth Fixes:** Made Postgres authoritative when `DATABASE_URL` is configured (no silent swallowing of DB write errors), added `payer` update in `pgUpdatePaymentRecord`, removed redundant client `POST /api/transactions` duplicates in `ApiCard.tsx` and `app/chat/page.tsx`, added server-side deduplication by `settlementId`/`transactionHash`, added `cache: 'no-store'` in `TransactionFeed.tsx`, and filtered synthetic/test/burn/failed rows out of the public `/api/transactions` feed by default.
- **Docs Accuracy:** Fixed `docs/launch-pack.md` payout cap env var names to match `lib/marketplaceConfig.ts` (`MAX_PAYOUT_PER_TX_USDC`, `MAX_PAYOUT_DAILY_USDC`).

## [2.1.0] — 2026-12-16

### Finish-to-100% — Phase 6 (Docs & Discovery Honesty Pass, 2026-12-17)
- Updated `app/docs/page.tsx`, `app/docs/who-pays/page.tsx`, `app/llms.txt/route.ts`, `app/llms-full.txt/route.ts`, and `README.md` to accurately reflect: `FREE_CALLS_ENABLED=false` default + exact `GET /api/free-calls/nonce` & `X-Free-Call-*` header flow (13 eligible endpoints, MCP paid-only), `MARKETPLACE_REQUIRE_APPROVAL=true` default, queued `pending` / `manual_review` payouts until hot wallet is configured, `25` paid endpoints / `27` MCP tools, and WalletConnect QR graceful fallback.
- Added the ordered 8-step **Final Owner Launch Checklist** and complete Vercel env var list to `docs/launch-pack.md`.

### Finish-to-100% — Phase 5 (Dependency & Security Residual Cleanup, 2026-12-17)
- Patched `next` and `eslint-config-next` to `14.2.35` (verified `typecheck`, `lint`, `next build` exit `0`; broader `npm audit fix` reverted to avoid breaking `@coinbase/cdp-sdk` / `@solana/kit` inside `@wagmi/connectors`).
- Updated `docs/security-audit.md` with exact `npm audit` counts (`60` prod / `82` total), reachability & mitigation per direct High/Critical package, tracked Medium items status, and clean repo/git-history secret sweep (`153` files, `0` real secrets).

### Finish-to-100% — Phase 4 (Free Newcomer Calls Behind Feature Flag, 2026-12-17)
- Added `supabase/migrations/0006_free_newcomer_calls.sql` (`wallet_free_nonces`, `wallet_free_credits`, `free_call_daily_usage` with RLS enabled and 0 anon/public policies), applied to live Supabase.
- Implemented `lib/freeCallsConfig.ts` (`FREE_CALLS_ENABLED=false` default, `FREE_CALLS_PER_WALLET=10`, `FREE_CALLS_GLOBAL_DAILY_CAP=300`, strict first-party low-cost `FREE_CALLS_ALLOWLIST`), `lib/freeCalls.ts` (EIP-191 signature verification, single-use nonce consumption, commit-only-on-200), and `GET /api/free-calls/nonce`.
- Wired `verifyFreeCallHeaders()` into `lib/x402Server.ts` (first-party endpoints only when flag is ON) and `commitFreeCall()` into `lib/apiHelpers.ts`, `/api/weather`, `/api/crypto`, and `/api/crypto-price`.
- Documented Sybil/global-cap/kill-switch abuse controls in `docs/security-audit.md` and verified all 7 scenarios in `scripts/test_phase_4_free_calls.mjs` (7/7 passed).

### Finish-to-100% — Phase 3 (Mobile Screenshots, Layout Fixes & WalletConnect Audit, 2026-12-17)
- Added `puppeteer-core` devDependency and `scripts/verify_mobile_ui.mjs` capturing 12+1 real headless Chrome screenshots (`docs/verification/`, gitignored).
- Fixed mobile overflow/clipping found during inspection: `/add-funds` navbar & code pill (`398px -> 360px`), `/docs` container (`730px -> 360px`), and `/` `Arc Gas` metric grid (`368px -> 360px`).
- Verified WalletConnect graceful fallback modal (`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` missing -> no crash, clear notice, MetaMask/Rabby/Trust/Injected available).

### Finish-to-100% — Phase 2 (Marketplace Approval Mode ON + Admin Routes, 2026-12-17)
- Switched `MARKETPLACE_REQUIRE_APPROVAL` default to `true` (`lib/marketplaceConfig.ts`, `.env.example`), with `0005_marketplace_pending_approval.sql` applied to live Supabase.
- Added `lib/adminAuth.ts` (`crypto.timingSafeEqual` against `ADMIN_API_SECRET`, failing closed with HTTP `503` if unset) and `POST /api/admin/listings/[id]/approve` & `/reject` (approval re-runs SSRF-safe health check before going `live`).
- Documented admin approval curl usage in `docs/launch-pack.md`.
- Verified full listing lifecycle + payout `manual_review` queue + idempotent retry (`scripts/test_phase_2.mjs`, 5/5 passed with clean DB before/after counts).

### Finish-to-100% — Phase 1 (Apply Migration 0003 & Verify RLS, 2026-12-17)
- Applied `supabase/migrations/0003_payouts_refunds_llm.sql` to live Supabase (`listings.max_tokens`, `calls` token/cost columns, `payouts` retry/status columns + `ux_payouts_payment_id`, `public.refunds`).
- Verified Row Level Security (`rls_enabled: true`) on all 9 public tables (`calls`, `listings`, `payments`, `payouts`, `provider_quotas`, `provider_secrets`, `providers`, `rate_limits`, `refunds`) with `0` anon/public policies.
- Re-ran `scripts/test_phase_c.mjs` (`6/6`) and `scripts/test_marketplace_pg.mjs` against live schema.

### Audit Gap Fixes — Phase H (Free Newcomer Calls — Design Only)
- Skipped modifying the live `lib/x402Server.ts` payment flow; documented the `FREE_CALLS_ENABLED=false` + EIP-191 wallet-ownership + atomic Postgres credit design in `IMPLEMENTATION_PLAN.md` (`PARTIAL — awaiting owner decision`).

### Audit Gap Fixes — Phase G (Domain-Ready URLs)
- Added `APP_PUBLIC_URL` in `lib/arcConfig.ts` backed by `NEXT_PUBLIC_APP_URL` (default `https://nanoapigetway.vercel.app`).
- Replaced scattered hardcoded production URLs in `app/robots.ts`, `app/sitemap.ts`, `app/docs/page.tsx`, `app/layout.tsx`, and `lib/wagmiConfig.ts` with `APP_PUBLIC_URL`.
- Added `NEXT_PUBLIC_APP_URL` to `.env.example` and documented the exact Domain-Day file list + registry submission order in `docs/launch-pack.md`.

### Audit Gap Fixes — Phase F (UI, WalletConnect/QR & Mobile Prep)
- Added graceful WalletConnect/QR connector in `lib/wagmiConfig.ts` (`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` placeholder in `.env.example`, zero real ID committed).
- Updated `components/WalletConnector.tsx` to label WalletConnect as `QR Code / Mobile Wallet` and display a non-crashing setup notice when `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is unset.
- Split Edge-safe `lib/rateLimit.ts` from Postgres `lib/rateLimitPg.ts` to eliminate `pg` Edge Runtime warnings in `middleware.ts`.
- Verified `HTTP 200` across `/`, `/dashboard`, `/marketplace`, `/provider`, `/docs` and splash removal (`components/HomeWrapper.tsx`). Mobile 360px/390px visual screenshots marked `NOT VERIFIED` (Chrome DevTools remote debugging / Playwright unavailable locally).

### Audit Gap Fixes — Phase E (SSRF & Security Hardening)
- Added `lib/ssrf.ts` (`validateAndResolveUpstreamUrl`, `safeUpstreamFetch`) with DNS-rebinding protection (blocking private/reserved IPv4, IPv6, and `::ffff:` mapped IPs), `redirect: 'manual'` hop-by-hop re-validation (max 3 hops), and a `2 MB` response size cap; wired into `/api/marketplace/listings` and `/api/marketplace/[providerId]/[endpoint]`.
- Added strict `ids` query validation to `/api/crypto` and `/api/crypto-price`.
- Verified all SSRF vectors (localhost, `127.0.0.1`, `169.254.169.254`, DNS rebinding, redirect hop, oversized body) via `scripts/test_phase_e.mjs` (5/5 passed).
- Updated `docs/security-audit.md` with exact `npm audit --omit=dev` counts (`60` prod / `73` total transitive advisories) and Medium item tracking.

### Audit Gap Fixes — Phase D (Persisted Rate Limiting & Quota Tracking)
- Added `supabase/migrations/0004_rate_limits_and_quotas.sql` (`public.rate_limits`, `public.provider_quotas` with UTC daily reset) and applied to live Supabase.
- Added atomic Postgres-backed `checkRateLimitPersisted()` (`lib/rateLimit.ts`) and `canConsumeQuotaPersisted()`, `consumeQuotaPersisted()`, `getQuotaWarningsPersisted()` (`lib/quotaTracker.ts`).
- Wired `/api/status`, `/api/rug-check`, `/api/token-intel`, `/api/wallet-pnl`, `/api/whale-watch`, and `/api/marketplace/[providerId]/[endpoint]` to persisted Postgres counters.
- Verified simulated cold-start survival, rate-limit enforcement, and 80% quota warning in `scripts/test_phase_d.mjs` (2/2 passed).

### Audit Gap Fixes — Phase C (Fee Split, Payouts, Hybrid Refunds & LLM Token Caps)
- Added `lib/payoutService.ts` (`computeFeeSplitAtomic`, `executeProviderPayout`, `executeConsumerRefund`, `checkLlmTokenCap`) with 10% BigInt fee split, idempotency per `paymentId`, retry/backoff, and fail-closed `manual_review` when `PAYOUT_HOT_WALLET_PRIVATE_KEY` is unset or per-tx/daily caps are exceeded.
- Added deferred `exact` settlement (`deferExactSettlement`, `deferredExactSettle`, `abortDeferredExact`) in `lib/x402Server.ts` and wired Option 1 Gateway Escrow + Hybrid Refund + `maxTokens` cap into `app/api/marketplace/[providerId]/[endpoint]/route.ts`.
- Added migration `supabase/migrations/0003_payouts_refunds_llm.sql` (awaiting owner approval to apply to live Supabase).
- Documented fixed-price + `maxTokens` cap and deferred settlement in `/docs`.
- Added mocked unit tests (`scripts/test_phase_c.mjs`, 6/6 passed) and prepared `scripts/test_real_settlement.mjs` (not executed).

### Audit Gap Fixes — Phase B (Marketplace Database: JSON -> Supabase Postgres)
- Added idempotent migration `supabase/migrations/0002_marketplace_columns.sql` extending `listings` and `payouts` while preserving `payments(payment_id)` and `payments(nonce)` unique indexes; applied to live Supabase.
- Migrated `lib/marketplaceDb.ts` to Supabase Postgres (`providers`, `listings`, `provider_secrets`, `payouts`) as single source of truth when `DATABASE_URL` is configured (no JSON file created/required; JSON dual-write kept only for `payments` per 1-week B4.5 rule).
- Wired `pgRecordCall()` in `lib/x402Server.ts` and `lib/marketplaceDb.ts` to log `calls` (`endpoint`, `listing_id`, `payment_id`, `status`, `latency_ms`) without headers, secrets, or bodies.
- Added `MARKETPLACE_REQUIRE_APPROVAL=false` config flag in `lib/marketplaceConfig.ts` and `.env.example`.
- Verified live Supabase CRUD + ciphertext-only `provider_secrets` + `toPublicListing()` + report/delete cleanup with `data/marketplace_db.json` absent (`scripts/test_marketplace_pg.mjs`).

### Audit Gap Fixes — Phase A (Unified Encryption)
- Unified `lib/cryptoVault.ts` and `lib/secretCrypto.ts` onto `SECRET_ENCRYPTION_KEY` with strict 32-byte key validation (hex/base64, fail-closed) and `MARKETPLACE_ENCRYPTION_KEY` kept only as an optional fallback.
- Enforced AES-256-GCM with random 12-byte IV and verified 16-byte auth tag; updated `/api/marketplace/listings` and `/api/marketplace/[providerId]/[endpoint]` to import directly from `lib/secretCrypto.ts`.
- Documented key backup, loss/leak consequences, and manual rotation status (`NOT DONE`) in `/docs` and `docs/security-audit.md`.
- Added unit tests in `scripts/test_secret_crypto.mjs` (6/6 assertion groups passed).

## [2.0.0] — 2026-12-09

### Phase 1 — Foundation Fixes
- Removed hardcoded fallback Groq API key from `app/api/ai-summary/route.ts` and `app/api/chat/route.ts`; missing keys now return honest HTTP 503 errors.
- Removed mock `totalTokens = 148` initial state in `app/chat/page.tsx`.
- Unified gas fee constant (`ARC_ESTIMATED_GAS_USD`) in `lib/arcConfig.ts`.
- Added `/pricing`, `/privacy`, `/terms`, `/status` (`app/api/status/route.ts`), and shared `components/Footer.tsx` (`© 2026`).
- Fixed mobile viewport accessibility in `app/layout.tsx` and navbar truncation/wrapping.

### Phase 2 — Documentation, OpenAPI, and Agent Discovery
- Created `lib/endpoints.ts` as the single authoritative endpoint registry powering `/dashboard`, `/pricing`, `/docs`, `/api/openapi.json`, `/.well-known/x402`, `/.well-known/agent.json`, `/llms.txt`, `/llms-full.txt`, and `/api/mcp`.
- Added human documentation at `/docs` and interactive OpenAPI 3.1 explorer at `/docs/api`.

### Phase 3 — MCP Server (Model Context Protocol)
- Implemented Streamable HTTP MCP server at `/api/mcp` with free discovery tools (`get_pricing`, `get_status`) and paid tools mapped 1:1 to `ENDPOINT_REGISTRY` using the same x402 V2 verification flow.
- Added `mcp.json` and `README-MCP.md` setup instructions for Claude Desktop, Cursor, VS Code, and Gemini clients.

### Phase 4 — New Free Real-Time APIs
- Added 30–60s server-side TTL caching (`lib/cache.ts`) and shared response helper (`lib/apiHelpers.ts`).
- Implemented Batch A: `/api/dex-pair` ($0.001), `/api/market` ($0.001), `/api/gas` ($0.001), `/api/fx` ($0.001).
- Implemented Batch B: `/api/fear-greed` ($0.001), `/api/wallet` ($0.001), `/api/time` ($0.0005), `/api/country` ($0.0005).
- Updated `scripts/test_x402_gateway.mjs` to verify 402 challenges for all new endpoints.

### Phase 5 — API Marketplace
- Added `lib/marketplaceConfig.ts` (10% platform fee, `$0.001–$0.05` price bounds, SSRF URL validator), `lib/cryptoVault.ts` (AES-256-GCM secret encryption & redaction), and `lib/marketplaceDb.ts`.
- Extended `lib/x402Server.ts` with dynamic payee/pricing overrides (`X402DynamicOverride`).
- Built `/api/marketplace/listings`, `/api/marketplace/[providerId]/[endpoint]`, `/api/marketplace/payouts`, `/marketplace`, and `/provider`.

### Phase 6 — UI/UX Redesign
- Removed the blocking splash screen (`components/HomeWrapper.tsx`).
- Redesigned `/` with a clean dark layout, live x402 402-challenge tester (`components/LiveDemoCard.tsx`), and accurate metrics.
- Added `components/ConsumerStats.tsx` to `/dashboard` showing live Gateway balance, wallet calls made, and USDC spent.

### Phase 7 — Security & Privacy Audit
- Added sliding-window per-IP rate limiting (`lib/rateLimit.ts`, `middleware.ts`) and per-listing rate limits in the marketplace proxy.
- Hardened `lib/x402Server.ts` against malformed `BigInt` amounts and missing `nonce` / `signature` fields.
- Published `docs/security-audit.md` and added Security & Privacy documentation to `/docs`.

### Phase 8 — Publishing & Discovery Prep
- Added `app/robots.ts` and `app/sitemap.ts`.
- Prepared manual submission checklists in `docs/publishing/` (`mcp-listings.md`, `x402-listings.md`, `seo-and-discovery.md`, `launch-checklist.md`, `agent-sdks.md`).

### Phase 9 — Final QA & Handover
- Synchronized `README.md`, created `CHANGELOG.md`, and verified full build and test suite.
