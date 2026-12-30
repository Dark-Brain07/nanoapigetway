// node --experimental-strip-types --test scripts/test_deposit_balance.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { depositAmounts, readUsdcUnits } from '../lib/depositBalance.ts';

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
