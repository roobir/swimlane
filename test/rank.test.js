// Fractional ranks: always strictly between the neighbours, and stable over many inserts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { between, isRank } from '../src/domain/rank.js';

test('first, before and after', () => {
  const a = between(null, null);
  const before = between(null, a);
  const after = between(a, null);
  assert.ok(before < a && a < after);
  assert.ok([a, before, after].every(isRank));
});

test('repeated inserts between two neighbours stay ordered', () => {
  let lo = between(null, null);
  const hi = between(lo, null);
  for (let i = 0; i < 200; i++) {
    const mid = between(lo, hi);
    assert.ok(lo < mid && mid < hi, `${lo} < ${mid} < ${hi}`);
    lo = mid;
  }
});

test('adjacent digits and prepend edge cases', () => {
  assert.ok(between('0', '1') > '0' && between('0', '1') < '1');
  const r = between(null, '0V');
  assert.ok(r < '0V');
  assert.throws(() => between('b', 'a'), /lower must sort before upper/);
});
