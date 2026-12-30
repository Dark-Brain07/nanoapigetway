// node --experimental-strip-types --test scripts/test_deposit_balance.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { depositAmounts, parseDepositUnits, readUsdcUnits, fundedDepositAlternative, verifiedDepositBalances } from '../lib/depositBalance.ts';

test('a failed or truncated RPC response is distinct from a zero balance', () => {
  const zero = '0x' + '0'.repeat(64);
  assert.equal(readUsdcUnits({ result: zero }), '0');
  assert.equal(readUsdcUnits({ result: '0x' + 'f'.repeat(64) }), (2n ** 256n - 1n).toString());
  for (const response of [null, {}, { error: {}, result: zero }, { result: '0x' }, { result: '0x00' }]) {
    assert.equal(readUsdcUnits(response), undefined);
  }
  assert.deepEqual(depositAmounts(undefined, '5', 'Base'), {});
  assert.equal(depositAmounts(0n, '5', 'Base').shortfall, '5');
});

test('Max cannot round up a deposit by one micro-USDC', () => {
  const { max, shortfall } = depositAmounts(9999n, '0.01', 'Base');
  assert.equal(max, '0.009999');
  assert.equal(shortfall, '0.000001');
  assert.equal(depositAmounts(9999n, max, 'Base').shortfall, undefined);
  assert.equal(depositAmounts(10001n, '0.01', 'Base').shortfall, undefined);
});

test('a large balance keeps every digit and Arc keeps its gas reserve', () => {
  assert.equal(depositAmounts(9007199254740993n, '1', 'Polygon').max, '9007199254.740993');
  assert.equal(depositAmounts(2001n, '1', 'Arc').max, '0.000001');
  assert.equal(depositAmounts(2000n, '1', 'Arc').max, undefined);
  assert.equal(depositAmounts(1999n, '1', 'Arc').max, undefined);
});

test('never suggest funding for invalid or over-precise input', () => {
  for (const input of ['', '-1', '0', '1e2', '1.0000001', 'NaN']) {
    assert.equal(depositAmounts(0n, input, 'Base').shortfall, undefined);
  }
});

test('only accept exact supported network and USDC identities for alternative balances', () => {
  const base = { chainId: 8453, usdcContract: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', usdcBalanceUnits: '9999' };
  const arb = { chainId: 42161, usdcContract: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', usdcBalanceUnits: '10000' };
  assert.deepEqual(verifiedDepositBalances({ Base: base, Arbitrum: arb }), { Base: 9999n, Arbitrum: 10000n });
  for (const other of [
    { ...arb, chainId: 421614 },
    { ...arb, usdcContract: '0xff970a61a04b1ca14834a43f5de4533ebddb5cc8' },
    { ...arb, usdcBalanceUnits: undefined },
    { ...arb, usdcBalanceUnits: '-1' },
    { ...arb, usdcBalanceUnits: (2n ** 256n).toString() },
    null,
  ]) {
    const balances = verifiedDepositBalances({ Base: base, Arbitrum: other, Unsupported: arb });
    assert.deepEqual(balances, { Base: 9999n });
    assert.equal(fundedDepositAlternative(balances, '0.01', 'Base'), undefined);
  }
  assert.deepEqual(verifiedDepositBalances(null), {});
});

test('a funded accepted source takes precedence over external funding', () => {
  const balances = { Base: 9999n, Arbitrum: 10000n };
  assert.equal(fundedDepositAlternative(balances, '0.01', 'Base'), 'Arbitrum');
  assert.equal(fundedDepositAlternative(balances, '0.010001', 'Base'), undefined);
  assert.equal(fundedDepositAlternative(balances, '0.01', 'Arbitrum'), undefined);
  assert.equal(fundedDepositAlternative({ Base: 9999n, Polygon: 10000n }, '0.01', 'Base'), 'Polygon');
  assert.equal(fundedDepositAlternative({ Base: 9999n, Avalanche: 10000n }, '0.01', 'Base'), 'Avalanche');
  assert.equal(fundedDepositAlternative({ Base: 9999n, Ethereum: 10000n }, '0.01', 'Base'), 'Ethereum');
  assert.equal(fundedDepositAlternative({ Arc: 11999n }, '0.01', 'Base'), undefined);
  assert.equal(fundedDepositAlternative({ Arc: 12000n }, '0.01', 'Base'), 'Arc');
  for (const amount of ['', '0', '-1', '1e-2', '0.0000001']) {
    assert.equal(fundedDepositAlternative(balances, amount, 'Base'), undefined);
  }
});

test('Arc shortfalls use the same 0.002 USDC gas reserve as Max and alternate sources', () => {
  assert.deepEqual(depositAmounts(11999n, '0.01', 'Arc'), { max: '0.009999', shortfall: '0.000001' });
  assert.equal(depositAmounts(12000n, '0.01', 'Arc').shortfall, undefined);
  assert.equal(depositAmounts(0n, '0.01', 'Arc').shortfall, '0.012');
  assert.equal(depositAmounts(0n, '0', 'Arc').shortfall, undefined);
  assert.equal(depositAmounts(10000n, '0.01', 'Base').shortfall, undefined);
});

test('fractional input and uint256 limits agree across the shortfall and alternative checks', () => {
  assert.equal(depositAmounts(9999n, '.01', 'Base').shortfall, '0.000001');
  assert.equal(fundedDepositAlternative({ Polygon: 10000n }, '.01', 'Base'), 'Polygon');
  const overflow = '9'.repeat(72);
  assert.equal(depositAmounts(0n, overflow, 'Base').shortfall, undefined);
  assert.equal(fundedDepositAlternative({ Polygon: 10n ** 79n }, overflow, 'Base'), undefined);
});

test('deposit units cannot round, overflow or turn a positive input into zero', () => {
  for (const bad of ['', '.', '0', '-1', '1e-2', '1.0000009', '0.0000006', '0.0000001', '9'.repeat(72)]) {
    assert.equal(parseDepositUnits(bad), undefined);
  }
  assert.equal(parseDepositUnits('.01'), 10000n);
  assert.equal(parseDepositUnits('0.000001'), 1n);
  const max = 2n ** 256n - 1n;
  const toUsdc = units => units.toString().slice(0, -6) + '.' + units.toString().slice(-6);
  assert.equal(parseDepositUnits(toUsdc(max)), max);
  assert.equal(parseDepositUnits(toUsdc(max + 1n)), undefined);
});
