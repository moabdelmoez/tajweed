import assert from 'node:assert/strict';
import test from 'node:test';
import { createPracticeSession } from '../src/practice-session.js';

test('Stop moves from the selected ayah to review, which stays available when canceled', { timeout: 3000 }, async () => {
  const states = [];
  const microphoneClosed = Promise.withResolvers();
  const capturePushed = Promise.withResolvers();
  const positioned = Promise.withResolvers();
  const replayStarted = Promise.withResolvers();
  const replayEnded = Promise.withResolvers();
  const units = [2, 3, 4, 5, 6, 7];
  const reference = { units, words: [0, 0, 0, 1, 1, 1], wordCount: 2 };
  const tokens = units.map((id, index) => ({ id, firstMs: index * 100, lastMs: index * 100 + 80 }));
  let replayCanceled = false;
  let review;
  const model = {
    calibration: { json: {} },
    reference: {
      async fetch() {},
      async units(_, ayah) { return ayah === 2 ? reference : { units: [8, 9, 10], words: [0, 0, 0] }; },
    },
    session({ context }) {
      assert.equal(context, 'c16_l64');
      const ended = Promise.withResolvers();
      return {
        push: capturePushed.resolve,
        chunks: (async function* () {
          await capturePushed.promise;
          yield { heads: new Map(), decoded: { tokens, settled: tokens.length } };
          await ended.promise;
        })(),
        async finish() { ended.resolve(); },
        async cancel() { ended.resolve(); },
      };
    },
    async listen({ context, from }) {
      replayStarted.resolve({ context, length: from.length });
      return {
        chunks: (async function* () { await replayEnded.promise; })(),
        async cancel() { replayCanceled = true; replayEnded.resolve(); },
      };
    },
  };
  const practice = createPracticeSession({
    async openMicrophone() {
      return {
        sampleRate: 1000,
        async *samples() { yield new Float32Array(700); await microphoneClosed.promise; },
        close: microphoneClosed.resolve,
      };
    },
    onState: (state, detail) => states.push([state, detail]),
    onPosition: positioned.resolve,
    onReview: result => { review = result; },
  });
  const client = { async diagnose() { return { context: 'c16_l64' }; } };
  const take = practice.start({ client, model, surah: 114, ayah: 2, ayahCount: 2, reading: 'hafs' });

  assert.deepEqual(await positioned.promise, { surah: 114, ayah: 2, word: 1, reference: { ...reference, ayah: 2 } });
  practice.stop();
  assert.deepEqual(await replayStarted.promise, { context: 'c16_l64', length: 700 });
  practice.cancel('hidden');
  assert.equal(replayCanceled, false);
  assert.equal(practice.cancel(), true);
  await take;

  assert.equal(replayCanceled, true);
  assert.deepEqual(states.map(([state]) => state), ['requesting', 'listening', 'finishing', 'checking', 'canceling', 'complete']);
  assert.deepEqual(states[3][1], { progress: { ayah: 2, current: 1, total: 1 } });
  assert.deepEqual(review.results.map(({ ayah, status }) => [ayah, status]), [[2, 'cancelled']]);
  assert.equal(practice.cancel(), false);
});

test('backgrounding during permission closes the late microphone before a new take can start', async () => {
  const states = [];
  const permission = Promise.withResolvers();
  let opens = 0;
  let closes = 0;
  const practice = createPracticeSession({
    async openMicrophone() {
      opens++;
      if (opens > 1) throw new Error('Permission denied');
      return permission.promise;
    },
    onState: (state, detail) => states.push([state, detail]),
    onPosition: () => assert.fail('A canceled microphone must not emit positions'),
    onReview: () => assert.fail('A canceled recording must not be reviewed'),
  });
  const selection = { client: { async diagnose() { return {}; } }, model: {}, surah: 114, ayah: 1, ayahCount: 6 };
  const take = practice.start(selection);
  practice.cancel('hidden');
  await practice.start(selection);
  assert.equal(opens, 1);

  permission.resolve({ sampleRate: 1000, close() { closes++; } });
  await take;
  assert.equal(closes, 1);
  assert.deepEqual(states, [['requesting', undefined], ['ready', { interrupted: true }]]);

  await practice.start(selection);
  assert.equal(opens, 2);
  assert.equal(states.at(-1)[0], 'ready');
  assert.equal(states.at(-1)[1].error.message, 'Permission denied');
});
