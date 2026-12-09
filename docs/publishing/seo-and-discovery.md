# SEO & Search Discovery Checklist

> **Status:** `robots.txt` (`app/robots.ts`) and `sitemap.xml` (`app/sitemap.ts`) are implemented in code. External submissions remain manual.

## Implemented On-Site
- `GET /robots.txt`: Allows indexing of `/`, `/dashboard`, `/marketplace`, `/provider`, `/pricing`, `/docs`, `/status`, `/llms.txt`, `/llms-full.txt`.
- `GET /sitemap.xml`: Lists all public pages.
- Open Graph & meta title/description configured in `app/layout.tsx`.

## Manual Actions After Production Deploy
1. **Google Search Console:** Verify `https://nanoapigetway.vercel.app` via HTML tag or DNS, then submit `https://nanoapigetway.vercel.app/sitemap.xml`.
2. **Public API Directories (APIs.guru / RapidAPI / PublicAPIs):**
   - **Title:** NanoAPI Gateway — Pay-Per-Request AI & Crypto APIs (x402 USDC)
   - **Spec URL:** `https://nanoapigetway.vercel.app/api/openapi.json`
   - **Auth:** HTTP 402 (x402 V2 USDC micropayments, no API keys required)
