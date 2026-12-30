'use client';
import { useEffect, useRef, useState } from 'react';
import { useAccount, usePublicClient, useSwitchChain, useWriteContract } from 'wagmi';
import { parseAbi } from 'viem';
import { ArrowUpRight, CheckCircle2, Loader2, ShieldAlert, Trash2, Zap } from 'lucide-react';
import { ARC_CHAIN_ID, ARC_USDC_CONTRACT } from '@/lib/arcConfig';
import { getExplorerForTx } from '@/lib/chainExplorers';
import {
  classifyMarketplacePayError,
  clearPendingMarketplacePayment,
  computeDisplayFeeSplit,
  loadPendingMarketplacePayment,
  PendingMarketplacePayment,
  savePendingMarketplacePayment,
  validateMarketplaceChallenge,
} from '@/lib/marketplacePayHelpers';

export interface MarketplacePublicListing {
  id: string;
  providerId: string;
  providerWallet: string;
  name: string;
  description: string;
  category: string;
  tags: string[];
  method: 'GET' | 'POST';
  proxyPath: string;
  paramsDescription: string;
  exampleRequest: string;
  priceUsdc: number;
  priceUsd: string;
  atomicAmount?: string;
  callsSold: number;
  successRate: number | null;
  avgLatencyMs: number | null;
  reportsCount: number;
}

interface Props {
  item: MarketplacePublicListing;
  onPaymentSettled: () => void;
  onReport: (id: string) => void;
}

interface PaySuccessState {
  data: unknown;
  txHash: string;
  grossAtomic: string;
  feeAtomic: string;
  netAtomic: string;
  payoutStatus: string;
}

export default function MarketplaceListingCard({ item, onPaymentSettled, onReport }: Props) {
  const { address, chain, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: ARC_CHAIN_ID });
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();

  const inFlightRef = useRef(false);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [paying, setPaying] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [pendingPayment, setPendingPayment] = useState<{
    record: PendingMarketplacePayment;
    isOld: boolean;
  } | null>(null);
  const [discardWarningOpen, setDiscardWarningOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [refundInfo, setRefundInfo] = useState<{ status: string; txHash?: string | null } | null>(null);
  const [successResult, setSuccessResult] = useState<PaySuccessState | null>(null);
  const [challengeOutput, setChallengeOutput] = useState<string | null>(null);

  const split = computeDisplayFeeSplit(item.priceUsdc);

  useEffect(() => {
    if (!address) {
      setPendingPayment(null);
      setDiscardWarningOpen(false);
      return;
    }
    const restored = loadPendingMarketplacePayment(item.id, address);
    setPendingPayment(restored);
    setDiscardWarningOpen(false);
  }, [item.id, address]);

  const submitSignedProxyCall = async (txHash: string, atomicAmount: string, payerAddr: string) => {
    const paymentPayload = {
      x402Version: 2,
      scheme: 'direct-arc',
      txHash,
      payer: payerAddr,
      amount: atomicAmount,
    };

    const retryDelays = [0, 2000, 3000, 4000, 5000];
    let res = await fetch(item.proxyPath, {
      method: item.method,
      cache: 'no-store',
      headers: {
        ...(item.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        'payment-signature': JSON.stringify(paymentPayload),
      },
      body: item.method === 'POST' ? JSON.stringify({}) : undefined,
    });

    for (let i = 1; i < retryDelays.length; i++) {
      if (res.status !== 402) break;
      const clone = res.clone();
      const errJson = await clone.json().catch(() => null);
      const msg = String(errJson?.error || '').toLowerCase();
      if (!msg.includes('could not be found') && !msg.includes('not found') && errJson?.code !== 'ON_CHAIN_VERIFICATION_FAILED') {
        break;
      }
      setStatusText(`Verifying Arc tx with gateway (retry ${i}/${retryDelays.length - 1})...`);
      await new Promise((r) => setTimeout(r, retryDelays[i]));
      res = await fetch(item.proxyPath, {
        method: item.method,
        cache: 'no-store',
        headers: {
          ...(item.method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
          'payment-signature': JSON.stringify(paymentPayload),
        },
        body: item.method === 'POST' ? JSON.stringify({}) : undefined,
      });
    }

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const errText = String(data?.error || '');
      const isConfirmedSettledReplay =
        res.status === 409 ||
        data?.alreadySettled === true ||
        /already\s+settled|already\s+used|replay/i.test(errText);

      if (isConfirmedSettledReplay) {
        clearPendingMarketplacePayment(item.id, payerAddr);
        setPendingPayment(null);
      }

      setRefundInfo(
        data?.refundStatus
          ? { status: String(data.refundStatus), txHash: data.refundTransactionHash || null }
          : null
      );
      setErrorMsg(classifyMarketplacePayError(null, res.status, data));
      return;
    }

    clearPendingMarketplacePayment(item.id, payerAddr);
    setPendingPayment(null);
    setDiscardWarningOpen(false);
    setConfirmOpen(false);
    setSuccessResult({
      data: data.data ?? data,
      txHash,
      grossAtomic: atomicAmount,
      feeAtomic: data._marketplace?.platformFeeAtomic || '0',
      netAtomic: data._marketplace?.providerNetAtomic || atomicAmount,
      payoutStatus: data._marketplace?.payoutStatus || 'manual_review',
    });
    onPaymentSettled();
  };

  const handleOpenConfirm = async () => {
    if (!isConnected || !address) {
      setErrorMsg('Please connect your Web3 wallet first.');
      return;
    }
    setErrorMsg(null);
    setRefundInfo(null);
    setSuccessResult(null);

    if (pendingPayment) {
      await handleConfirmAndPay();
      return;
    }

    setStatusText('Validating x402 challenge...');
    try {
      const res = await fetch(item.proxyPath, {
        method: item.method,
        cache: 'no-store',
        headers: item.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
        body: item.method === 'POST' ? JSON.stringify({}) : undefined,
      });
      if (res.status !== 402) {
        const err = await res.json().catch(() => ({}));
        setErrorMsg(err?.error || `Unexpected status (${res.status}) before payment.`);
        setStatusText('');
        return;
      }
      const challenge = await res.json();
      const check = validateMarketplaceChallenge(challenge, item.priceUsdc, item.atomicAmount);
      if (!check.valid) {
        setErrorMsg(check.error);
        setStatusText('');
        return;
      }
      if (address.toLowerCase() === check.payTo.toLowerCase()) {
        setErrorMsg('Connected wallet matches the gateway receiver address. Switch to a consumer wallet.');
        setStatusText('');
        return;
      }
      setStatusText('');
      setConfirmOpen(true);
    } catch (err: any) {
      setErrorMsg(classifyMarketplacePayError(err));
      setStatusText('');
    }
  };

  const handleConfirmAndPay = async () => {
    if (inFlightRef.current || !address) return;
    inFlightRef.current = true;
    setPaying(true);
    setErrorMsg(null);
    setRefundInfo(null);

    try {
      // Reuse existing saved txHash if retrying — never pay twice
      if (pendingPayment) {
        setStatusText('Retrying verification with saved tx hash (no new payment)...');
        await submitSignedProxyCall(
          pendingPayment.record.txHash,
          pendingPayment.record.amount,
          address
        );
        return;
      }

      // Re-fetch & validate challenge right before wallet prompt
      setStatusText('Verifying x402 challenge...');
      const preRes = await fetch(item.proxyPath, {
        method: item.method,
        cache: 'no-store',
        headers: item.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
        body: item.method === 'POST' ? JSON.stringify({}) : undefined,
      });
      if (preRes.status !== 402) {
        const err = await preRes.json().catch(() => ({}));
        setErrorMsg(err?.error || `Endpoint returned HTTP ${preRes.status} before payment.`);
        return;
      }
      const challenge = await preRes.json();
      const check = validateMarketplaceChallenge(challenge, item.priceUsdc, item.atomicAmount);
      if (!check.valid) {
        setErrorMsg(check.error);
        return;
      }

      if (chain?.id !== ARC_CHAIN_ID && switchChainAsync) {
        setStatusText('Switching wallet to Arc Mainnet (5042)...');
        await switchChainAsync({ chainId: ARC_CHAIN_ID });
      }

      setStatusText(`Confirm ${item.priceUsd} USDC transfer in wallet...`);
      const txHash = await writeContractAsync({
        address: ARC_USDC_CONTRACT as `0x${string}`,
        abi: parseAbi(['function transfer(address to, uint256 amount) returns (bool)']),
        chainId: ARC_CHAIN_ID,
        functionName: 'transfer',
        args: [check.payTo as `0x${string}`, BigInt(check.atomicAmount)],
      });

      const savedRecord: PendingMarketplacePayment = {
        listingId: item.id,
        proxyPath: item.proxyPath,
        payer: address.toLowerCase(),
        txHash,
        amount: check.atomicAmount,
        payTo: check.payTo,
        createdAt: Date.now(),
      };
      savePendingMarketplacePayment(savedRecord);
      setPendingPayment({ record: savedRecord, isOld: false });
      setStatusText('Payment sent — waiting for Arc confirmation...');

      if (publicClient) {
        try {
          await publicClient.waitForTransactionReceipt({ hash: txHash, timeout: 30000 });
        } catch {
          setErrorMsg(
            'Arc confirmation timed out. Your tx hash is saved — click Retry Verification (Same Tx) without paying again.'
          );
          return;
        }
      }

      setStatusText('Arc confirmed — calling marketplace proxy...');
      await submitSignedProxyCall(txHash, check.atomicAmount, address);
    } catch (err: any) {
      setErrorMsg(classifyMarketplacePayError(err));
    } finally {
      setPaying(false);
      setStatusText('');
      inFlightRef.current = false;
    }
  };

  const handleInspect402 = async () => {
    setChallengeOutput('Requesting x402 challenge...');
    try {
      const res = await fetch(item.proxyPath, {
        method: item.method,
        headers: item.method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
        body: item.method === 'POST' ? JSON.stringify({}) : undefined,
      });
      const json = await res.json();
      setChallengeOutput(`HTTP ${res.status}\n${JSON.stringify(json, null, 2)}`);
    } catch (err: any) {
      setChallengeOutput(`Error: ${err?.message}`);
    }
  };

  const handleDiscardPending = () => {
    if (!address) return;
    clearPendingMarketplacePayment(item.id, address);
    setPendingPayment(null);
    setDiscardWarningOpen(false);
    setErrorMsg(null);
  };

  const pendingExplorer = pendingPayment
    ? getExplorerForTx(pendingPayment.record.txHash, 'eip155:5042', 'Arc')
    : null;
  const explorer = successResult ? getExplorerForTx(successResult.txHash, 'eip155:5042', 'Arc') : null;

  return (
    <div className="p-4 sm:p-5 rounded-2xl border border-slate-800 bg-[#0A0D12] hover:border-cyan-500/40 transition-colors flex flex-col justify-between gap-4 min-w-0">
      <div className="space-y-3 min-w-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-block text-[10px] font-mono uppercase tracking-wider px-2 py-0.5 rounded bg-cyan-950/60 text-cyan-300 border border-cyan-800/50 mb-1.5">
              {item.category}
            </span>
            <h2 className="text-base sm:text-lg font-bold text-white break-words">{item.name}</h2>
          </div>
          <div className="text-right shrink-0">
            <div className="text-lg font-bold font-mono text-emerald-400">{item.priceUsd}</div>
            <div className="text-[11px] text-slate-500">USDC / call</div>
          </div>
        </div>

        <p className="text-xs sm:text-sm text-slate-400 leading-relaxed break-words">{item.description}</p>

        <div className="p-2.5 rounded-lg bg-black/70 border border-slate-800/80 font-mono text-[11px] text-cyan-300 overflow-x-auto whitespace-nowrap">
          {item.method} {item.proxyPath}
        </div>

        <div className="grid grid-cols-3 gap-2 text-center p-2.5 rounded-lg bg-slate-950/60 border border-slate-800/60 text-xs">
          <div>
            <span className="text-slate-500 block">Calls Sold</span>
            <span className="font-mono text-white">{item.callsSold}</span>
          </div>
          <div>
            <span className="text-slate-500 block">Success</span>
            <span className="font-mono text-emerald-400">
              {item.successRate !== null ? `${item.successRate}%` : '—'}
            </span>
          </div>
          <div>
            <span className="text-slate-500 block">Avg Latency</span>
            <span className="font-mono text-white">
              {item.avgLatencyMs !== null ? `${item.avgLatencyMs}ms` : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* Confirmation Panel */}
      {confirmOpen && !successResult && (
        <div className="p-3 rounded-xl bg-slate-950 border border-cyan-500/40 space-y-2 text-xs">
          <div className="font-semibold text-cyan-300">Confirm Marketplace Payment</div>
          <div className="space-y-1 text-slate-300">
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Listing:</span>
              <span className="font-medium text-white truncate">{item.name}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Price / Network:</span>
              <span className="font-mono text-emerald-400">{item.priceUsd} USDC (Arc Mainnet 5042)</span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Split:</span>
              <span className="font-mono text-slate-200">
                Provider {split.providerPercent}% ({split.netUsd}) • Fee {split.feePercent}% ({split.feeUsd})
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span className="text-slate-500">Payout Status:</span>
              <span className="font-mono text-amber-300">manual_review (hot wallet unset)</span>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={paying}
              onClick={handleConfirmAndPay}
              className="flex-1 px-3 py-2 text-xs font-bold bg-emerald-500 hover:bg-emerald-400 text-black rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              {paying ? <Loader2 size={13} className="animate-spin" /> : <Zap size={13} />}
              {paying ? 'Processing...' : `Confirm & Pay ${item.priceUsd} USDC`}
            </button>
            <button
              type="button"
              disabled={paying}
              onClick={() => setConfirmOpen(false)}
              className="px-3 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 rounded-lg border border-slate-700"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Saved Pending Payment Recovery Banner */}
      {pendingPayment && !successResult && (
        <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/40 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-amber-300">
              Payment sent — Finish call / Retry with same tx hash
            </span>
            {pendingExplorer && (
              <a
                href={pendingExplorer.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-[11px] text-cyan-300 hover:underline flex items-center gap-1"
              >
                {pendingPayment.record.txHash.slice(0, 10)}...{pendingPayment.record.txHash.slice(-6)}
                <ArrowUpRight size={11} />
              </a>
            )}
          </div>
          {pendingPayment.isOld && (
            <div className="text-[11px] text-amber-200 bg-amber-900/40 border border-amber-700/50 rounded-lg px-2.5 py-1.5">
              This pending payment is over 24 hours old. Check Arc Explorer before retrying or discarding.
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={paying}
              onClick={handleConfirmAndPay}
              className="px-3 py-1.5 text-xs font-bold bg-amber-400 hover:bg-amber-300 text-black rounded-lg transition-colors disabled:opacity-50 flex items-center gap-1.5"
            >
              {paying ? <Loader2 size={12} className="animate-spin" /> : <Zap size={12} />}
              {paying ? 'Finishing...' : 'Finish Call / Retry (Same Tx)'}
            </button>
            {!discardWarningOpen ? (
              <button
                type="button"
                disabled={paying}
                onClick={() => setDiscardWarningOpen(true)}
                className="px-2.5 py-1.5 text-[11px] font-medium bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 rounded-lg flex items-center gap-1"
              >
                <Trash2 size={11} /> Discard
              </button>
            ) : (
              <div className="w-full p-2 rounded-lg bg-red-950/40 border border-red-700/50 space-y-1.5">
                <div className="text-[11px] text-red-200">
                  Warning: Only discard if you verified on Arc Explorer that this tx failed or was already resolved. Discarding removes one-click retry.
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDiscardPending}
                    className="px-2.5 py-1 text-[11px] font-semibold bg-red-600 hover:bg-red-500 text-white rounded"
                  >
                    Confirm Discard
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscardWarningOpen(false)}
                    className="px-2.5 py-1 text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 rounded"
                  >
                    Keep Saved
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Primary + Secondary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={paying}
            onClick={handleOpenConfirm}
            className="px-3.5 py-2 text-xs font-bold bg-cyan-400 hover:bg-cyan-300 text-black rounded-lg transition-colors disabled:opacity-50 flex items-center gap-1.5"
          >
            {paying ? <Loader2 size={13} className="animate-spin" /> : <Zap size={13} />}
            {pendingPayment
              ? 'Finish Call / Retry (Same Tx)'
              : paying
              ? 'Paying...'
              : `Pay ${item.priceUsd} USDC`}
          </button>
          <button
            type="button"
            onClick={handleInspect402}
            className="px-2.5 py-2 text-[11px] font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 rounded-lg text-slate-300 transition-colors"
          >
            Inspect x402 Challenge
          </button>
        </div>
        <button
          type="button"
          onClick={() => onReport(item.id)}
          className="text-xs text-slate-500 hover:text-amber-400 transition-colors"
        >
          Report
        </button>
      </div>

      {statusText && (
        <div className="text-xs font-mono text-cyan-300 flex items-center gap-1.5">
          <Loader2 size={12} className="animate-spin shrink-0" />
          <span className="break-words">{statusText}</span>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-xl bg-red-950/30 border border-red-700/50 text-xs text-red-300 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-red-400">
            <ShieldAlert size={14} /> Payment / Call Notice
          </div>
          <div className="break-words">{errorMsg}</div>
          {refundInfo && (
            <div className="font-mono text-[11px] text-amber-300">
              Refund Status: {refundInfo.status}
              {refundInfo.txHash ? ` (${refundInfo.txHash})` : ''}
            </div>
          )}
        </div>
      )}

      {successResult && (
        <div className="p-3 rounded-xl bg-emerald-950/20 border border-emerald-700/40 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 size={14} /> Settled &amp; Data Received
            </span>
            {explorer && (
              <a
                href={explorer.url}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-[11px] text-cyan-300 hover:underline flex items-center gap-1"
              >
                {successResult.txHash.slice(0, 10)}...{successResult.txHash.slice(-6)} <ArrowUpRight size={11} />
              </a>
            )}
          </div>
          <div className="text-[11px] font-mono text-slate-300">
            Gross: {item.priceUsd} • Fee ({split.feePercent}%): {split.feeUsd} • Provider Net ({split.providerPercent}%): {split.netUsd} • Payout: {successResult.payoutStatus}
          </div>
          <pre className="p-2.5 rounded-lg bg-black border border-slate-800 text-[11px] font-mono text-slate-200 overflow-x-auto max-h-48">
            {JSON.stringify(successResult.data, null, 2)}
          </pre>
        </div>
      )}

      {challengeOutput && (
        <pre className="p-3 rounded-lg bg-black border border-slate-800 text-[11px] font-mono text-slate-300 overflow-x-auto max-h-48">
          {challengeOutput}
        </pre>
      )}
    </div>
  );
}
