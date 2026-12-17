# NanoAPI Gateway — Security & Privacy Audit

**Audit Date:** 2026-12-09  
**Branch:** `agentic-upgrade`  
**Scope:** Core x402 gateway (`lib/x402Server.ts`, `lib/db.ts`, `middleware.ts`), AI/data API routes, and the API Marketplace (`lib/cryptoVault.ts`, `lib/marketplaceConfig.ts`, `lib/marketplaceDb.ts`, `app/api/marketplace/*`).

---

## 1. Secret Handling
- **Server-Only Env Vars:** `PAYMENT_RECEIVER_ADDRESS`, `DATABASE_URL`, `SECRET_ENCRYPTION_KEY`, `HELIUS_API_KEY`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `OPENWEATHER_API_KEY`, `NEWS_API_KEY`, `COINGECKO_API_KEY`, `CIRCLE_API_KEY`. None are prefixed with `NEXT_PUBLIC_`.
- **Hardcoded Key Removed (Fixed in Phase 1):** Previously, `app/api/ai-summary/route.ts` and `app/api/chat/route.ts` contained a hardcoded `fallbackGroq` key. Both were removed; missing keys now return HTTP 503 honestly.
- **Unified Provider Secrets (`lib/secretCrypto.ts`, `lib/cryptoVault.ts` re-export):**
  - Unified on `SECRET_ENCRYPTION_KEY` (strictly validated 32-byte key in 64-char hex or base64; fails closed if missing or malformed; `MARKETPLACE_ENCRYPTION_KEY` kept only as an optional legacy fallback).
  - Encrypted at rest with **AES-256-GCM** using a fresh random 12-byte IV per secret and verified 16-byte authentication tag.
  - Never returned in `GET /api/marketplace/listings` or `/api/marketplace/[providerId]/[endpoint]`. Only `secretLast4` (`...ab12`) is shown in `/provider`.
  - `redactSecretsFromString()` strips any decrypted secret from upstream responses and error messages before returning to consumers.
  - **Key Loss & Rotation:** If `SECRET_ENCRYPTION_KEY` is lost, stored provider secrets are permanently unrecoverable; if leaked with DB, stored provider keys are decryptable. Automated key rotation is `NOT DONE` (manual procedure documented in `/docs`).

## 2. Payment Verification (`lib/x402Server.ts`)
- **Authoritative Server Pricing:** Prices are read strictly from `lib/arcConfig.ts` (or validated `marketplaceDb.ts` listing). Client-supplied amounts below `requiredAtomic` are rejected with HTTP 402 (`INSUFFICIENT_AMOUNT`).
- **Recipient & Self-Transfer Checks:** `authorization.to` must match `seller`; `authorization.from === seller` is rejected with HTTP 400 (`SELF_TRANSFER_NOT_ALLOWED`).
- **Hardening Applied (Phase 7):**
  - **Fixed (High):** Wrapped `BigInt(authorization.value)` in `try/catch` so malformed non-numeric values return HTTP 400 (`INVALID_AMOUNT`) instead of an unhandled 500.
  - **Fixed (High):** Required explicit `signature` and `authorization.nonce` on Rail 2 (`exact`) so omitting `nonce` cannot bypass replay protection.

## 3. Replay Protection (`lib/db.ts` + `lib/x402Server.ts`)
- **Direct Arc (`direct-arc`):** Transaction hashes are keyed as `direct_arc_${txHash}` in `processedNonces`. Reusing a settled `txHash` on another endpoint returns HTTP 409 (`PAYMENT_REPLAY_REJECTED`).
- **Circle Gateway (`exact`):** `authorization.nonce` is checked via `isPaymentReplayed(nonce)` before calling `/v1/x402/settle` and persisted under a write mutex (`withWriteLock`) in `data/gateway_db.json`.

## 4. Input Validation & SSRF Protection
- **DNS-Rebinding & Redirect SSRF Protection (`lib/ssrf.ts`):**
  - `validateAndResolveUpstreamUrl()` restricts `upstreamUrl` and `healthCheckUrl` to `http://` or `https://`, blocks `localhost`, `127.0.0.1`, `0.0.0.0`, `::1`, `.local`, `.internal`, `metadata.google.internal`, and `169.254.169.254`, AND resolves DNS (`dns.lookup(..., { all: true })`) to block all private/reserved IPv4 (`10.x`, `127.x`, `169.254.x`, `172.16-31.x`, `192.168.x`, `100.64/10` CGNAT) and IPv6 (`::1`, `fc00::/7`, `fe80::/10`, `::ffff:10.x/127.x` IPv4-mapped) addresses.
  - `safeUpstreamFetch()` enforces `redirect: 'manual'`, re-validates DNS on every redirect hop (max `3` redirects), and caps upstream response size at `2 MB` (`MAX_UPSTREAM_RESPONSE_BYTES`).
- **Paid Endpoint Input Validation:** All paid endpoints validate addresses, chains, symbols, IANA timezones, ISO codes, or CoinGecko `ids` (`^[a-z0-9,-]{1,120}$` added in `/api/crypto` and `/api/crypto-price`), returning HTTP `400` on invalid inputs.

## 5. Rate Limiting & Abuse (`lib/rateLimit.ts`, `lib/quotaTracker.ts`, `lib/freeCalls.ts`, `middleware.ts`)
- **Edge IP Guard:** `middleware.ts` enforces `120 req/min` per IP returning HTTP `429` with `Retry-After`.
- **Persisted Rate Limits & Quotas (Phase D):** Marketplace proxy rate limits (`rate_limits` table) and GoPlus/Helius daily UTC quotas (`provider_quotas` table) are persisted in Supabase Postgres so limits survive serverless cold starts.
- **Free Newcomer Calls Abuse Controls (`lib/freeCalls.ts`, default `FREE_CALLS_ENABLED=false`):**
  - **Wallet rotation / Sybil risk:** An attacker could generate many wallets to claim `FREE_CALLS_PER_WALLET` (10) calls each.
  - **Mitigations:** (1) Single-use EIP-191 signed nonce (`wallet_free_nonces`, 5-min expiry, atomic consumption), (2) strict server-side allowlist (`FREE_CALLS_ALLOWLIST` — zero LLM, Helius, or marketplace endpoints), (3) global UTC daily cap (`FREE_CALLS_GLOBAL_DAILY_CAP=300`) bounding the operator's worst-case daily upstream cost, (4) per-wallet & per-IP rate limits (`10/min`), and (5) instant kill-switch via `FREE_CALLS_ENABLED=false` in env.

## 6. Provider Abuse Controls
- Providers must check ownership/resale rights (`ownsRightToResell === true`) before listing.
- Automated health check must return HTTP 200 within `timeoutMs` before a listing goes `live`.
- Consumers can flag listings via `PATCH /api/marketplace/listings` (`action: 'report'`); listings reaching 3 reports are automatically moved to `flagged` status.

## 7. Consumer Privacy
- Wallet-only authentication: no email, password, or credit card data is collected.
- Stored payment records contain only public wallet addresses, endpoint, USDC amount, nonce, settlement ID, and timestamp.
- **Note (Medium — Target: 2026-12-30):** Add an automated data retention/export endpoint for user-requested history deletion in a future release.

## 8. Dependency & Environment Audit
- `.env.example` contains only placeholder/public defaults—no live secrets.
- `next` and `eslint-config-next` patched to `14.2.35` (verified `typecheck`, `lint`, `next build` exit `0`). A broader `npm audit fix` was tested and reverted because it introduced a `@solana/kit` vs `@solana-program/system` export mismatch inside `@coinbase/cdp-sdk` / `@wagmi/connectors` that broke `next build`.
- `npm audit --omit=dev` (2026-12-17) reports **60** production vulnerabilities (`1` critical, `35` high, `17` moderate, `7` low; `82` total including devDeps: `2` critical, `51` high, `22` moderate, `7` low).
  - **Direct High/Critical Breakdown & Reachability:**
    - `next@14.2.35` (Critical/High/Moderate, fix requires `next@16.5.2` major): Advisories target self-hosted Windows/Image Optimizer AVIF/SVG RCE, Server Actions DoS, and rewrite SSRF. **Mitigation:** Deployed on Vercel (not self-hosted Windows), no untrusted `next/image` remotePatterns/SVG/AVIF processing, no Server Actions (App Router JSON APIs only), and no dynamic rewrite destinations.
    - `@circle-fin/adapter-viem-v2`, `@circle-fin/unified-balance-kit` (High, `fixAvailable: false` via `@ethersproject/*`, `@solana/web3.js`, `zod`): Server-side payment verification uses `viem` + direct Circle Gateway REST `fetch`, not untrusted Solana deserialization.
    - `@wagmi/connectors`, `@coinbase/x402`, `@x402/core`, `@x402/evm`, `x402-next` (High, major-version or breaking transitive upgrades): Wallet connectors run client-side; server-side x402 verification uses `lib/x402Server.ts` with explicit `viem` EIP-712 / RPC checks and strict input validation.
- **Secret Sweep (Phase 5):** Scanned `153` tracked files and the last `40` commits on `agentic-upgrade` for private keys (`0x` 64-hex), Postgres URLs with passwords, API keys (`sk-`, `gsk_`, `AIza`), `SECRET_ENCRYPTION_KEY`, `ADMIN_API_SECRET`, and JWTs. Result: **0 real secrets** (`2` benign placeholder matches on `.env.example` line 67 `postgresql://USER:PASSWORD@HOST:5432/postgres`).

---

## Summary
- **Critical Issues Open (Code):** `0`
- **High Issues Open (Code):** `0` (SSRF DNS-rebinding/redirects, persisted rate limits, unified AES-256-GCM encryption, and input validation all fixed & verified)
- **Medium Issues Open (Tracked):** `2`
  1. **Data retention / user-requested deletion endpoint:** Deferred to post-launch (`NOT DONE` — owner decision: implement `DELETE /api/provider/data` post-launch; currently documented in `/privacy` and `/docs`).
  2. **Transitive SDK & Next 14.2.x advisories (`60` prod / `82` total in `npm audit`):** Patched `next@14.2.35`; remaining advisories are either non-reachable in this architecture or require breaking major upgrades (`next@16`, `@wagmi/connectors@8`, `@circle-fin/*` upstream). **Next action:** Re-evaluate major upgrades after launch once Circle/x402 SDKs publish compatible releases.
