/**
 * NanoAPI Gateway — Prepared Real Mainnet Settlement Test Script (DO NOT RUN WITHOUT FUNDED TEST WALLET)
 *
 * Usage (owner manual test only):
 *   TEST_PAYER_PRIVATE_KEY=0x... TEST_BASE_URL=https://your-domain.com node scripts/test_real_settlement.mjs
 *
 * Checklist before running:
 * 1. Fund a separate test wallet with ~$1.00 USDC on Arc Mainnet (Chain 5042) or Circle Gateway Domain 26.
 * 2. Ensure TEST_PAYER_PRIVATE_KEY is NOT the same address as PAYMENT_RECEIVER_ADDRESS (self-transfer is rejected).
 * 3. Verify txHash on https://explorer.arc.io and check Supabase `public.payments` for the settled row.
 */

import { createWalletClient, http, parseAbi } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';

const BASE_URL = process.env.TEST_BASE_URL || 'http://localhost:3000';
const PAYER_PK = process.env.TEST_PAYER_PRIVATE_KEY || '';
const ARC_RPC = 'https://rpc.mainnet.arc.io';
const ARC_USDC = '0x3600000000000000000000000000000000000000';

if (!/^0x[0-9a-fA-F]{64}$/.test(PAYER_PK)) {
  console.error('Aborted: set TEST_PAYER_PRIVATE_KEY=0x... in your shell (never commit it) to run a real ~$1 Arc Mainnet test.');
  process.exit(1);
}

const endpoint = `${BASE_URL}/api/token-intel?chain=base&address=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`;

// Step 1: Fetch 402 quote
const quoteRes = await fetch(endpoint);
if (quoteRes.status !== 402) {
  throw new Error(`Expected 402 quote, got HTTP ${quoteRes.status}`);
}
const quote = await quoteRes.json();
const directReq = quote.accepts.find((a) => a.scheme === 'direct-arc');
if (!directReq) throw new Error('No direct-arc requirement returned');

// Step 2: Send real USDC transfer on Arc Mainnet
const account = privateKeyToAccount(PAYER_PK);
const wallet = createWalletClient({ account, transport: http(ARC_RPC) });
const txHash = await wallet.writeContract({
  address: ARC_USDC,
  abi: parseAbi(['function transfer(address to, uint256 amount) returns (bool)']),
  functionName: 'transfer',
  args: [directReq.payTo, BigInt(directReq.amount)],
});
console.log('Submitted Arc Mainnet USDC tx:', txHash);

// Step 3: Call paid endpoint with X-Payment header
const paidRes = await fetch(endpoint, {
  headers: {
    'X-Payment': JSON.stringify({
      scheme: 'direct-arc',
      payer: account.address,
      txHash,
    }),
  },
});
console.log('Paid endpoint HTTP status:', paidRes.status);
console.log(await paidRes.json());
