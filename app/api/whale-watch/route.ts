import { NextRequest, NextResponse } from 'next/server';
import { protectWithX402 } from '@/lib/x402Server';
import { getOrSetCache } from '@/lib/cache';
import { buildPaidResponse } from '@/lib/apiHelpers';
import { canConsumeQuotaPersisted, consumeQuotaPersisted } from '@/lib/quotaTracker';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const BASE58_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const token = (searchParams.get('token') || '').trim();
  const chain = (searchParams.get('chain') || 'solana').trim().toLowerCase();

  if (chain !== 'solana' && chain !== 'sol') {
    return NextResponse.json(
      { error: 'Currently only chain=solana is supported for Whale Watch.', code: 'UNSUPPORTED_CHAIN' },
      { status: 400 }
    );
  }

  if (!BASE58_RE.test(token)) {
    return NextResponse.json(
      { error: 'Valid Solana token mint address is required (e.g. EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v).' },
      { status: 400 }
    );
  }

  const heliusKey = (process.env.HELIUS_API_KEY || '').trim();
  if (!heliusKey || heliusKey === 'placeholder') {
    return NextResponse.json(
      { error: 'HELIUS_API_KEY is not configured on this server.', code: 'UPSTREAM_UNCONFIGURED' },
      { status: 503 }
    );
  }

  const creditCost = 110;
  if (!(await canConsumeQuotaPersisted('helius', creditCost))) {
    return NextResponse.json(
      { error: 'Daily Helius free-tier credit guardrail reached. Try again tomorrow.', code: 'QUOTA_EXHAUSTED' },
      { status: 503 }
    );
  }

  const authResult = await protectWithX402(req, '/api/whale-watch');
  if (!authResult.success) return authResult.response;

  try {
    const { data, cached } = await getOrSetCache(`whale-watch:solana:${token}`, 45, async () => {
      await consumeQuotaPersisted('helius', creditCost);

      const [txRes, holdersRes, dexRes] = await Promise.all([
        fetch(
          `https://api.helius.xyz/v0/addresses/${token}/transactions?api-key=${heliusKey}&limit=30`,
          { signal: AbortSignal.timeout(6000), cache: 'no-store' }
        ),
        fetch(`https://mainnet.helius-rpc.com/?api-key=${heliusKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 'top-holders',
            method: 'getTokenLargestAccounts',
            params: [token],
          }),
          signal: AbortSignal.timeout(6000),
          cache: 'no-store',
        }),
        fetch(`https://api.dexscreener.com/latest/dex/tokens/${token}`, {
          signal: AbortSignal.timeout(4500),
          cache: 'no-store',
        }),
      ]);

      if (!txRes.ok) {
        throw new Error(`Helius transactions API returned HTTP ${txRes.status}`);
      }

      const txs: any[] = await txRes.json();
      const holdersJson = holdersRes.ok ? await holdersRes.json() : null;
      const top10Accounts = new Set<string>(
        (holdersJson?.result?.value || []).slice(0, 10).map((a: any) => String(a.address || ''))
      );

      let priceUsd: number | null = null;
      let symbol: string | null = null;
      if (dexRes.ok) {
        const dexJson = await dexRes.json();
        const bestPair = Array.isArray(dexJson?.pairs) ? dexJson.pairs[0] : null;
        if (bestPair) {
          priceUsd = bestPair.priceUsd ? Number(bestPair.priceUsd) : null;
          symbol = bestPair.baseToken?.symbol || null;
        }
      }

      const transfers: Array<{
        signature: string;
        timestamp: string;
        fromWallet: string | null;
        toWallet: string | null;
        amount: number;
        usdValue: number | null;
        direction: 'buy' | 'sell' | 'transfer';
        isTop10Holder: boolean;
      }> = [];

      for (const tx of Array.isArray(txs) ? txs : []) {
        const tsIso = tx.timestamp ? new Date(Number(tx.timestamp) * 1000).toISOString() : new Date().toISOString();
        const isSwap = tx.type === 'SWAP';

        for (const tt of Array.isArray(tx.tokenTransfers) ? tx.tokenTransfers : []) {
          if (tt.mint !== token) continue;
          const amount = Number(tt.tokenAmount || 0);
          if (!Number.isFinite(amount) || amount <= 0) continue;

          const fromWallet = tt.fromUserAccount || null;
          const toWallet = tt.toUserAccount || null;
          const isTop10Holder = Boolean(
            (fromWallet && top10Accounts.has(fromWallet)) ||
              (toWallet && top10Accounts.has(toWallet)) ||
              (tt.fromTokenAccount && top10Accounts.has(tt.fromTokenAccount)) ||
              (tt.toTokenAccount && top10Accounts.has(tt.toTokenAccount))
          );

          let direction: 'buy' | 'sell' | 'transfer' = 'transfer';
          if (isSwap) {
            direction = tx.source ? 'buy' : 'sell';
            if (fromWallet && fromWallet === tx.feePayer) direction = 'sell';
            else if (toWallet && toWallet === tx.feePayer) direction = 'buy';
          }

          transfers.push({
            signature: String(tx.signature || ''),
            timestamp: tsIso,
            fromWallet,
            toWallet,
            amount: Number(amount.toFixed(4)),
            usdValue: priceUsd !== null ? Number((amount * priceUsd).toFixed(2)) : null,
            direction,
            isTop10Holder,
          });
        }
      }

      const largest10 = transfers.sort((a, b) => b.amount - a.amount).slice(0, 10);

      return {
        chain: 'solana',
        token,
        symbol,
        priceUsd,
        source: 'Helius Enhanced Transactions + RPC + DexScreener',
        top10HolderAccountCount: top10Accounts.size,
        largestTransfers: largest10,
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to fetch Solana whale transfers', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
