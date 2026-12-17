import { defineChain } from 'viem';

export const ARC_CHAIN_ID = 5042;
export const ARC_CAIP2_NETWORK = 'eip155:5042';
export const APP_PUBLIC_URL = (
  process.env.NEXT_PUBLIC_APP_URL ||
  process.env.NEXT_PUBLIC_SITE_URL ||
  'https://nanoapigetway.vercel.app'
).replace(/\/+$/, '');
export const ARC_RPC_URL = process.env.NEXT_PUBLIC_ARC_RPC || 'https://rpc.mainnet.arc.io';
export const ARC_EXPLORER_URL = process.env.NEXT_PUBLIC_ARC_EXPLORER || 'https://explorer.arc.io';
export const ARC_USDC_CONTRACT = '0x3600000000000000000000000000000000000000';
export const ARC_USDC_DECIMALS = 6;
export const ARC_GAS_DECIMALS = 18;
export const ARC_ESTIMATED_GAS_USD = '~$0.000001';

// Circle Gateway Mainnet Configuration
export const CIRCLE_GATEWAY_API_URL = 'https://gateway-api.circle.com';
export const CIRCLE_GATEWAY_WALLET = '0x77777777Dcc4d5A8B6E418Fd04D8997ef11000eE';
export const CIRCLE_GATEWAY_MINTER = '0x2222222d7164433c4C09B0b0D809a9b52C04C205';
export const CIRCLE_GATEWAY_DOMAIN = 26; // Arc Mainnet domain in Circle Gateway
export const CIRCLE_BATCHING_NAME = 'GatewayWalletBatched';
export const CIRCLE_BATCHING_VERSION = '1';

// Viem Chain Definition for Arc Mainnet
export const ARC_MAINNET = defineChain({
  id: ARC_CHAIN_ID,
  name: 'Arc Mainnet',
  nativeCurrency: {
    name: 'USDC',
    symbol: 'USDC',
    decimals: ARC_GAS_DECIMALS,
  },
  rpcUrls: {
    default: { http: [ARC_RPC_URL] },
    public: { http: [ARC_RPC_URL] },
  },
  blockExplorers: {
    default: {
      name: 'Arc Explorer',
      url: ARC_EXPLORER_URL,
    },
  },
  contracts: {
    circleGatewayWallet: {
      address: CIRCLE_GATEWAY_WALLET,
    },
    circleGatewayMinter: {
      address: CIRCLE_GATEWAY_MINTER,
    },
  },
  testnet: false,
});

/**
 * Authoritative Server-Side Pricing Definition.
 * Prices in USD string and exact atomic USDC units (6 decimals).
 */
export interface EndpointPricing {
  priceUsd: string;
  atomicAmount: string; // 6 decimals
  description: string;
}

export const API_PRICING: Record<string, EndpointPricing> = {
  '/api/weather': {
    priceUsd: '$0.001',
    atomicAmount: '1000',
    description: 'Real-time weather data query (1 call)',
  },
  '/api/crypto': {
    priceUsd: '$0.001',
    atomicAmount: '1000',
    description: 'Live crypto asset market quote (1 call)',
  },
  '/api/crypto-price': {
    priceUsd: '$0.001',
    atomicAmount: '1000',
    description: 'Live cryptocurrency prices (1 call)',
  },
  '/api/news': {
    priceUsd: '$0.002',
    atomicAmount: '2000',
    description: 'Breaking global financial headlines (1 call)',
  },
  '/api/ai-summary': {
    priceUsd: '$0.005',
    atomicAmount: '5000',
    description: 'AI-powered document and data synthesis (1 call)',
  },
  '/api/translate': {
    priceUsd: '$0.003',
    atomicAmount: '3000',
    description: 'Real-time multi-lingual neural translation (1 call)',
  },
  '/api/token-info': {
    priceUsd: '$0.001',
    atomicAmount: '1000',
    description: 'On-chain token metadata & contract statistics (1 call)',
  },
  '/api/chat': {
    priceUsd: '$0.0001',
    atomicAmount: '100',
    description: 'AI Assistant inference per message (1 call)',
  },
  '/api/dex-pair': {
    priceUsd: '$0.001',
    atomicAmount: '1000',
    description: 'DexScreener token pair price, liquidity & volume (1 call)',
  },
  '/api/market': {
    priceUsd: '$0.001',
    atomicAmount: '1000',
    description: 'CoinGecko market cap, price & 24h change (1 call)',
  },
  '/api/gas': {
    priceUsd: '$0.001',
    atomicAmount: '1000',
    description: 'Live EVM gas price tracker for Arc, Base & Ethereum (1 call)',
  },
  '/api/fx': {
    priceUsd: '$0.001',
    atomicAmount: '1000',
    description: 'ECB foreign exchange rates via Frankfurter (1 call)',
  },
  '/api/fear-greed': {
    priceUsd: '$0.001',
    atomicAmount: '1000',
    description: 'Crypto Fear & Greed Index (1 call)',
  },
  '/api/wallet': {
    priceUsd: '$0.001',
    atomicAmount: '1000',
    description: 'On-chain native and USDC wallet balance (1 call)',
  },
  '/api/time': {
    priceUsd: '$0.0005',
    atomicAmount: '500',
    description: 'Authoritative world time for any IANA timezone (1 call)',
  },
  '/api/country': {
    priceUsd: '$0.0005',
    atomicAmount: '500',
    description: 'Country metadata, currency & population via REST Countries (1 call)',
  },
  '/api/token-intel': {
    priceUsd: '$0.005',
    atomicAmount: '5000',
    description: 'Flagship Token Intel Bundle: price, liquidity, holders, security flags & 0-100 risk score (1 call)',
  },
  '/api/rug-check': {
    priceUsd: '$0.002',
    atomicAmount: '2000',
    description: 'Fast GoPlus rug check: honeypot, taxes, mintable, hidden owner & SAFE/CAUTION/DO NOT BUY verdict (1 call)',
  },
  '/api/funding': {
    priceUsd: '$0.002',
    atomicAmount: '2000',
    description: 'Live perpetual funding rate, next funding time & open interest from Binance/Bybit (1 call)',
  },
  '/api/trending': {
    priceUsd: '$0.002',
    atomicAmount: '2000',
    description: 'Top trending DEX tokens & new pairs with price, liquidity, 24h volume & pair age (1 call)',
  },
  '/api/sentiment': {
    priceUsd: '$0.002',
    atomicAmount: '2000',
    description: 'Combined Fear & Greed Index plus 3-line 24h crypto news sentiment read (1 call)',
  },
  '/api/research-summary': {
    priceUsd: '$0.005',
    atomicAmount: '5000',
    description: 'Live-data-grounded AI research brief combining token intel, news, and sentiment (1 call)',
  },
  '/api/market-bundle': {
    priceUsd: '$0.005',
    atomicAmount: '5000',
    description: 'Market Bundle: spot price, perpetual funding/OI, Fear & Greed Index, and trending DEX tokens in one call',
  },
  '/api/wallet-pnl': {
    priceUsd: '$0.005',
    atomicAmount: '5000',
    description: 'Solana wallet portfolio value, holdings, 30d realized flow & top counterparties via Helius (1 call)',
  },
  '/api/whale-watch': {
    priceUsd: '$0.003',
    atomicAmount: '3000',
    description: 'Top 10 largest Solana token transfers with USD values, buy/sell direction & top-10 holder flags (1 call)',
  },
};

/**
 * Safety Limits
 */
export const SAFETY_LIMITS = {
  MAX_SINGLE_PAYMENT_USDC: Number(process.env.MAX_SINGLE_PAYMENT_USDC || '1.0'),
  MAX_DAILY_SPEND_USDC: Number(process.env.MAX_DAILY_SPEND_USDC || '10.0'),
};
