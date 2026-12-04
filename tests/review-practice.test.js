import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewPractice } from '../src/review-practice.js';

const range = (ayah, status = 'complete') => ({ ayah, status, startMs: 0, endMs: 20 });

function reviewFixture() {
  const heads = {};
  const evaluated = [];
  const sessions = [];
  return {
    evaluated, sessions,
    options: {
      surah: 2, reading: 'hafs', context: 'c16_l64', sampleRate: 16000,
      audio: { async read() { return new Float32Array(320); } },
      model: {
        calibration: { json: {} },
        reference: {
          async fetch() {},
          async units(_, ayah) { return { ayah }; },
        },
        async listen() {
          sessions.push(heads);
          return { chunks: [], async finish() { return heads; }, async cancel() {} };
        },
      },
      async calculate({ reference }) {
        evaluated.push(reference.ayah);
        return { sites: [] };
      },
    },
  };
}

test('only replays complete ayat and carries other statuses into review', async () => {
  const { options, evaluated } = reviewFixture();
  const results = await reviewPractice({ ...options, ranges: [range(1), range(2, 'unclear'), range(3, 'incomplete')] });
  assert.deepEqual(evaluated, [1]);
  assert.deepEqual(results.map(result => result.status), ['ready', 'unclear', 'incomplete']);
});

test('does not send already captured samples into a second share-enabled session', async () => {
  const { options, sessions } = reviewFixture();
  const results = await reviewPractice({ ...options, ranges: [range(1)], sharing: { isOn: true } });
  assert.deepEqual(sessions, []);
  assert.equal(results[0].status, 'sharing');
});

test('canceling review preserves finished results and leaves remaining ayat unchecked', async () => {
  const { options, evaluated } = reviewFixture();
  const cancel = new AbortController();
  const results = await reviewPractice({
    ...options, ranges: [range(1), range(2), range(3)], signal: cancel.signal,
    onProgress({ ayah }) { if (ayah === 2) cancel.abort(); },
  });
  assert.deepEqual(evaluated, [1]);
  assert.deepEqual(results.map(result => result.status), ['ready', 'cancelled', 'cancelled']);
});

test('a stalled replay opening times out and the next ayah is checked', { timeout: 1000 }, async () => {
  const { options, evaluated } = reviewFixture();
  const opening = Promise.withResolvers();
  const closed = Promise.withResolvers();
  const listen = options.model.listen;
  let calls = 0;
  options.model.listen = () => ++calls === 1 ? opening.promise : listen();
  const results = await reviewPractice({ ...options, ranges: [range(1), range(2)], timeoutMs: 10 });
  assert.deepEqual(evaluated, [2]);
  assert.deepEqual(results.map(result => result.status), ['unavailable', 'ready']);
  opening.resolve({ async cancel() { closed.resolve(); } });
  await closed.promise;
});

test('Cancel works while the SDK is still opening a replay', { timeout: 1000 }, async () => {
  const { options } = reviewFixture();
  const started = Promise.withResolvers();
  const cancel = new AbortController();
  options.model.listen = () => {
    started.resolve();
    return new Promise(() => {});
  };
  const review = reviewPractice({ ...options, ranges: [range(1), range(2)], signal: cancel.signal });
  await started.promise;
  cancel.abort();
  assert.deepEqual((await review).map(result => result.status), ['cancelled', 'cancelled']);
});

test('review reuses the reference already loaded for tracking', async () => {
  const { options, evaluated } = reviewFixture();
  options.model.reference.fetch = () => assert.fail('Reference was already fetched');
  options.model.reference.units = () => assert.fail('Ayah reference was already loaded');
  const references = new Map([[2, { ayah: 2 }]]);
  const results = await reviewPractice({ ...options, references, ranges: [range(2)] });
  assert.deepEqual(evaluated, [2]);
  assert.equal(results[0].status, 'ready');
});
