import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { buildPaidResponse } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const CHAIN_ID_MAP: Record<string, string> = {
  ethereum: '1',
  eth: '1',
  bsc: '56',
  polygon: '137',
  arbitrum: '42161',
  base: '8453',
  optimism: '10',
  avalanche: '43114',
};

function isValidKey(val?: string): boolean {
  if (!val) return false;
  const trimmed = val.trim();
  return (
    trimmed.length > 10 &&
    trimmed !== 'placeholder' &&
    !trimmed.includes('get_free_from') &&
    !trimmed.includes('aB2cD')
  );
}

async function fetchLiveTokenSnapshot(address: string, chain: string) {
  const result: Record<string, any> = { address, chain };
  let gotData = false;

  // DexScreener live pair data
  try {
    const dexRes = await fetch(`https://api.dexscreener.com/latest/dex/tokens/${address}`, {
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });
    if (dexRes.ok) {
      const dexJson = await dexRes.json();
      const pairs = Array.isArray(dexJson?.pairs) ? dexJson.pairs : [];
      const matching = chain ? pairs.filter((p: any) => String(p.chainId || '').toLowerCase() === chain) : pairs;
      const best = (matching.length > 0 ? matching : pairs).sort(
        (a: any, b: any) => Number(b.liquidity?.usd || 0) - Number(a.liquidity?.usd || 0)
      )[0];
      if (best) {
        result.dex = {
          chain: best.chainId,
          symbol: best.baseToken?.symbol || null,
          name: best.baseToken?.name || null,
          priceUsd: best.priceUsd ? Number(best.priceUsd) : null,
          liquidityUsd: best.liquidity?.usd ? Number(best.liquidity.usd) : 0,
          volume24hUsd: best.volume?.h24 ? Number(best.volume.h24) : 0,
          priceChange24hPct: typeof best.priceChange?.h24 === 'number' ? best.priceChange.h24 : null,
          fdvUsd: typeof best.fdv === 'number' ? best.fdv : null,
        };
        gotData = true;
      }
    }
  } catch {
    // Non-fatal; GoPlus or news/sentiment may still succeed
  }

  // GoPlus security snapshot (only for supported EVM chains)
  const chainId = CHAIN_ID_MAP[chain] || CHAIN_ID_MAP.base;
  if (chainId && /^0x[a-fA-F0-9]{40}$/.test(address)) {
    try {
      const headers: Record<string, string> = {};
      if (process.env.GOPLUS_APP_KEY && isValidKey(process.env.GOPLUS_APP_KEY)) {
        headers.Authorization = process.env.GOPLUS_APP_KEY;
      }
      const gpRes = await fetch(
        `https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${address.toLowerCase()}`,
        { signal: AbortSignal.timeout(4500), cache: 'no-store', headers }
      );
      if (gpRes.ok) {
        const gpJson = await gpRes.json();
        const sec = gpJson?.result?.[address.toLowerCase()];
        if (sec) {
          result.security = {
            isHoneypot: sec.is_honeypot === '1',
            isOpenSource: sec.is_open_source === '1',
            isMintable: sec.is_mintable === '1',
            buyTaxPct: sec.buy_tax ? Number(sec.buy_tax) * 100 : 0,
            sellTaxPct: sec.sell_tax ? Number(sec.sell_tax) * 100 : 0,
            holderCount: sec.holder_count ? Number(sec.holder_count) : null,
          };
          gotData = true;
        }
      }
    } catch {
      // Non-fatal
    }
  }

  return gotData ? result : null;
}

async function fetchLiveFearGreed() {
  try {
    const res = await fetch('https://api.alternative.me/fng/?limit=2', {
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const json = await res.json();
    const current = json?.data?.[0];
    if (!current) return null;
    const prev = json?.data?.[1];
    return {
      value: Number(current.value),
      classification: String(current.value_classification || 'Unknown'),
      previousValue: prev ? Number(prev.value) : null,
    };
  } catch {
    return null;
  }
}

async function fetchLiveNews(query: string) {
  const newsApiKey = process.env.NEWS_API_KEY;
  if (isValidKey(newsApiKey)) {
    try {
      const q = query || 'crypto OR bitcoin OR ethereum OR USDC';
      const since = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
      const res = await fetch(
        `https://newsapi.org/v2/everything?q=${encodeURIComponent(q)}&language=en&from=${encodeURIComponent(since)}&sortBy=publishedAt&pageSize=5&apiKey=${newsApiKey}`,
        { signal: AbortSignal.timeout(4500), cache: 'no-store' }
      );
      if (res.ok) {
        const json = await res.json();
        const articles = Array.isArray(json?.articles) ? json.articles : [];
        if (articles.length > 0) {
          return {
            source: 'NewsAPI',
            headlines: articles.slice(0, 5).map((a: any) => ({
              title: String(a.title || '').trim(),
              source: String(a.source?.name || 'NewsAPI'),
              publishedAt: String(a.publishedAt || ''),
            })),
          };
        }
      }
    } catch {
      // Fall through to CryptoCompare
    }
  }

  try {
    const ccRes = await fetch('https://min-api.cryptocompare.com/data/v2/news/?lang=EN', {
      signal: AbortSignal.timeout(4500),
      cache: 'no-store',
    });
    if (ccRes.ok) {
      const ccJson = await ccRes.json();
      const items = Array.isArray(ccJson?.Data) ? ccJson.Data : [];
      if (items.length > 0) {
        const lowered = query.toLowerCase();
        const filtered = lowered
          ? items.filter((i: any) => String(i.title || '').toLowerCase().includes(lowered))
          : items;
        const chosen = (filtered.length > 0 ? filtered : items).slice(0, 5);
        return {
          source: 'CryptoCompare News',
          headlines: chosen.map((i: any) => ({
            title: String(i.title || '').trim(),
            source: String(i.source_info?.name || i.source || 'CryptoCompare'),
            publishedAt: new Date(Number(i.published_on || 0) * 1000).toISOString(),
          })),
        };
      }
    }
  } catch {
    // No news available
  }

  return null;
}

async function runGroundedLlm(contextText: string): Promise<{ summary: string; model: string; estimatedCostUsd: string }> {
  const groqKey = isValidKey(process.env.GROQ_API_KEY) ? process.env.GROQ_API_KEY!.trim() : '';
  const geminiKey = isValidKey(process.env.GEMINI_API_KEY) ? process.env.GEMINI_API_KEY!.trim() : '';

  if (!groqKey && !geminiKey) {
    throw Object.assign(
      new Error('AI inference provider is not configured (GROQ_API_KEY or GEMINI_API_KEY required).'),
      { code: 'AI_PROVIDER_UNCONFIGURED' }
    );
  }

  const systemPrompt =
    'You are a crypto research analyst. Produce a crisp, factual research brief using ONLY the live data provided below. Do not invent numbers or cite outside knowledge. Structure into: Overview, Live Metrics/Signals, Risks & Sentiment, and Key Takeaway (max 220 words).';

  if (groqKey) {
    for (const model of ['llama-3.1-8b-instant', 'openai/gpt-oss-20b']) {
      try {
        const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${groqKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: contextText },
            ],
            temperature: 0.2,
            max_tokens: 350,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (res.ok) {
          const json = await res.json();
          const summary = String(json?.choices?.[0]?.message?.content || '').trim();
          if (summary) {
            return {
              summary,
              model: `groq/${model}`,
              estimatedCostUsd: '~$0.0001 - $0.0004 (LLM inference)',
            };
          }
        }
      } catch {
        // Try next model
      }
    }
  }

  if (geminiKey) {
    for (const model of ['gemini-flash-latest']) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: `${systemPrompt}\n\n${contextText}` }] }],
            }),
            signal: AbortSignal.timeout(8000),
          }
        );
        if (res.ok) {
          const json = await res.json();
          const summary = String(json?.candidates?.[0]?.content?.parts?.[0]?.text || '').trim();
          if (summary) {
            return {
              summary,
              model: `google/${model}`,
              estimatedCostUsd: '~$0.0002 - $0.0005 (LLM inference)',
            };
          }
        }
      } catch {
        // Fall through
      }
    }
  }

  throw Object.assign(new Error('All configured LLM providers failed to generate a grounded research summary.'), {
    code: 'LLM_UNAVAILABLE',
  });
}

async function handleResearchSummary(req: NextRequest) {
  const authResult = await protectWithX402(req, '/api/research-summary');
  if (!authResult.success) return authResult.response;

  let address = '';
  let chain = 'base';
  let topic = '';

  if (req.method === 'POST') {
    try {
      const body = await req.json();
      address = String(body.address || '').trim();
      chain = String(body.chain || 'base').trim().toLowerCase();
      topic = String(body.topic || '').trim();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
    }
  } else {
    const { searchParams } = new URL(req.url);
    address = (searchParams.get('address') || '').trim();
    chain = (searchParams.get('chain') || 'base').trim().toLowerCase();
    topic = (searchParams.get('topic') || '').trim();
  }

  if (!address && !topic) {
    return NextResponse.json(
      { error: 'Provide either a token `address` (0x...) or a `topic` (e.g. "Arc USDC" or "Solana DeFi").' },
      { status: 400 }
    );
  }

  // Gather live data first — never summarize from training data alone.
  const [tokenData, fearGreed, news] = await Promise.all([
    address ? fetchLiveTokenSnapshot(address, chain) : Promise.resolve(null),
    fetchLiveFearGreed(),
    fetchLiveNews(topic || ''),
  ]);

  const sources: string[] = [];
  if (tokenData?.dex) sources.push('DexScreener');
  if (tokenData?.security) sources.push('GoPlus Security');
  if (fearGreed) sources.push('alternative.me Fear & Greed');
  if (news) sources.push(news.source);

  if (sources.length === 0) {
    return NextResponse.json(
      {
        error: 'Live market, security, news, and sentiment feeds are currently unavailable. Refusing to summarize from training data alone.',
        code: 'LIVE_DATA_UNAVAILABLE',
      },
      { status: 503 }
    );
  }

  const contextLines = [
    `Subject: ${topic || address}`,
    tokenData ? `Live Token Snapshot: ${JSON.stringify(tokenData)}` : null,
    fearGreed
      ? `Market Sentiment Index: Fear & Greed ${fearGreed.value}/100 (${fearGreed.classification}, previous: ${fearGreed.previousValue ?? 'n/a'})`
      : null,
    news
      ? `Recent News Headlines (${news.source}):\n${news.headlines.map((h: any, i: number) => `${i + 1}. ${h.title} (${h.source})`).join('\n')}`
      : null,
  ].filter(Boolean);

  try {
    const llm = await runGroundedLlm(contextLines.join('\n\n'));
    return buildPaidResponse(
      {
        subject: topic || address,
        groundedOnlyInLiveData: true,
        model: llm.model,
        estimatedLlmCostUsd: llm.estimatedCostUsd,
        summary: llm.summary,
        sources,
        liveData: {
          token: tokenData,
          fearGreed,
          newsHeadlines: news?.headlines || [],
        },
      },
      authResult,
      false
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        error: err?.message || 'LLM provider unavailable for research summary.',
        code: err?.code || 'LLM_UNAVAILABLE',
      },
      { status: 503 }
    );
  }
}

export async function POST(req: NextRequest) {
  return handleResearchSummary(req);
}

export async function GET(req: NextRequest) {
  return handleResearchSummary(req);
}
