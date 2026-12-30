import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse, handlePaidUpstreamFailure } from '@/lib/apiHelpers';

export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

const langCodeMap: Record<string, string> = {
  Spanish: 'es',
  French: 'fr',
  German: 'de',
  Chinese: 'zh',
  Japanese: 'ja',
  Hindi: 'hi',
  Arabic: 'ar',
  Russian: 'ru',
  Portuguese: 'pt',
  Bangla: 'bn',
  Bengali: 'bn',
  Italian: 'it',
};

async function handleTranslation(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const text = (searchParams.get('text') || '').trim();
  const targetLang = searchParams.get('targetLang') || 'Spanish';

  if (!text) {
    return NextResponse.json(
      { error: 'Parameter text is required for translation' },
      { status: 400 }
    );
  }

  const authResult = await protectWithX402(req, '/api/translate');
  if (!authResult.success) {
    return authResult.response;
  }

  const code = langCodeMap[targetLang] || targetLang.toLowerCase().slice(0, 2);

  try {
    const { data, cached } = await getOrSetCache(`translate:${code}:${text}`, 60, async () => {
      // 1. Primary: MyMemory
      try {
        const res = await fetch(
          `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|${code}`,
          { signal: AbortSignal.timeout(4500), cache: 'no-store' }
        );
        if (res.ok) {
          const json = await res.json();
          const translated = json?.responseData?.translatedText;
          if (translated && !String(translated).toUpperCase().includes('MYMEMORY WARNING')) {
            return {
              originalText: text,
              targetLanguage: targetLang,
              translation: translated,
              matchQuality: json.responseData.match,
              provider: 'MyMemory',
            };
          }
        }
      } catch {
        // fall through to Lingva / LLM fallback
      }

      // 2. Fallback: Lingva Translate
      try {
        const lingvaRes = await fetch(
          `https://lingva.ml/api/v1/en/${encodeURIComponent(code)}/${encodeURIComponent(text)}`,
          { signal: AbortSignal.timeout(4500), cache: 'no-store' }
        );
        if (lingvaRes.ok) {
          const lj = await lingvaRes.json();
          if (lj?.translation) {
            return {
              originalText: text,
              targetLanguage: targetLang,
              translation: lj.translation,
              provider: 'Lingva',
            };
          }
        }
      } catch {
        // fall through to Groq/Gemini fallback
      }

      // 3. Fallback: Groq or Gemini if configured
      const groqKey = process.env.GROQ_API_KEY?.trim();
      if (groqKey && groqKey !== 'placeholder' && !groqKey.includes('get_free_from')) {
        const gRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${groqKey}`,
          },
          body: JSON.stringify({
            model: 'llama-3.1-8b-instant',
            messages: [
              {
                role: 'user',
                content: `Translate the following English text to ${targetLang}. Reply ONLY with the translation:\n\n${text}`,
              },
            ],
            temperature: 0.1,
          }),
          signal: AbortSignal.timeout(6000),
        });
        if (gRes.ok) {
          const gj = await gRes.json();
          const out = gj?.choices?.[0]?.message?.content?.trim();
          if (out) {
            return {
              originalText: text,
              targetLanguage: targetLang,
              translation: out,
              provider: 'Groq',
            };
          }
        }
      }

      throw new Error('All translation upstreams failed or rate-limited');
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (error: any) {
    console.error('[Translate API] Translation failure:', error);
    return handlePaidUpstreamFailure(authResult, error.message || 'Translation service failure', 502);
  }
}

export async function GET(req: NextRequest) {
  return handleTranslation(req);
}

export async function POST(req: NextRequest) {
  return handleTranslation(req);
}
