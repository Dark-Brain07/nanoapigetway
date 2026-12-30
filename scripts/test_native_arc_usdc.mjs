import assert from 'node:assert/strict';

const ARC_USDC_CONTRACT = '0x3600000000000000000000000000000000000000';
const ARC_NATIVE_USDC_PRECOMPILE = '0xfffffffffffffffffffffffffffffffffffffffe';
const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';

function verifyArcTransferReceipt(receipt, payer, seller, requiredAmount) {
  if (!receipt || receipt.status !== 'success') {
    return { success: false, error: 'Transaction failed or not confirmed on Arc Mainnet' };
  }
  const logs = Array.isArray(receipt.logs) ? receipt.logs : [];
  const erc20Log = logs.find(
    (log) =>
      log.address?.toLowerCase() === ARC_USDC_CONTRACT.toLowerCase() &&
      log.topics?.[0]?.toLowerCase() === TRANSFER_TOPIC
  );
  const nativeLog = !erc20Log
    ? logs.find(
        (log) =>
          log.address?.toLowerCase() === ARC_NATIVE_USDC_PRECOMPILE &&
          log.topics?.[0]?.toLowerCase() === TRANSFER_TOPIC &&
          log.topics?.[2] &&
          `0x${log.topics[2].slice(26)}`.toLowerCase() === seller.toLowerCase()
      )
    : null;
  const transferLog = erc20Log || nativeLog;
  if (!transferLog || !transferLog.topics?.[2]) {
    return { success: false, error: 'No Arc USDC Transfer event found in transaction receipt' };
  }
  const fromAddr = transferLog.topics[1] ? `0x${transferLog.topics[1].slice(26)}`.toLowerCase() : '';
  const toAddr = `0x${transferLog.topics[2].slice(26)}`.toLowerCase();
  const transferredValue = BigInt(transferLog.data);
  const requiredUnits = erc20Log
    ? BigInt(requiredAmount)
    : BigInt(requiredAmount) * 1_000_000_000_000n;
  if (toAddr !== seller.toLowerCase()) return { success: false, error: 'Recipient mismatch' };
  if (payer && fromAddr !== payer.toLowerCase()) return { success: false, error: 'Sender mismatch' };
  if (transferredValue < requiredUnits) return { success: false, error: 'Amount insufficient' };
  return { success: true, sender: fromAddr, blockNumber: Number(receipt.blockNumber) };
}

// Fetch real Arc Mainnet receipt for 0xe6c8dd4f...6ac6a04 (read-only RPC, $0 spent)
const txHash = '0xe6c8dd4f09fc4ae25bc311ac3d25e0c0a073c85f449cfd1f85ba491ee6ac6a04';
const payer = '0x194CCC94BD4d2302f85d9F711b38D4B34cF1aA3d';
const seller = '0xfd4960F33670f3477ebe817B184dd59fC4961437';

const rpcRes = await fetch('https://rpc.mainnet.arc.io', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'eth_getTransactionReceipt', params: [txHash] }),
});
const rpcJson = await rpcRes.json();
assert.ok(rpcJson.result, 'Receipt must exist on Arc Mainnet');
const normalizedReceipt = {
  ...rpcJson.result,
  status: rpcJson.result.status === '0x1' ? 'success' : 'reverted',
  blockNumber: BigInt(rpcJson.result.blockNumber),
};

const resOk = verifyArcTransferReceipt(normalizedReceipt, payer, seller, '1000');
assert.equal(resOk.success, true, 'Native Arc USDC 0.001 transfer must verify for requiredAmount=1000');
assert.equal(resOk.sender, payer.toLowerCase());

const resUnderpaid = verifyArcTransferReceipt(normalizedReceipt, payer, seller, '2000');
assert.equal(resUnderpaid.success, false, 'Underpaid native transfer must fail');

console.log('PASS [1/2]: Real Arc Mainnet native USDC receipt 0xe6c8dd...6ac6a04 verified for $0.001');
console.log('PASS [2/2]: Underpaid native Arc USDC rejected');
