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
  const address = (searchParams.get('address') || '').trim();
  const chain = (searchParams.get('chain') || 'solana').trim().toLowerCase();

  if (chain !== 'solana' && chain !== 'sol') {
    return NextResponse.json(
      { error: 'Currently only chain=solana is supported for Wallet PnL.', code: 'UNSUPPORTED_CHAIN' },
      { status: 400 }
    );
  }

  if (!BASE58_RE.test(address)) {
    return NextResponse.json(
      { error: 'Valid Solana base58 wallet address is required.' },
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

  const creditCost = 200;
  if (!(await canConsumeQuotaPersisted('helius', creditCost))) {
    return NextResponse.json(
      { error: 'Daily Helius free-tier credit guardrail reached. Try again tomorrow.', code: 'QUOTA_EXHAUSTED' },
      { status: 503 }
    );
  }

  const authResult = await protectWithX402(req, '/api/wallet-pnl');
  if (!authResult.success) return authResult.response;

  try {
    const { data, cached } = await getOrSetCache(`wallet-pnl:solana:${address}`, 45, async () => {
      await consumeQuotaPersisted('helius', creditCost);

      const [dasRes, txRes] = await Promise.all([
        fetch(`https://mainnet.helius-rpc.com/?api-key=${heliusKey}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            jsonrpc: '2.0',
            id: 'wallet-pnl',
            method: 'getAssetsByOwner',
            params: {
              ownerAddress: address,
              page: 1,
              limit: 50,
              displayOptions: {
                showFungible: true,
                showNativeBalance: true,
              },
            },
          }),
          signal: AbortSignal.timeout(6000),
          cache: 'no-store',
        }),
        fetch(
          `https://api.helius.xyz/v0/addresses/${address}/transactions?api-key=${heliusKey}&limit=25`,
          {
            signal: AbortSignal.timeout(6000),
            cache: 'no-store',
          }
        ),
      ]);

      if (!dasRes.ok) {
        throw new Error(`Helius DAS RPC returned HTTP ${dasRes.status}`);
      }

      const dasJson = await dasRes.json();
      if (dasJson?.error) {
        throw new Error(dasJson.error.message || 'Helius DAS RPC error');
      }

      const result = dasJson?.result || {};
      const nativeBal = result.nativeBalance || {};
      const solAmount = typeof nativeBal.lamports === 'number' ? nativeBal.lamports / 1e9 : 0;
      const solUsd = typeof nativeBal.total_price === 'number' ? nativeBal.total_price : 0;

      const items: any[] = Array.isArray(result.items) ? result.items : [];
      const holdings: Array<{
        symbol: string;
        name: string;
        mint: string;
        balance: number;
        priceUsd: number | null;
        valueUsd: number;
      }> = [];

      if (solAmount > 0) {
        holdings.push({
          symbol: 'SOL',
          name: 'Solana',
          mint: 'So11111111111111111111111111111111111111112',
          balance: Number(solAmount.toFixed(6)),
          priceUsd: typeof nativeBal.price_per_sol === 'number' ? nativeBal.price_per_sol : null,
          valueUsd: Number(solUsd.toFixed(2)),
        });
      }

      let tokenUsdSum = 0;
      for (const item of items) {
        const ti = item?.token_info;
        if (!ti) continue;
        const decimals = Number(ti.decimals || 0);
        const rawBal = Number(ti.balance || 0);
        const balance = decimals > 0 ? rawBal / Math.pow(10, decimals) : rawBal;
        const valueUsd = typeof ti.price_info?.total_price === 'number' ? ti.price_info.total_price : 0;
        const priceUsd = typeof ti.price_info?.price_per_token === 'number' ? ti.price_info.price_per_token : null;
        tokenUsdSum += valueUsd;

        if (balance > 0) {
          holdings.push({
            symbol: String(ti.symbol || item?.content?.metadata?.symbol || 'UNKNOWN'),
            name: String(item?.content?.metadata?.name || ti.symbol || 'SPL Token'),
            mint: String(item.id || ''),
            balance: Number(balance.toFixed(6)),
            priceUsd,
            valueUsd: Number(valueUsd.toFixed(2)),
          });
        }
      }

      holdings.sort((a, b) => b.valueUsd - a.valueUsd);

      const txs: any[] = txRes.ok ? await txRes.json() : [];
      const thirtyDaysAgoSec = Math.floor(Date.now() / 1000) - 30 * 24 * 60 * 60;
      let netSolFlow30d = 0;
      let swapCount30d = 0;
      const counterpartyCounts = new Map<string, number>();

      for (const tx of Array.isArray(txs) ? txs : []) {
        const ts = Number(tx?.timestamp || 0);
        if (ts >= thirtyDaysAgoSec) {
          if (tx.type === 'SWAP') swapCount30d += 1;
          for (const nt of Array.isArray(tx.nativeTransfers) ? tx.nativeTransfers : []) {
            const amtSol = Number(nt.amount || 0) / 1e9;
            if (nt.toUserAccount === address) {
              netSolFlow30d += amtSol;
              if (nt.fromUserAccount) {
                counterpartyCounts.set(nt.fromUserAccount, (counterpartyCounts.get(nt.fromUserAccount) || 0) + 1);
              }
            } else if (nt.fromUserAccount === address) {
              netSolFlow30d -= amtSol;
              if (nt.toUserAccount) {
                counterpartyCounts.set(nt.toUserAccount, (counterpartyCounts.get(nt.toUserAccount) || 0) + 1);
              }
            }
          }
          for (const tt of Array.isArray(tx.tokenTransfers) ? tx.tokenTransfers : []) {
            if (tt.fromUserAccount === address && tt.toUserAccount) {
              counterpartyCounts.set(tt.toUserAccount, (counterpartyCounts.get(tt.toUserAccount) || 0) + 1);
            } else if (tt.toUserAccount === address && tt.fromUserAccount) {
              counterpartyCounts.set(tt.fromUserAccount, (counterpartyCounts.get(tt.fromUserAccount) || 0) + 1);
            }
          }
        }
      }

      const solPrice = typeof nativeBal.price_per_sol === 'number' ? nativeBal.price_per_sol : 0;
      const estimatedRealizedSolPnlUsd = solPrice > 0 ? Number((netSolFlow30d * solPrice).toFixed(2)) : null;

      const topCounterparties = Array.from(counterpartyCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([counterparty, interactions]) => ({ address: counterparty, interactions }));

      return {
        chain: 'solana',
        address,
        source: 'Helius DAS + Enhanced Transactions',
        totalPortfolioUsd: Number((solUsd + tokenUsdSum).toFixed(2)),
        holdingsCount: holdings.length,
        holdings: holdings.slice(0, 20),
        realizedPnl30d: {
          netSolFlow30d: Number(netSolFlow30d.toFixed(6)),
          estimatedSolFlowUsd: estimatedRealizedSolPnlUsd,
          swapCount30d,
          sampledTransactions: Array.isArray(txs) ? txs.length : 0,
        },
        topCounterparties,
      };
    });

    return buildPaidResponse(data, authResult, cached);
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Failed to compute Solana wallet PnL', code: 'UPSTREAM_ERROR' },
      { status: 502 }
    );
  }
}
