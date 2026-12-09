'use client';
import { useEffect, useState } from 'react';
import { useAccount } from 'wagmi';
import Link from 'next/link';

export default function ConsumerStats() {
  const { address, isConnected } = useAccount();
  const [callsMade, setCallsMade] = useState(0);
  const [spentUsdc, setSpentUsdc] = useState(0);
  const [gatewayBal, setGatewayBal] = useState<string>('0.0000');

  useEffect(() => {
    if (!isConnected || !address) {
      setCallsMade(0);
      setSpentUsdc(0);
      setGatewayBal('0.0000');
      return;
    }

    fetch(`/api/transactions?payer=${address}&status=settled&limit=100`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        const list = data.transactions || [];
        setCallsMade(list.length);
        const total = list.reduce((sum: number, tx: any) => {
          const atomic = Number(tx.atomicAmount || 0);
          return sum + atomic / 1_000_000;
        }, 0);
        setSpentUsdc(total);
      })
      .catch(() => null);

    fetch(`/api/unified-balance?address=${address}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((data) => {
        if (data?.available !== undefined) {
          setGatewayBal(parseFloat(data.available || '0').toFixed(4));
        }
      })
      .catch(() => null);
  }, [address, isConnected]);

  return (
    <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
      <div className="p-4 rounded-xl border border-slate-800/80 bg-[#0A0D12]">
        <div className="text-xs text-slate-400">Gateway Unified Balance</div>
        <div className="text-xl font-bold font-mono text-emerald-400 mt-1">
          {isConnected ? `$${gatewayBal} USDC` : '—'}
        </div>
      </div>
      <div className="p-4 rounded-xl border border-slate-800/80 bg-[#0A0D12]">
        <div className="text-xs text-slate-400">Calls Made (Wallet)</div>
        <div className="text-xl font-bold font-mono text-white mt-1">
          {isConnected ? callsMade : 0}
        </div>
      </div>
      <div className="p-4 rounded-xl border border-slate-800/80 bg-[#0A0D12]">
        <div className="text-xs text-slate-400">USDC Spent (Wallet)</div>
        <div className="text-xl font-bold font-mono text-cyan-400 mt-1">
          ${spentUsdc.toFixed(4)}
        </div>
      </div>
      <div className="p-4 rounded-xl border border-slate-800/80 bg-[#0A0D12] flex items-center justify-between">
        <div>
          <div className="text-xs text-slate-400">Provider Mode</div>
          <div className="text-sm font-semibold text-white mt-1">List &amp; Earn USDC</div>
        </div>
        <Link
          href="/provider"
          className="px-3 py-1.5 rounded-lg bg-cyan-400/10 border border-cyan-500/30 text-cyan-300 hover:bg-cyan-400/20 text-xs font-semibold whitespace-nowrap"
        >
          Console →
        </Link>
      </div>
    </div>
  );
}
