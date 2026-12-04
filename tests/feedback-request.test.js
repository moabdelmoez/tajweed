import test from 'node:test';
import assert from 'node:assert/strict';
import { assessTake } from '../src/feedback/feedback.js';

test('does not judge a take without model calibration', async () => {
  const result = await assessTake({ model: { calibration: null }, heads: {}, context: 'example', surah: 1, ayah: 1, reading: 'hafs', endedReason: 'sourceEnd', completedByUser: true,
    calculate: () => { throw new Error('must not be called'); } });
  assert.deepEqual(result, { status: 'unavailable' });
});

test('requires the learner to choose a surah and ayah before judging', async () => {
  const result = await assessTake({ model: {}, heads: {}, context: 'example', surah: '', ayah: '',
    calculate: () => { throw new Error('must not be called'); } });
  assert.deepEqual(result, { status: 'not-requested' });
});

test('does not judge a different or unknown reading using Hafs calibration', async () => {
  const result = await assessTake({ model: {}, heads: {}, context: 'example', surah: 1, ayah: 1, reading: 'other',
    calculate: () => { throw new Error('must not be called'); } });
  assert.deepEqual(result, { status: 'different-reading' });
});

test('requires an explicit Hafs selection before judging', async () => {
  const result = await assessTake({ model: {}, heads: {}, context: 'example', surah: 1, ayah: 1, endedReason: 'sourceEnd', completedByUser: true,
    calculate: () => { throw new Error('must not be called'); } });
  assert.deepEqual(result, { status: 'different-reading' });
});

test('does not judge a take interrupted by a hidden page', async () => {
  const result = await assessTake({ model: {}, heads: {}, context: 'example', surah: 1, ayah: 1, reading: 'hafs', endedReason: 'hidden', completedByUser: true,
    calculate: () => { throw new Error('must not be called'); } });
  assert.deepEqual(result, { status: 'incomplete' });
});

test('does not judge a take that ended automatically without learner confirmation', async () => {
  const result = await assessTake({ model: {}, heads: {}, context: 'example', surah: 1, ayah: 1, reading: 'hafs', endedReason: 'silence', completedByUser: false,
    calculate: () => { throw new Error('must not be called'); } });
  assert.deepEqual(result, { status: 'incomplete' });
});

test('does not judge a take that was interrupted and then resumed', async () => {
  const result = await assessTake({ model: {}, heads: {}, context: 'example', surah: 1, ayah: 1, reading: 'hafs',
    endedReason: 'sourceEnd', completedByUser: true, interrupted: true,
    calculate: () => { throw new Error('must not be called'); } });
  assert.deepEqual(result, { status: 'incomplete' });
});

test('uses the SDK reference and take context to judge the completed heads', async () => {
  let requested;
  const model = { calibration: { json: { fixture: true } }, reference: {
    async fetch() {}, async units(surah, ayah) { requested = [surah, ayah]; return { units: [2], words: [0] }; },
  } };
  const heads = { full: true };
  const result = await assessTake({ model, heads, context: 'context-a', surah: 2, ayah: 5, reading: 'hafs', endedReason: 'sourceEnd', completedByUser: true,
    calculate: async input => ({ observed: input }) });
  assert.deepEqual(requested, [2, 5]);
  assert.equal(result.status, 'ready');
  assert.equal(result.value.observed.heads, heads);
  assert.equal(result.value.observed.context, 'context-a');
  assert.deepEqual(result.value.observed.reference.units, [2]);
});
