# NanoAPI Gateway — API Key & Upstream Registry

Per **Addendum 4 (Section D3)** of `nanoapi-antigravity-master-prompt final.md`.
- **Rule:** Never invent keys, never hardcode keys, never put owner keys in frontend or git.
- **Owner keys** go in `.env.local` (local) and **Vercel → Settings → Environment Variables** (prod).
- **Marketplace provider keys** go ONLY in the encrypted `provider_secrets` Postgres table (never Vercel env).

| API Name | Endpoint | Upstream Provider | Upstream Docs URL | Plan | Key Required? | Rate Limit | Server Env Var | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Token Intel Bundle** | `POST /api/token-intel` | DexScreener + GoPlus Security | `https://docs.gopluslabs.io` | Free | Yes (GoPlus) + No (DexScreener) | 30K CU/day | `GOPLUS_APP_KEY`, `GOPLUS_APP_SECRET` (or `GOPLUS_API_KEY`) | Needs User Key (GoPlus) |
| **Rug Check** | `GET /api/rug-check` | GoPlus Security (+ DexScreener/RPC fallback) | `https://docs.gopluslabs.io` | Free | Yes (GoPlus) | 30K CU/day | `GOPLUS_APP_KEY`, `GOPLUS_APP_SECRET` | Needs User Key (GoPlus) |
| **Wallet PnL (Solana)** | `GET /api/wallet-pnl` | Helius Wallet API | `https://docs.helius.dev` | Free | Yes (Helius) | 1M credits/mo (200/call) | `HELIUS_API_KEY` | Ready (Set in `.env.local`) |
| **Whale Watch** | `GET /api/whale-watch` | Helius + DexScreener | `https://docs.helius.dev` | Free | Yes (Helius) + No (DexScreener) | 1M credits/mo (110/call) | `HELIUS_API_KEY` | Ready (Set in `.env.local`) |
| **Funding Rates** | `GET /api/funding` | Binance Futures / Bybit Public | `https://binance-docs.github.io/apidocs/futures/en/` | Free | No | Public IP limit | — | Ready (No Key) |
| **Trending Tokens** | `GET /api/trending` | DexScreener Token Boosts / Pairs | `https://docs.dexscreener.com` | Free | No | 60–300 req/min | — | Ready (No Key) |
| **Market Sentiment** | `GET /api/sentiment` | alternative.me + `/api/news` + LLM | `https://alternative.me/crypto/fear-and-greed-index/` | Free | `GROQ_API_KEY` / `GEMINI_API_KEY` (already set) | Cached 60s | `GROQ_API_KEY`, `GEMINI_API_KEY` | Ready (Set in `.env.local`) |
| **Research Summary** | `POST /api/research-summary` | Live Intel + Groq/Gemini LLM | `https://console.groq.com/docs` | Free/Paid | Yes (already set) | LLM TPM | `GROQ_API_KEY`, `GEMINI_API_KEY` | Ready (Set in `.env.local`) |
| **New Token Pairs** | `GET /api/new-pairs` | DexScreener Latest Profiles/Pairs | `https://docs.dexscreener.com` | Free | No | 60 req/min | — | Ready (No Key) |
| **Token Bundle** | `GET /api/token-bundle` | DexScreener + GeckoTerminal | `https://www.geckoterminal.com/dex-api` | Free | No | 30–60 req/min | — | Ready (No Key) |
| **Wallet Analysis** | `GET /api/wallet-analysis` | Arc/EVM RPC + DexScreener | `https://docs.arc.io` | Free | No | Public RPC | — | Ready (No Key) |
| **Whale Tracking** | `GET /api/whales` | DexScreener + EVM RPC | `https://docs.dexscreener.com` | Free | No | 60 req/min | — | Ready (No Key) |
| **Multi-Exchange Price Bundle** | `GET /api/price-bundle` | CoinGecko + Binance + DexScreener | `https://docs.coingecko.com` | Free | Optional (`COINGECKO_API_KEY`) | 10K calls/mo | `COINGECKO_API_KEY` | Ready (Public fallback) |
| **DeFi Bundle** | `GET /api/defi` | DefiLlama Public API | `https://defillama.com/docs/api` | Free | No | Generous | — | Ready (No Key) |
| **Wallet Risk Score** | `GET /api/wallet-risk` | On-chain RPC + GoPlus Address Security | `https://docs.gopluslabs.io` | Free | Optional (GoPlus) | 30K CU/day | `GOPLUS_APP_KEY` | Partial (RPC free) |
| **News Sentiment Bundle** | `GET /api/news-sentiment` | NewsAPI/HN + Groq/Gemini | `https://newsapi.org/docs` | Free | `NEWS_API_KEY`, `GROQ_API_KEY` (already set) | 100 req/day | `NEWS_API_KEY`, `GROQ_API_KEY` | Ready (Set in `.env.local`) |
| **Real-Time Web Search** | `GET /api/search` | Brave Search Free / DuckDuckGo | `https://brave.com/search/api/` | Free | `BRAVE_SEARCH_API_KEY` (2,000/mo free) | 2,000 req/mo | `BRAVE_SEARCH_API_KEY` | Needs User Key (Brave) or DDG fallback |
| **Earthquake Live Data** | `GET /api/earthquake` | USGS GeoJSON Feed | `https://earthquake.usgs.gov/fdsnws/event/1/` | Free | No | Generous | — | Ready (No Key) |
| **Hacker News Trending** | `GET /api/hn` | Hacker News Firebase API | `https://github.com/HackerNews/API` | Free | No | Generous | — | Ready (No Key) |
| **Database (Supabase)** | All persistence | Supabase Postgres | `https://supabase.com/docs` | Free | Yes (`DATABASE_URL`) | 500MB free | `DATABASE_URL` | Ready (Supabase Dual-Write Live) |
| **Secret Encryption** | Marketplace secrets | Node `crypto` AES-256-GCM | — | Free | Yes (32-byte key) | — | `SECRET_ENCRYPTION_KEY` | Ready (Set in `.env.local`) |
