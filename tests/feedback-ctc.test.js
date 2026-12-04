import test from 'node:test';
import assert from 'node:assert/strict';
import { ctcLogLikelihood } from '../src/feedback/ctc.js';

test('sums all valid CTC paths including repeated target frames', () => {
  const head = { frames: 2, classes: 2, values: [Math.log(0.6), Math.log(0.4), Math.log(0.6), Math.log(0.4)] };
  assert.ok(Math.abs(ctcLogLikelihood(head, [1]) - Math.log(0.64)) < 1e-12);
});

test('repeated target units require a blank between them', () => {
  const head = { frames: 2, classes: 2, values: [Math.log(0.6), Math.log(0.4), Math.log(0.6), Math.log(0.4)] };
  assert.equal(ctcLogLikelihood(head, [1, 1]), -Infinity);
});

test('an empty target admits only blank frames', () => {
  const head = { frames: 2, classes: 2, values: [Math.log(0.6), Math.log(0.4), Math.log(0.7), Math.log(0.3)] };
  assert.ok(Math.abs(ctcLogLikelihood(head, []) - Math.log(0.42)) < 1e-12);
});

test('does not score states that cannot reach the end of a tightly timed take', () => {
  const sequence = [1, 2, 1, 3, 2, 3, 1, 2];
  let reads = 0;
  const values = new Proxy({}, { get() { reads++; return Math.log(0.25); } });
  const score = ctcLogLikelihood({ frames: 8, classes: 4, values }, sequence);
  assert.ok(Math.abs(score - 8 * Math.log(0.25)) < 1e-12);
  assert.ok(reads < 30, `Read ${reads} emissions for an eight-frame path`);
});

test('candidate scoring reuses an unchanged prefix with exact likelihoods', async () => {
  const { createCtcScorer } = await import('../src/feedback/ctc.js');
  const frames = 30;
  const classes = 4;
  const values = Float64Array.from({ length: frames * classes }, (_, i) => Math.log((i % 13 + 1) / 14));
  const head = { frames, classes, values };
  const sequence = [1, 2, 2, 3, 1, 3];
  const score = createCtcScorer(head, sequence);
  for (const candidate of [sequence, [1, 2, 2], [1, 2, 2, 3, 1, 2], [...sequence, 1], [2, 2, 3]]) {
    assert.equal(score(candidate), ctcLogLikelihood(head, candidate));
  }
});
