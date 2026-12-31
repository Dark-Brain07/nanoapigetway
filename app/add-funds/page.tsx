'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { useAccount, useSendTransaction, useWriteContract, useSwitchChain, usePublicClient } from 'wagmi';
import { formatUnits, parseEther, parseAbi, maxUint256, createPublicClient, http } from 'viem';
import UsdcBalance from '../../components/UsdcBalance';
import WalletConnector from '../../components/WalletConnector';
import MobileMenu from '../../components/MobileMenu';
import Footer from '../../components/Footer';
import { 
  Wallet, 
  ArrowLeft, 
  RefreshCw, 
  ShieldCheck, 
  AlertCircle, 
  CheckCircle2, 
  Loader2, 
  ExternalLink,
  Plus,
  Droplets,
  Info,
  Layers,
  Sparkles,
  Clock
} from 'lucide-react';
import { getExplorerForTx } from '@/lib/chainExplorers';
import { ARC_GAS_RESERVE, depositAmounts, fundedDepositAlternative, parseDepositUnits, verifiedDepositBalances } from '@/lib/depositBalance';



interface UnifiedKitChain {
  chain: string;
  confirmedBalance: string;
  pendingBalance?: string;
  hasPending: boolean;
}

interface UnifiedKitData {
  totalConfirmed: string;
  totalPending: string;
  chains: UnifiedKitChain[];
}

type PaymentState = 
  | 'IDLE' 
  | 'CONNECTING' 
  | 'CREATING_SESSION' 
  | 'PENDING' 
  | 'SUCCESS' 
  | 'CANCELLED' 
  | 'FAILED' 
  | 'NOT_CONFIGURED';

const PRESET_AMOUNTS = ['0.005', '0.01', '0.10', '1'];

export default function AddFundsPage() {
  const { address, isConnected, chain } = useAccount();
  const { switchChainAsync } = useSwitchChain();

  const [unifiedBalance, setUnifiedBalance] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<{ address: string; balances: Record<string, bigint> } | null>(null);
  const balanceRequest = useRef(0);
  const walletBalances = isConnected && snapshot && snapshot.address === address ? snapshot.balances : {};
  const [unifiedKitData, setUnifiedKitData] = useState<UnifiedKitData | null>(null);
  const [balanceConfigured, setBalanceConfigured] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Source Chain Liquidity
  const [sourceChain, setSourceChain] = useState<string>('Arc');

  // Amount State
  const [selectedPreset, setSelectedPreset] = useState<string>('0.01');
  const [customAmount, setCustomAmount] = useState<string>('');

  // Payment State Machine
  const [paymentState, setPaymentState] = useState<PaymentState>('IDLE');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [lastDepositTx, setLastDepositTx] = useState<{ hash: string; chain: string } | null>(null);

  const initialBalanceRef = useRef<number | null>(null);

  // Authoritative Balance Query from GET /api/unified-balance
  const fetchAuthoritativeBalance = useCallback(async () => {
    const request = ++balanceRequest.current;
    setSnapshot(null);
    try {
      let queryParam = '';
      if (isConnected && address) {
        queryParam = `address=${encodeURIComponent(address)}`;
      } else {
        setUnifiedBalance(null);
        setUnifiedKitData(null);
        return;
      }

      const res = await fetch(`/api/unified-balance?${queryParam}`);
      const data = await res.json();
      if (request !== balanceRequest.current) return;

      if (data?.configured === false) {
        setBalanceConfigured(false);
        setUnifiedBalance(null);
        setUnifiedKitData(null);
        return;
      }

      setBalanceConfigured(true);
      if (data?.available !== undefined && data?.available !== null) {
        const parsed = parseFloat(data.available);
        setUnifiedBalance(isNaN(parsed) ? '0.0000' : parsed.toFixed(4));
        if (initialBalanceRef.current === null && !isNaN(parsed)) {
          initialBalanceRef.current = parsed;
        }
      } else {
        setUnifiedBalance('0.0000');
      }

      if (res.ok && data?.success && data.walletAddress === address && data.walletBalances) {
        const balances = verifiedDepositBalances(data.walletBalances);
        setSnapshot({ address, balances });
      }

      if (data?.unifiedKit) {
        setUnifiedKitData(data.unifiedKit);
      } else {
        setUnifiedKitData(null);
      }
    } catch {
      if (request !== balanceRequest.current) return;
      setUnifiedBalance(null);
      setUnifiedKitData(null);
    }
  }, [isConnected, address]);

  const loadWalletAndBalance = useCallback(async () => {
    await fetchAuthoritativeBalance();
  }, [fetchAuthoritativeBalance]);

  // Check Balances and Network on Mount
  useEffect(() => {
    loadWalletAndBalance();

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const chainParam = params.get('chain');
      if (chainParam) {
        const supported = ['Arc', 'Base', 'Ethereum', 'Polygon', 'Arbitrum', 'Avalanche'];
        const matched = supported.find(c => c.toLowerCase() === chainParam.toLowerCase());
        if (matched) {
          setSourceChain(matched);
        }
      }
    }

    const handleWalletChanged = () => {
      loadWalletAndBalance();
    };

    window.addEventListener('storage', handleWalletChanged);

    return () => {
      window.removeEventListener('storage', handleWalletChanged);
    };
  }, [loadWalletAndBalance]);

  const activeAddress = address || '';
  const walletType = isConnected ? 'MetaMask' : 'None';
  const { sendTransactionAsync } = useSendTransaction();
  const { writeContractAsync } = useWriteContract();
  const publicClient = usePublicClient();
  const hasActiveWallet = Boolean(isConnected && address);

  // Display Unified Balance
  const unifiedBalanceDisplay = hasActiveWallet
    ? (unifiedBalance !== null ? `${unifiedBalance} USDC` : 'Loading...')
    : '$0.0000 USDC';

  // Manual Trigger Refresh Balance
  const handleRefreshBalance = async () => {
    setIsRefreshing(true);
    try {
      await loadWalletAndBalance();
      await loadWalletAndBalance();
    } finally {
      setTimeout(() => setIsRefreshing(false), 600);
    }
  };

  // Amount Handlers
  const effectiveAmount = customAmount.trim() !== '' ? customAmount.trim() : selectedPreset;
  const amountUnits = parseDepositUnits(effectiveAmount);
  const amountError = effectiveAmount && amountUnits === undefined
    ? 'Enter a positive USDC amount with up to six decimal places, without exponents.'
    : '';
  const { max, shortfall } = depositAmounts(walletBalances[sourceChain], effectiveAmount, sourceChain);
  const fundedAlternative = shortfall
    ? fundedDepositAlternative(walletBalances, effectiveAmount, sourceChain)
    : undefined;

  const handleAmountChange = (val: string) => {
    setCustomAmount(val);
    setSelectedPreset('');
    setPaymentState('IDLE');
    setStatusMessage('');
  };

  const handleSelectPreset = (preset: string) => {
    setSelectedPreset(preset);
    setCustomAmount('');
    setPaymentState('IDLE');
    setStatusMessage('');
  };

  // Arc Unified Balance Kit Deposit Flow
  const handleUnifiedKitDeposit = async () => {
    if (!hasActiveWallet) {
      setPaymentState('FAILED');
      setStatusMessage('Connect your wallet to continue.');
      return;
    }

    if (amountUnits === undefined) return;

    setPaymentState('CREATING_SESSION');
    setStatusMessage(`Initiating Arc Unified Balance Kit allocation from ${sourceChain.replace('_', ' ')}...`);

    try {
      let usdcAddress = '0x3600000000000000000000000000000000000000'; // Arc Mainnet Default
      let targetChainId = 5042; // Arc Mainnet

      switch (sourceChain) {
        case 'Arc':
          usdcAddress = '0x3600000000000000000000000000000000000000';
          targetChainId = 5042;
          break;
        case 'Base':
          usdcAddress = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
          targetChainId = 8453;
          break;
        case 'Ethereum':
          usdcAddress = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48';
          targetChainId = 1;
          break;
        case 'Polygon':
          usdcAddress = '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359';
          targetChainId = 137;
          break;
        case 'Arbitrum':
          usdcAddress = '0xaf88d065e77c8cC2239327C5EDb3A432268e5831';
          targetChainId = 42161;
          break;
        case 'Avalanche':
          usdcAddress = '0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E';
          targetChainId = 43114;
          break;
      }

      // EXPLICIT CHAIN SWITCH: Ensure the user is on the right network first
      if (chain?.id !== targetChainId) {
        setStatusMessage(`Please approve the network switch to ${sourceChain.replace('_', ' ')} in your wallet...`);
        await switchChainAsync({ chainId: targetChainId });
      }

      setPaymentState('PENDING');
      const gatewayWalletAddress = '0x77777777Dcc4d5A8B6E418Fd04D8997ef11000eE';

      const TARGET_RPCS: Record<number, string> = {
        5042: 'https://rpc.mainnet.arc.io',
        8453: 'https://base-rpc.publicnode.com',
        137: 'https://polygon-bor-rpc.publicnode.com',
        1: 'https://ethereum-rpc.publicnode.com',
        42161: 'https://arbitrum-one-rpc.publicnode.com',
        43114: 'https://avalanche-c-chain-rpc.publicnode.com',
      };

      const targetRpc = TARGET_RPCS[targetChainId] || 'https://base-rpc.publicnode.com';
      const targetClient = createPublicClient({
        transport: http(targetRpc, { timeout: 6000 }),
      });

      // Step 1: Check existing USDC allowance for Circle Gateway Wallet on the TARGET chain
      let currentAllowance = 0n;
      try {
        currentAllowance = await targetClient.readContract({
          address: usdcAddress as `0x${string}`,
          abi: parseAbi(['function allowance(address, address) view returns (uint256)']),
          functionName: 'allowance',
          args: [activeAddress as `0x${string}`, gatewayWalletAddress],
        });
      } catch (e) {
        console.warn('Could not read allowance on target chain:', e);
      }

      if (currentAllowance < amountUnits) {
        setStatusMessage(`Step 1/2: Please approve Circle Gateway Wallet to spend USDC on ${sourceChain.replace('_', ' ')}...`);
        const approveTx = await writeContractAsync({
          address: usdcAddress as `0x${string}`,
          abi: parseAbi(['function approve(address spender, uint256 amount) returns (bool)']),
          chainId: targetChainId,
          functionName: 'approve',
          args: [gatewayWalletAddress, maxUint256],
        });

        setStatusMessage(`Waiting for USDC approval confirmation on ${sourceChain.replace('_', ' ')}...`);
        try {
          await Promise.race([
            targetClient.waitForTransactionReceipt({ hash: approveTx, timeout: 5000 }),
            new Promise((r) => setTimeout(r, 2500)),
          ]);
        } catch {
          // Bounded wait
        }
      }

      // Step 2: Call official deposit() function on Circle Gateway Wallet contract
      setStatusMessage('Step 2/2: Confirming deposit into Circle Gateway Wallet contract in Rabby/wallet...');
      const txHash = await writeContractAsync({
        address: gatewayWalletAddress,
        abi: parseAbi(['function deposit(address token, uint256 amount) external']),
        chainId: targetChainId,
        functionName: 'deposit',
        args: [usdcAddress as `0x${string}`, amountUnits],
      });

      setStatusMessage(`Deposit submitted to Circle Gateway! Hash: ${txHash.slice(0, 10)}...`);
      
      try {
        await Promise.race([
          targetClient.waitForTransactionReceipt({ hash: txHash, timeout: 6000 }),
          new Promise((r) => setTimeout(r, 2000)),
        ]);
      } catch {
        // Bounded wait
      }

      const res = await fetch('/api/add-funds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'unified_kit_deposit',
          amount: effectiveAmount,
          walletAddress: activeAddress,
          walletType,
          sourceChain,
          txHash, // Pass real txHash to backend
        }),
      });

      const data = await res.json();

      if (res.ok && data.status === 'SUCCESS') {
        setPaymentState('SUCCESS');
        setLastDepositTx({ hash: txHash, chain: sourceChain });
        if (sourceChain === 'Base') {
          setStatusMessage(`Deposit of ${effectiveAmount} USDC confirmed on Base! Circle Gateway requires ~200 block confirmations (~7–10 min) for L2 finality before balance reflects in your Unified Balance.`);
        } else {
          setStatusMessage(`Successfully registered ${effectiveAmount} USDC deposit from ${sourceChain} into Circle Gateway Unified Balance.`);
        }
        await handleRefreshBalance();
      } else {
        setPaymentState('FAILED');
        setStatusMessage(data.error || 'Unified Balance deposit could not be completed.');
      }
    } catch {
      setPaymentState('FAILED');
      setStatusMessage('Deposit request failed. Please check network connection.');
    }
  };


  return (
    <div className="min-h-screen bg-black text-slate-200 overflow-x-hidden">
      {/* Top Navbar */}
      <header className="bg-black/90 backdrop-blur-md border-b border-slate-800/80 sticky top-0 z-50 shadow-[0_4px_30px_rgba(0,0,0,0.5)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2.5 group shrink-0">
            <img 
              src="/nanoapigateway_logo.png" 
              alt="NanoAPI Gateway Logo" 
              className="w-8 h-8 rounded-lg object-cover group-hover:scale-105 transition-transform shadow-[0_0_15px_rgba(34,211,238,0.4)] shrink-0" 
            />
            <span className="font-bold text-white text-base sm:text-lg tracking-tight whitespace-nowrap">
              NanoAPI<span className="text-cyan-400">Gateway</span>
            </span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <Link 
              href="/dashboard" 
              className="hidden sm:inline-flex text-xs font-semibold text-slate-300 hover:text-white px-3 py-1.5 rounded-lg border border-slate-800 hover:border-slate-700 bg-slate-900/60 transition-all items-center gap-1.5 whitespace-nowrap"
            >
              <ArrowLeft size={13} />
              Back to Dashboard
            </Link>

            <Link
              href="/add-funds"
              className="hidden sm:inline-flex relative items-center justify-center px-3.5 py-1.5 font-black text-slate-900 bg-gradient-to-b from-cyan-400 to-cyan-500 rounded-xl shadow-[0_4px_0_rgb(8,145,178)] hover:from-cyan-300 hover:to-cyan-400 active:translate-y-[4px] active:shadow-[0_0_0_rgb(8,145,178)] transition-all text-xs border border-cyan-200/50 h-[34px] whitespace-nowrap"
            >
              <span className="text-slate-900 font-extrabold mr-1">+</span>
              Add Funds
            </Link>

            <UsdcBalance />
            <MobileMenu />
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {/* Page Header */}
        <div className="mb-8">
          <div className="flex items-center gap-2 text-cyan-400 text-xs font-mono uppercase tracking-widest mb-1.5">
            <ShieldCheck size={14} />
            Arc Unified Balance Kit / Circle Gateway
          </div>
          <h1 className="text-3xl sm:text-4xl font-black text-white tracking-tight">
            Add Funds
          </h1>
          <p className="text-slate-400 text-sm sm:text-base mt-1">
            Fund your Arc Unified Balance with USDC for sub-cent AI micropayments
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          {/* Left Column: Balance Card & Destination Wallet */}
          <div className="space-y-6 md:col-span-1">
            {/* Unified Balance Card */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl relative overflow-hidden">
              <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/10 blur-[50px] pointer-events-none"></div>

              <div className="flex items-center justify-between mb-3">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Unified Balance
                </span>
                <button
                  onClick={handleRefreshBalance}
                  disabled={isRefreshing}
                  className="p-1.5 text-slate-400 hover:text-cyan-400 rounded-lg hover:bg-slate-800 border border-transparent hover:border-slate-700 transition-colors"
                  title="Refresh Balance"
                >
                  <RefreshCw size={13} className={isRefreshing ? 'animate-spin text-cyan-400' : ''} />
                </button>
              </div>

              <div className="flex items-baseline gap-2 mb-2">
                <span className="text-2xl sm:text-3xl font-black text-white font-mono tracking-tight">
                  {unifiedBalanceDisplay}
                </span>
              </div>

              <div className="pt-3 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
                <span>Active Network</span>
                <span className="text-emerald-700 font-mono font-semibold">Arc Mainnet</span>
              </div>

              {/* Circle Gateway Unified Balance Kit Breakdown */}
              {unifiedKitData && unifiedKitData.chains && unifiedKitData.chains.length > 0 && (
                <div className="mt-3 pt-3 border-t border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-semibold text-cyan-400 flex items-center gap-1">
                      <Sparkles size={11} /> Arc Unified Kit
                    </span>
                    <span className="font-mono text-[#0E7490] text-[10px] bg-[#ECFEFF] border border-cyan-300 px-1.5 py-0.5 rounded font-semibold">
                      Gateway Domain 26
                    </span>
                  </div>
                  <div className="space-y-1.5 bg-black/40 p-2.5 rounded-xl border border-slate-800/60">
                    {unifiedKitData.chains.map((c) => (
                      <div key={c.chain} className="flex justify-between items-center text-[10px] font-mono">
                        <span className="text-slate-400">{c.chain.replace('_', ' ')}</span>
                        <span className="text-slate-200 font-semibold">{parseFloat(c.confirmedBalance || '0').toFixed(2)} USDC</span>
                      </div>
                    ))}
                    {parseFloat(unifiedKitData.totalPending || '0') > 0 && (
                      <div className="flex justify-between items-center text-[10px] font-mono text-amber-400 pt-1 border-t border-slate-800/50">
                        <span>Pending Sync</span>
                        <span>+{parseFloat(unifiedKitData.totalPending).toFixed(2)} USDC</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Wallet Authentication Card */}
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-5 shadow-xl space-y-3">
              <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                Funding Destination
              </h3>
              <WalletConnector />
            </div>

          </div>

          {/* Right Column: Real Add Funds Section */}
          <div className="md:col-span-2 space-y-6">
            <div className="bg-slate-900/90 border border-slate-800 rounded-2xl p-6 sm:p-8 shadow-xl relative overflow-hidden">
              <div className="absolute top-0 right-0 w-48 h-48 bg-blue-500/10 blur-[60px] pointer-events-none"></div>

              <div className="mb-6">
                <h2 className="text-xl font-bold text-white mb-1 flex items-center gap-2">
                  <Layers size={18} className="text-cyan-400" />
                  Deposit USDC to Unified Balance
                </h2>
                <p className="text-slate-400 text-xs sm:text-sm leading-relaxed">
                  Deposit USDC into your Arc Unified Balance using the official Circle Unified Balance Kit across any supported chain.
                </p>
              </div>

              {/* Unified Balance Kit Explainer Notice */}
              <div className="p-3.5 bg-[#ECFEFF] border border-cyan-300 rounded-xl mb-6 text-xs text-[#155E75] space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-[#0E7490]">
                  <Info size={14} />
                  Official Circle Unified Balance Kit (Arc Domain 26)
                </div>
                <p className="text-[11px] text-[#164E63] leading-relaxed">
                  Powered by <code className="bg-white/80 border border-cyan-200 px-1.5 py-0.5 rounded text-[#0E7490] font-mono font-semibold break-all">@circle-fin/unified-balance-kit</code>. Allows aggregating USDC across source chains (Base, Ethereum, Polygon, Arbitrum, Avalanche) and routing unified liquidity directly into Arc Mainnet.
                </p>
              </div>

              {/* Source Chain Selector */}
              <div className="space-y-2 mb-6">
                  <label className="block text-xs uppercase font-bold tracking-wider text-slate-400">
                    Source Chain Liquidity
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {[
                      {
                        id: 'Arc',
                        name: 'Arc',
                        domain: 'Domain 26',
                        blocks: '1 Block',
                        time: 'Instant',
                        dot: 'bg-emerald-500',
                        selectedStyle: 'bg-[#ECFEFF] border-cyan-600 text-[#18181B] shadow-sm ring-1 ring-cyan-600/30',
                        badgeStyle: 'text-emerald-800 bg-emerald-100 border-emerald-300',
                      },
                      {
                        id: 'Base',
                        name: 'Base',
                        domain: 'Domain 6',
                        blocks: '~200 Blks',
                        time: '~7-10m',
                        dot: 'bg-blue-500',
                        selectedStyle: 'bg-[#EFF6FF] border-blue-600 text-[#18181B] shadow-sm ring-1 ring-blue-600/30',
                        badgeStyle: 'text-amber-800 bg-amber-100 border-amber-300',
                      },
                      {
                        id: 'Polygon',
                        name: 'Polygon',
                        domain: 'Domain 7',
                        blocks: '~128 Blks',
                        time: '~5m',
                        dot: 'bg-purple-500',
                        selectedStyle: 'bg-[#F5F3FF] border-purple-600 text-[#18181B] shadow-sm ring-1 ring-purple-600/30',
                        badgeStyle: 'text-purple-800 bg-purple-100 border-purple-300',
                      },
                      {
                        id: 'Avalanche',
                        name: 'Avalanche',
                        domain: 'Domain 1',
                        blocks: '1 Block',
                        time: 'Instant',
                        dot: 'bg-red-500',
                        selectedStyle: 'bg-[#FEF2F2] border-red-500 text-[#18181B] shadow-sm ring-1 ring-red-500/30',
                        badgeStyle: 'text-emerald-800 bg-emerald-100 border-emerald-300',
                      },
                      {
                        id: 'Arbitrum',
                        name: 'Arbitrum',
                        domain: 'Domain 3',
                        blocks: '~1000 Blks',
                        time: '~10m',
                        dot: 'bg-sky-500',
                        selectedStyle: 'bg-[#F0F9FF] border-sky-600 text-[#18181B] shadow-sm ring-1 ring-sky-600/30',
                        badgeStyle: 'text-sky-800 bg-sky-100 border-sky-300',
                      },
                      {
                        id: 'Ethereum',
                        name: 'Ethereum',
                        domain: 'Domain 0',
                        blocks: '64 Blks',
                        time: '~12m',
                        dot: 'bg-zinc-600',
                        selectedStyle: 'bg-[#F4F4F5] border-zinc-600 text-[#18181B] shadow-sm ring-1 ring-zinc-500/30',
                        badgeStyle: 'text-zinc-800 bg-zinc-200 border-zinc-300',
                      },
                    ].map((chainItem) => {
                      const isSelected = sourceChain === chainItem.id;
                      const balance = walletBalances[chainItem.id];

                      return (
                        <button
                          key={chainItem.id}
                          type="button"
                          onClick={() => setSourceChain(chainItem.id)}
                          className={`p-2.5 sm:p-3 rounded-xl border text-left transition-all flex flex-col justify-between min-h-[72px] ${
                            isSelected
                              ? chainItem.selectedStyle
                              : 'bg-[#FFFDF8] border-[#E2D9C5] text-[#3F3F46] hover:border-[#C7BBA2] hover:bg-[#FAF6EE]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="flex items-center gap-1.5 font-bold text-xs text-[#18181B] shrink-0">
                              <span className={`h-2 w-2 rounded-full shrink-0 ${chainItem.dot}`} />
                              {chainItem.name}
                            </span>
                            {balance !== undefined && balance > 0n ? (
                              <span className="text-[9.5px] text-emerald-800 font-mono font-bold bg-emerald-100 px-1.5 py-0.5 rounded border border-emerald-300 break-all">
                                {formatUnits(balance, 6)} USDC
                              </span>
                            ) : (
                              <span className="text-[9px] text-[#52525B] font-mono shrink-0">
                                {balance === undefined ? '—' : '0.00 USDC'}
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono mt-2 flex items-center justify-between gap-1 w-full">
                            <span className="text-[#0E7490] font-semibold">{chainItem.domain}</span>
                            <span className={`text-[9px] font-sans font-medium px-1.5 py-0.5 rounded border shrink-0 ${chainItem.badgeStyle}`}>
                              {chainItem.blocks} ({chainItem.time})
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Confirmation & Finality Notice */}
                <div className={`p-3.5 rounded-xl border mb-4 text-xs transition-all flex items-start gap-3 ${
                  sourceChain === 'Base'
                    ? 'bg-[#EFF6FF] border-blue-200'
                    : sourceChain === 'Polygon'
                    ? 'bg-[#F5F3FF] border-purple-200'
                    : sourceChain === 'Ethereum'
                    ? 'bg-[#F4F4F5] border-zinc-300'
                    : sourceChain === 'Arbitrum'
                    ? 'bg-[#F0F9FF] border-sky-200'
                    : 'bg-[#ECFDF5] border-emerald-200'
                }`}>
                  <div className={`p-2 rounded-lg bg-white border shrink-0 mt-0.5 ${
                    sourceChain === 'Base' ? 'border-blue-300 text-blue-700' :
                    sourceChain === 'Polygon' ? 'border-purple-300 text-purple-700' :
                    sourceChain === 'Arbitrum' ? 'border-sky-300 text-sky-700' :
                    sourceChain === 'Ethereum' ? 'border-zinc-300 text-zinc-700' :
                    'border-emerald-300 text-emerald-700'
                  }`}>
                    <Clock size={16} />
                  </div>
                  <div className="space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#18181B] text-xs">
                        {sourceChain} Gateway Confirmation Time:
                      </span>
                      {sourceChain === 'Base' && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-amber-100 text-amber-800 border border-amber-300">
                          ~200 Blocks (~7–10 min)
                        </span>
                      )}
                      {sourceChain === 'Polygon' && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-purple-100 text-purple-800 border border-purple-300">
                          ~128–256 Blocks (~5–8 min)
                        </span>
                      )}
                      {sourceChain === 'Ethereum' && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-zinc-200 text-zinc-800 border border-zinc-300">
                          64 Blocks (~12–15 min)
                        </span>
                      )}
                      {sourceChain === 'Arbitrum' && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-sky-100 text-sky-800 border border-sky-300">
                          ~1000 Blocks (~10–12 min)
                        </span>
                      )}
                      {sourceChain === 'Avalanche' && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          1 Block (Instant ~1–2s)
                        </span>
                      )}
                      {sourceChain === 'Arc' && (
                        <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          1 Block (Instant ~1–2s)
                        </span>
                      )}
                    </div>
                    <p className="text-[#3F3F46] text-[11px] leading-relaxed">
                      {sourceChain === 'Base' && (
                        <>
                          On Base, your on-chain transfer confirms in <strong className="text-[#18181B]">~2 seconds</strong> on BaseScan. However, Circle Gateway requires <strong className="text-amber-800 font-mono font-semibold">~200 block confirmations</strong> (approx. <strong className="text-[#18181B]">7 to 10 minutes</strong> at 2s/block) for L2 rollup finality before funds reflect in your spendable Unified Balance.
                        </>
                      )}
                      {sourceChain === 'Polygon' && (
                        <>
                          On Polygon PoS, block inclusion takes <strong className="text-[#18181B]">~2 seconds</strong> on PolygonScan. Circle Gateway requires <strong className="text-purple-800 font-mono font-semibold">~128 to 256 block confirmations</strong> (approx. <strong className="text-[#18181B]">5 to 8 minutes</strong>) for Heimdall milestone checkpoints before your balance is credited.
                        </>
                      )}
                      {sourceChain === 'Ethereum' && (
                        <>
                          On Ethereum L1, transfer confirms in ~12 seconds on Etherscan. Circle Gateway requires <strong className="text-[#18181B] font-mono font-semibold">64 block confirmations</strong> (2 Casper FFG epochs, approx. <strong className="text-[#18181B]">12 to 15 minutes</strong> at 12s/block) for irreversible finality before attestation completes.
                        </>
                      )}
                      {sourceChain === 'Arbitrum' && (
                        <>
                          On Arbitrum One, sequencer transactions confirm instantly (0.25s) on Arbiscan. Circle Gateway requires <strong className="text-sky-800 font-mono font-semibold">L1 batch posting finality</strong> (approx. <strong className="text-[#18181B]">10 to 12 minutes</strong>) before cross-chain Unified Balance becomes spendable.
                        </>
                      )}
                      {sourceChain === 'Avalanche' && (
                        <>
                          Avalanche C-Chain uses Snowman consensus with <strong className="text-emerald-700">instant sub-second finality</strong>. Deposits finalize in just <strong className="text-[#18181B]">1 block (~1–2 seconds)</strong>, and Circle Gateway indexes your balance almost instantaneously.
                        </>
                      )}
                      {sourceChain === 'Arc' && (
                        <>
                          Depositing directly on Arc Mainnet requires only <strong className="text-emerald-700">1 block confirmation</strong> (~1–2 seconds). Your Unified Balance is indexed almost instantaneously without cross-chain rollup delays.
                        </>
                      )}
                    </p>
                  </div>
                </div>

                {/* Explanation Banner */}
                <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-700/80 text-xs text-slate-300 leading-relaxed flex items-start gap-2.5 mb-6">
                  <Info size={16} className="text-cyan-400 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold text-white">How Circle Gateway Unified Balance Works:</span>
                    <p className="mt-0.5 text-slate-400 text-[11px]">
                      USDC in your personal Base or Arc wallet is held directly by your address. To become part of your <span className="text-cyan-300 font-semibold">Circle Gateway Unified Balance</span>, you must deposit it into the official Circle Gateway contract (<span className="text-cyan-400 font-mono">0x7777...00eE</span>). Once deposited, it is unified across chains for instant, zero-gas nanopayments.
                    </p>
                  </div>
                </div>

              {/* Amount Selection */}
              <div className="space-y-4 mb-6">
                <label className="block text-xs uppercase font-bold tracking-wider text-slate-400">
                  Select Amount (USDC)
                </label>
                <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
                  {PRESET_AMOUNTS.map((preset) => {
                    const isSelected = selectedPreset === preset && customAmount === '';
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => handleSelectPreset(preset)}
                        className={`py-3 px-2 rounded-xl text-sm font-black font-mono transition-all border ${
                          isSelected
                            ? 'bg-gradient-to-r from-cyan-600 to-blue-600 !text-white border-cyan-500 shadow-sm'
                            : 'bg-[#FFFDF8] text-[#18181B] border-[#E2D9C5] hover:border-[#C7BBA2] hover:bg-[#FAF6EE]'
                        }`}
                      >
                        ${preset}
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2">
                  <div className="flex flex-wrap justify-between items-center gap-x-3 gap-y-1 mb-1.5">
                    <label className="block text-[11px] uppercase font-bold tracking-wider text-slate-500">
                      Or Enter Custom Amount
                    </label>
                    {max && (
                      <button
                        type="button"
                        onClick={() => handleAmountChange(max)}
                        className="text-[11px] text-[#0E7490] font-mono underline decoration-dotted break-all"
                      >
                        {sourceChain} Max: {max} USDC
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#52525B] font-bold font-mono">
                      $
                    </span>
                    <input
                      type="number"
                      min="0.000001"
                      step="0.000001"
                      placeholder="Custom amount (e.g. 0.005)"
                      value={customAmount}
                      onChange={(e) => handleAmountChange(e.target.value)}
                      className={`w-full bg-[#FFFDF8] border rounded-xl px-4 py-3 pl-8 pr-16 text-sm text-[#18181B] font-mono placeholder:text-[#71717A] focus:outline-none focus:ring-1 transition-all ${
                        amountError
                          ? 'border-red-500 focus:border-red-500 focus:ring-red-500'
                          : 'border-[#E2D9C5] focus:border-cyan-600 focus:ring-cyan-600'
                      }`}
                    />
                    <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-bold text-[#52525B] uppercase">
                      USDC
                    </span>
                  </div>
                  {amountError && (
                    <p className="text-red-400 text-xs mt-1.5 flex items-center gap-1">
                      <AlertCircle size={13} />
                      {amountError}
                    </p>
                  )}
                  {paymentState === 'IDLE' && !amountError && shortfall && (
                    <div className="mt-3 rounded-xl border border-[#E2D9C5] bg-[#FFFDF8] p-3 text-xs leading-5 text-[#3F3F46]">
                      <p role="status">
                        <strong>{sourceChain} is short by {shortfall} USDC.</strong>{' '}
                        {sourceChain === 'Arc' && (
                          <>This includes the {formatUnits(ARC_GAS_RESERVE, 6)} USDC gas reserve used by Max.{' '}</>
                        )}
                        {fundedAlternative
                          ? `${fundedAlternative} has enough USDC for this amount. Select that network and check its gas before depositing, or lower the amount.`
                          : 'Lower the amount or check balances on the other deposit networks.'}
                      </p>
                      {sourceChain === 'Base' && !fundedAlternative && (
                        <details className="mt-1">
                          <summary className="cursor-pointer font-semibold text-[#0E7490]">Other ways to fund the Base wallet</summary>
                          <p className="mt-1">
                            External service Bitpont can <a className="underline" href="https://www.bitpont.com/swap/base/eth/usdc/" target="_blank" rel="noopener noreferrer">swap ETH on Base</a> or{' '}
                            <a className="underline" href="https://www.bitpont.com/bridge/solana/usdc/base/usdc/" target="_blank" rel="noopener noreferrer">bridge USDC from Solana</a>,{' '}
                            <a className="underline" href="https://www.bitpont.com/bridge/arbitrum/usdc/base/usdc/" target="_blank" rel="noopener noreferrer">bridge Arbitrum USDC</a>,{' '}
                            <a className="underline" href="https://www.bitpont.com/bridge/evm-56/usdc/base/usdc/" target="_blank" rel="noopener noreferrer">bridge Binance-Peg USDC on BNB Smart Chain</a>.
                            {' '}Bitpont may earn a fee; fees and gas can exceed a small deposit. Check the minimum received and use your own Base address.
                            {' '}Refresh the balance after settlement. The Gateway deposit is separate.
                          </p>
                        </details>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Summary Breakdown */}
              <div className="bg-[#FFFDF8] rounded-xl p-4 border border-[#E2D9C5] space-y-2 mb-6">
                <div className="flex justify-between items-center text-xs">
                  <span className="text-[#52525B]">Target Deposit</span>
                  <span className="font-mono font-bold text-[#18181B]">${effectiveAmount || '0.00'} USDC</span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-[#52525B]">Payment Rails</span>
                  <span className="text-[#3F3F46] font-medium">
                    Circle Unified Balance Kit (Arc Gateway Domain 26)
                  </span>
                </div>
                <div className="flex justify-between items-center text-xs">
                  <span className="text-[#52525B]">Destination</span>
                  <span className="font-mono text-[#0E7490] font-semibold truncate max-w-[200px]" title={activeAddress || 'No wallet connected'}>
                    {activeAddress ? `${activeAddress.slice(0, 6)}...${activeAddress.slice(-4)}` : 'Wallet not connected'}
                  </span>
                </div>
              </div>

              {/* Status Banner */}
              {statusMessage && (
                <div
                  className={`p-3.5 rounded-xl border mb-6 text-xs flex items-start gap-2.5 font-sans ${
                    paymentState === 'SUCCESS'
                      ? 'bg-[#ECFDF5] border-emerald-300 text-emerald-900'
                      : paymentState === 'CREATING_SESSION' || paymentState === 'PENDING'
                      ? 'bg-[#ECFEFF] border-cyan-300 text-cyan-900'
                      : 'bg-[#FEF2F2] border-red-300 text-red-900'
                  }`}
                >
                  {paymentState === 'SUCCESS' ? (
                    <CheckCircle2 size={16} className="text-emerald-700 shrink-0 mt-0.5" />
                  ) : paymentState === 'CREATING_SESSION' || paymentState === 'PENDING' ? (
                    <Loader2 size={16} className="text-cyan-700 animate-spin shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle size={16} className="text-red-700 shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1">
                    <div>{statusMessage}</div>
                    {lastDepositTx && paymentState === 'SUCCESS' && (
                      <div className="mt-2 pt-2 border-t border-emerald-300/70">
                        {(() => {
                          const exp = getExplorerForTx(lastDepositTx.hash, null, lastDepositTx.chain);
                          return (
                            <a
                              href={exp.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 font-mono text-[11px] underline text-[#0E7490] hover:text-cyan-900 transition-colors"
                            >
                              <span>View on {exp.name}: {lastDepositTx.hash.slice(0, 10)}...{lastDepositTx.hash.slice(-8)}</span>
                              <ExternalLink size={12} />
                            </a>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Primary Action Button */}
              <div>
                {!hasActiveWallet ? (
                  <button
                    disabled
                    className="w-full py-4 bg-[#E5DEC9] text-[#52525B] font-bold rounded-xl text-sm border border-[#D4CBB3] flex items-center justify-center gap-2 cursor-not-allowed"
                  >
                    <Wallet size={16} />
                    Connect your wallet to continue
                  </button>
                ) : (
                  <button
                    onClick={handleUnifiedKitDeposit}
                    disabled={paymentState === 'CREATING_SESSION' || amountUnits === undefined}
                    className="w-full py-4 bg-gradient-to-r from-blue-600 via-cyan-600 to-blue-600 hover:from-blue-500 hover:to-cyan-500 !text-white font-bold rounded-xl text-sm transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {paymentState === 'CREATING_SESSION' ? (
                      <>
                        <Loader2 size={16} className="animate-spin" />
                        Allocating via Arc Unified Balance Kit...
                      </>
                    ) : (
                      <>
                        <Sparkles size={16} />
                        Deposit ${effectiveAmount || '0.00'} USDC to Arc Unified Balance
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
