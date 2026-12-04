import test from 'node:test';
import assert from 'node:assert/strict';
import { compareVector } from '../src/feedback/live-compare.js';

test('accepts values within the published tolerances', () => {
  const expected = { fused: 1.2, p_held: 0.4, spans: [[0, 1, 3]], flagged: true };
  const actual = { fused: 1.2005, p_held: 0.40005, spans: [[0, 1, 3]], flagged: true };
  assert.equal(compareVector(actual, expected, { llr: 0.001, probability: 0.0001, ratio: 0.001 }), null);
});

test('rejects a changed flag or misaligned frame even when scores are close', () => {
  assert.match(compareVector({ spans: [[0, 1, 4]], flagged: false }, { spans: [[0, 1, 3]], flagged: true },
    { llr: 0.001, probability: 0.0001, ratio: 0.001 }), /spans/);
});
