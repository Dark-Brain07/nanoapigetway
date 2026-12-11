import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface HeadlineItem {
  title: string;
  source: string;
  publishedAt: string;
  url: string;
}

async function fetchFearAndGreed() {
  const res = await fetch('https://api.alternative.me/fng/?limit=2', {
    signal: AbortSignal.timeout(4500),
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Fear & Greed upstream returned HTTP ${res.status}`);
  }
  const json = await res.json();
  const current = json?.data?.[0];
  const previous = json?.data?.[1];
  if (!current) {
    throw new Error('Invalid Fear & Greed payload');
  }
  const value = Number(current.value);
  const previousValue = previous ? Number(previous.value) : null;
  return {
    value,
    classification: String(current.value_classification || 'Unknown'),
    previousValue,
    delta: previousValue !== null ? value - previousValue : null,
    timestamp: new Date(Number(current.timestamp) * 1000).toISOString(),
  };
}

async function fetchCryptoHeadlines(): Promise<{ headlines: HeadlineItem[]; newsSource: string }> {
  const newsApiKey = process.env.NEWS_API_KEY;
  if (newsApiKey && newsApiKey !== 'placeholder' && !newsApiKey.includes('get_free_from')) {
    try {
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const res = await fetch(
        `https://newsapi.org/v2/everything?q=${encodeURIComponent('crypto OR bitcoin OR ethereum OR USDC')}&language=en&from=${encodeURIComponent(since)}&sortBy=publishedAt&pageSize=8&apiKey=${newsApiKey}`,
        { signal: AbortSignal.timeout(4500), cache: 'no-store' }
      );
      if (res.ok) {
        const json = await res.json();
        const articles = Array.isArray(json?.articles) ? json.articles : [];
        if (articles.length > 0) {
          return {
            newsSource: 'NewsAPI (24h Crypto)',
            headlines: articles.slice(0, 6).map((a: any) => ({
              title: String(a.title || '').trim(),
              source: String(a.source?.name || 'NewsAPI'),
              publishedAt: String(a.publishedAt || new Date().toISOString()),
              url: String(a.url || ''),
            })),
          };
        }
      }
    } catch {
      // Fall through to CryptoCompare public feed
    }
  }

  // Fallback: CryptoCompare free public news feed
  const ccRes = await fetch('https://min-api.cryptocompare.com/data/v2/news/?lang=EN', {
    signal: AbortSignal.timeout(4500),
    cache: 'no-store',
  });
  if (ccRes.ok) {
    const ccJson = await ccRes.json();
    const items = Array.isArray(ccJson?.Data) ? ccJson.Data : [];
    if (items.length > 0) {
      return {
        newsSource: 'CryptoCompare News',
        headlines: items.slice(0, 6).map((item: any) => ({
          title: String(item.title || '').trim(),
          source: String(item.source_info?.name || item.source || 'CryptoCompare'),
          publishedAt: new Date(Number(item.published_on || 0) * 1000).toISOString(),
          url: String(item.url || ''),
        })),
      };
    }
  }

  throw new Error('Unable to fetch 24h crypto news headlines');
}

function buildDeterministicLines(
  fg: { value: number; classification: string; delta: number | null },
  headlines: HeadlineItem[]
): { bias: 'bullish' | 'neutral' | 'bearish'; lines: string[] } {
  const joined = headlines.map((h) => h.title.toLowerCase()).join(' ');
  const bullWords = ['surge', 'rally', 'etf', 'inflow', 'bull', 'high', 'adoption', 'launch', 'approve', 'gain'];
  const bearWords = ['crash', 'hack', 'exploit', 'drop', 'sell', 'lawsuit', 'sec', 'liquidation', 'outflow', 'fear'];
  const bullHits = bullWords.filter((w) => joined.includes(w)).length;
  const bearHits = bearWords.filter((w) => joined.includes(w)).length;

  let bias: 'bullish' | 'neutral' | 'bearish' = 'neutral';
  if (fg.value >= 55 && bullHits >= bearHits) bias = 'bullish';
  else if (fg.value <= 40 || bearHits > bullHits + 1) bias = 'bearish';

  const deltaStr =
    fg.delta === null ? 'steady vs prior reading' : fg.delta >= 0 ? `up +${fg.delta} pts` : `down ${fg.delta} pts`;
  const topTitle = headlines[0]?.title || 'Mixed macro and digital-asset headlines';
  const secondTitle = headlines[1]?.title || 'Traders monitoring liquidity and majors';

  return {
    bias,
    lines: [
      `Index: Fear & Greed is ${fg.value}/100 (${fg.classification}, ${deltaStr}).`,
      `News: Lead 24h coverage highlights "${topTitle}" alongside "${secondTitle}".`,
      `Read: Combined index + news flow indicates a ${bias} short-term market posture.`,
    ],
  };
}

async function summarizeSentimentLines(
  fg: { value: number; classification: string; delta: number | null },
  headlines: HeadlineItem[]
): Promise<{ bias: 'bullish' | 'neutral' | 'bearish'; lines: string[]; summarizer: string }> {
  const fallback = buildDeterministicLines(fg, headlines);
  const groqKey = process.env.GROQ_API_KEY;
  if (!groqKey || groqKey === 'placeholder') {
    return { ...fallback, summarizer: 'rule-based' };
  }

  try {
    const prompt = [
      `Fear & Greed Index: ${fg.value}/100 (${fg.classification}, delta: ${fg.delta ?? 'n/a'}).`,
      'Last 24h crypto headlines:',
      ...headlines.map((h, i) => `${i + 1}. ${h.title} (${h.source})`),
      '',
      'Return ONLY 3 concise lines (no numbering, no markdown):',
      'Line 1: Fear & Greed reading and shift.',
      'Line 2: Key theme across these headlines.',
      'Line 3: Overall market posture (bullish, neutral, or bearish) and why.',
    ].join('\n');

    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${groqKey}`,
      },
      body: JSON.stringify({
        model: 'llama-3.1-8b-instant',
        messages: [
          { role: 'system', content: 'You are a concise crypto market analyst. Base your 3-line read strictly on the provided inputs.' },
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
        max_tokens: 180,
      }),
      signal: AbortSignal.timeout(4500),
    });

    if (res.ok) {
      const json = await res.json();
      const raw = String(json?.choices?.[0]?.message?.content || '').trim();
      const lines = raw
        .split(/\r?\n/)
        .map((l) => l.replace(/^[-*\d.)\s]+/, '').trim())
        .filter(Boolean)
        .slice(0, 3);
      if (lines.length === 3) {
        return { bias: fallback.bias, lines, summarizer: 'groq/llama-3.1-8b-instant' };
      }
    }
  } catch {
    // Fall back to deterministic summary
  }

  return { ...fallback, summarizer: 'rule-based' };
}

export async function GET(req: NextRequest) {
  const authResult = await protectWithX402(req, '/api/sentiment');
  if (!authResult.success) return authResult.response;

  try {
    const { data, cached } = await getOrSetCache('sentiment:crypto', 60, async () => {
      const [fearGreed, news] = await Promise.all([fetchFearAndGreed(), fetchCryptoHeadlines()]);
      const summary = await summarizeSentimentLines(fearGreed, news.headlines);

      return {
        fearGreed,
        sentimentBias: summary.bias,
        summaryLines: summary.lines,
        summaryText: summary.lines.join('\n'),
        summarizer: summary.summarizer,
        headlines: news.headlines,
        sources: ['alternative.me', news.newsSource],
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to compute market sentiment', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
