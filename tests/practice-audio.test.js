import assert from 'node:assert/strict';
import test from 'node:test';
import { recordPractice, replayAyah } from '../src/practice-audio.js';
import { createTakeAudio } from '../src/take-audio.js';

function sdkFixture() {
  const received = [];
  let active = false;
  return {
    received,
    model: {
      session({ sampleRate }) {
        assert.equal(active, false);
        active = true;
        const samples = [];
        let finished;
        const complete = new Promise(resolve => { finished = resolve; });
        let ended = false;
        return {
          push(block) { samples.push(...block); },
          chunks: (async function* () { await complete; })(),
          async finish() {
            if (!ended) {
              ended = true;
              active = false;
              received.push({ sampleRate, samples });
              finished();
            }
            return { samples };
          },
          async cancel() { active = false; finished(); },
        };
      },
      async listen({ sampleRate, from }) {
        const session = this.session({ sampleRate });
        session.push(from);
        queueMicrotask(() => session.finish());
        return session;
      },
    },
  };
}

function microphoneFixture(blocks, stop) {
  let closes = 0;
  return {
    get closes() { return closes; },
    sampleRate: 1000,
    async *samples() {
      for (const block of blocks) yield Float32Array.from(block);
      stop.abort();
    },
    close() { closes++; },
  };
}

test('rotates SDK sessions without dropping samples or reopening the microphone', async () => {
  const stop = new AbortController();
  const { model, received } = sdkFixture();
  const microphone = microphoneFixture([[1, 2], [3, 4, 5], [6, 7, 8]], stop);
  const take = await recordPractice({
    model, openMicrophone: async () => microphone, stopSignal: stop.signal, rolloverMs: 3,
  });
  try {
    assert.equal(microphone.closes, 1);
    assert.equal(take.durationMs, 8);
    assert.deepEqual(received.map(({ samples }) => samples), [[1, 2, 3], [4, 5, 6], [7, 8]]);
    assert.deepEqual([...await take.audio.read(2, 7)], [3, 4, 5, 6, 7]);
  } finally { await take.audio.dispose(); }
});

test('a canceled microphone request closes the late microphone before opening an SDK session', async () => {
  const abort = new AbortController();
  const { model, received } = sdkFixture();
  const microphone = microphoneFixture([], new AbortController());
  const take = await recordPractice({
    model, signal: abort.signal,
    async openMicrophone() { abort.abort(); return microphone; },
  });
  assert.equal(take.status, 'cancelled');
  assert.equal(microphone.closes, 1);
  assert.deepEqual(received, []);
});

test('drains samples captured before Stop out of the microphone queue', async () => {
  const stop = new AbortController();
  const { model, received } = sdkFixture();
  const take = await recordPractice({
    model, stopSignal: stop.signal,
    openMicrophone: async () => ({
      sampleRate: 1000,
      async *samples() {
        yield Float32Array.of(1, 2);
        stop.abort();
        yield Float32Array.of(3, 4);
      },
      close() {},
    }),
  });
  try { assert.deepEqual(received[0].samples, [1, 2, 3, 4]); }
  finally { await take.audio.dispose(); }
});

test('replay sends only the selected ayah samples at the rate used to record them', async () => {
  const { model, received } = sdkFixture();
  const audio = createTakeAudio({ pageSamples: 4 });
  await audio.append(Float32Array.from([20, 21, 22, 23, 24, 25, 26]));
  const heads = await replayAyah({ model, audio, sampleRate: 1000, startMs: 2, endMs: 6 });
  assert.deepEqual(heads.samples, [22, 23, 24, 25]);
  assert.deepEqual(received, [{ sampleRate: 1000, samples: [22, 23, 24, 25] }]);
  await audio.dispose();
});

test('keeps early audio available when temporary storage is unavailable', async () => {
  const audio = createTakeAudio({ pageSamples: 2, memoryPages: 1, openSpill: async () => { throw new Error('Quota'); } });
  await audio.append(Float32Array.from([1, 2, 3, 4, 5, 6]));
  assert.deepEqual([...await audio.read(0, 2)], [1, 2]);
  assert.equal(await audio.read(1, 3), null);
  await audio.dispose();
});
