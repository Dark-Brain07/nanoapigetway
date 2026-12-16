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
- **Upstream URL Allowlisting (`lib/marketplaceConfig.ts`):** `validateUpstreamUrl()` restricts provider `upstreamUrl` and `healthCheckUrl` to `http://` or `https://` and blocks `localhost`, `127.0.0.1`, `0.0.0.0`, `::1`, `.local`, `.internal`, `metadata.google.internal`, and private IPv4 ranges (`10.x`, `169.254.x`, `172.16-31.x`, `192.168.x`).
- **Query/Body Validation:** New endpoints (`/api/dex-pair`, `/api/gas`, `/api/fx`, `/api/wallet`, `/api/time`, `/api/country`) validate chain slugs, 0x addresses, ISO currency/country codes, and IANA timezones before making outbound requests.

## 5. Rate Limiting & Abuse (`lib/rateLimit.ts`, `middleware.ts`)
- **Fixed (High):** Added sliding-window per-IP rate limiting (`120 req/min` per IP) in `middleware.ts` returning HTTP 429 with `Retry-After`.
- **Fixed (High):** Enforced per-listing `rateLimitPerMin` in `app/api/marketplace/[providerId]/[endpoint]/route.ts`.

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
- `npm audit --omit=dev` reports transitive high advisories inside `@circle-fin/adapter-viem-v2` and `@circle-fin/unified-balance-kit` (`@ethersproject/abi`, `@solana/web3.js`, `zod` with `fixAvailable: false` upstream). **Medium — Target: 2026-12-30:** Monitor `@circle-fin/*` SDK releases and upgrade when patched versions ship.

---

## Summary
- **Critical Issues Open:** `0`
- **High Issues Open:** `0` (all identified High issues fixed in Phases 1 & 7)
- **Medium Issues Tracked:** `2` (retention/deletion endpoint & upstream `@circle-fin/*` transitive deps)
