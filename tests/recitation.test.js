import test from 'node:test';
import assert from 'node:assert/strict';
import { createRecitationController } from '../src/recitation.js';

test('runs a sample clip and reports its final output and diagnosis', async () => {
  const clip = { name: 'sample' };
  const states = [];
  let options;
  const session = {
    chunks: (async function* () {
      yield { decoded: { text: 'in progress', isFinal: false } };
      yield { decoded: { text: 'finished', isFinal: true } };
    })(),
    async finish() { return { take: 'heads' }; },
  };
  const model = { sampleClips: [clip], async listen(value) { options = value; value.onEvent({ type: 'ended', reason: 'sourceEnd' }); return session; } };
  const client = {
    async prefetch() {},
    async model() { return model; },
    async diagnose() { return { key: { accepted: true }, config: 'fresh', context: 'c16_l64' }; },
  };
  const controller = createRecitationController({
    key: 'test-key', createClient: async () => client,
    onState: state => states.push(state),
  });
  await controller.prepare();
  const result = await controller.runSample();
  assert.equal(options.from, clip);
  assert.equal(options.pace, 'fast');
  assert.equal(options.context, 'c16_l64');
  assert.equal(result.final.text, 'finished');
  assert.equal(result.endedReason, 'sourceEnd');
  assert.equal(result.diagnosis.key.accepted, true);
  assert.deepEqual(states, ['loading', 'ready', 'sampling', 'complete']);
});

test('lets the learner cancel a running diagnostic sample', async () => {
  let finishCalled = false;
  let release;
  let listening;
  const started = new Promise(resolve => { listening = resolve; });
  const stopped = new Promise(resolve => { release = resolve; });
  const session = {
    chunks: (async function* () { await stopped; })(),
    async finish() { finishCalled = true; return {}; },
    async cancel() { release(); },
  };
  const client = { async prefetch() {}, async model() { return { sampleClips: [{ name: 'sample' }], async listen() { listening(); return session; } }; },
    async diagnose() { return { context: 'c16_l64' }; } };
  const controller = createRecitationController({ key: 'test-key', createClient: async () => client });
  await controller.prepare();
  const take = controller.runSample();
  await started;
  await controller.cancel();
  assert.equal((await take).cancelled, true);
  assert.equal(finishCalled, false);
});

test('returns to ready when canceled while a diagnostic sample is opening', { timeout: 1000 }, async () => {
  let release;
  let listening;
  let lateSessionCanceled = false;
  const started = new Promise(resolve => { listening = resolve; });
  const permission = new Promise(resolve => { release = resolve; });
  const client = { async prefetch() {}, async model() { return { sampleClips: [{ name: 'sample' }], async listen() { listening(); return permission; } }; },
    async diagnose() { return { context: 'c16_l64' }; } };
  const states = [];
  const controller = createRecitationController({ key: 'test-key', createClient: async () => client, onState: state => states.push(state) });
  await controller.prepare();
  const take = controller.runSample();
  await started;
  assert.deepEqual(states, ['loading', 'ready', 'sampling']);
  await controller.cancel();
  assert.equal((await take).cancelled, true);
  assert.deepEqual(states, ['loading', 'ready', 'sampling', 'ready']);
  release({ async cancel() { lateSessionCanceled = true; } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(lateSessionCanceled, true);
});

test('waits for an abandoned sample to close before opening another', { timeout: 1000 }, async () => {
  let releaseFirst;
  let releaseSecond;
  let firstStarted;
  let calls = 0;
  let firstCanceled = false;
  const started = new Promise(resolve => { firstStarted = resolve; });
  const firstPermission = new Promise(resolve => { releaseFirst = resolve; });
  const secondStopped = new Promise(resolve => { releaseSecond = resolve; });
  const secondSession = { chunks: (async function* () { await secondStopped; })(), async cancel() { releaseSecond(); } };
  const client = { async prefetch() {}, async model() { return { sampleClips: [{ name: 'sample' }], async listen() {
    calls += 1;
    if (calls === 1) { firstStarted(); return firstPermission; }
    assert.equal(firstCanceled, true);
    return secondSession;
  } }; }, async diagnose() { return { context: 'c16_l64' }; } };
  const controller = createRecitationController({ key: 'test-key', createClient: async () => client });
  await controller.prepare();
  const first = controller.runSample();
  await started;
  await controller.cancel();
  await first;
  const second = controller.runSample();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  releaseFirst({ async cancel() { firstCanceled = true; } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 2);
  await controller.cancel();
  assert.equal((await second).cancelled, true);
});

test('reports a missing development key before trying to create a client', async () => {
  const states = [];
  const controller = createRecitationController({
    key: '', createClient: async () => { throw new Error('must not be called'); },
    onState: (state, message) => states.push([state, message]),
  });
  await assert.rejects(controller.prepare(), /QURANLAB_KEY/);
  assert.equal(states.at(-1)[0], 'error');
});

test('can retry after a temporary model download failure', async () => {
  let attempts = 0;
  const states = [];
  const client = {
    async prefetch() { attempts += 1; if (attempts === 1) throw new Error('temporary'); },
    async model() { return {}; },
  };
  const controller = createRecitationController({ key: 'test-key', createClient: async () => client, onState: state => states.push(state) });
  await assert.rejects(controller.prepare(), /temporary/);
  await controller.retry();
  assert.equal(states.at(-1), 'ready');
});

test('the diagnostic controller exposes only model setup and sample actions', () => {
  const controller = createRecitationController({});
  assert.equal(controller.runMicrophone, undefined);
  assert.equal(controller.finish, undefined);
});

test('the home and reading flow defer model preparation to an explicit action', async () => {
  const { readFileSync } = await import('node:fs');
  const entry = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  const startup = entry.slice(entry.lastIndexOf('path.restoreLocation();'));
  assert.doesNotMatch(startup, /^  await controller.prepare\(\);$/mu);
  assert.match(startup, /if \(sample \|\| engineCheck\) await controller.prepare\(\)/u);
  assert.match(entry, /recorderState === 'idle'/u);
});

test('configuration problems offer reading, and temporary failures offer retry', async () => {
  const { recorderErrorMessage } = await import('../src/recitation.js');
  for (const code of ['missing_key', 'invalid_key', 'server_rejected', 'sdk_too_old']) {
    const result = recorderErrorMessage(Object.assign(new Error('Rejected'), { code }));
    assert.equal(result.retry, false);
    assert.match(result.message, /يمكنكِ القراءة وحفظ تقدّمكِ/u);
  }
  assert.deepEqual(recorderErrorMessage(Object.assign(new Error('Download failed'), { code: 'download_failed' })),
    { message: 'تعذّر تشغيل المسجّل. تحقّقي من الاتصال وحاولي مجددًا.', retry: true });
});
