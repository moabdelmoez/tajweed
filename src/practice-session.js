import { createAyahTracker } from './ayah-tracking.js';
import { recordPractice } from './practice-audio.js';
import { reviewPractice } from './review-practice.js';

export function createPracticeSession({ openMicrophone, onState, onPosition, onReview }) {
  const referenceCache = new WeakMap();
  let active;

  async function loadReferences(model, surah, fromAyah, ayahCount) {
    if (!model.reference) return [];
    let cache = referenceCache.get(model);
    if (!cache) {
      cache = { fetched: model.reference.fetch(), ayat: new Map() };
      referenceCache.set(model, cache);
    }
    try {
      await cache.fetched;
      return await Promise.all(Array.from({ length: ayahCount - fromAyah + 1 }, (_, index) => {
        const ayah = fromAyah + index;
        const key = `${surah}:${ayah}`;
        if (!cache.ayat.has(key)) {
          cache.ayat.set(key, model.reference.units(surah, ayah).then(reference => ({ ...reference, ayah })).catch(error => {
            cache.ayat.delete(key);
            throw error;
          }));
        }
        return cache.ayat.get(key);
      }));
    } catch {
      if (referenceCache.get(model) === cache) referenceCache.delete(model);
      return [];
    }
  }

  async function start({ client, model, surah, ayah, ayahCount, reading }) {
    if (active || !model) return;
    const task = { cancel: new AbortController(), stop: new AbortController() };
    active = task;
    const signal = task.cancel.signal;
    let take;
    let finalState = 'ready';
    let detail;

    try {
      onState('requesting');
      const context = client.diagnose().then(diagnosis => diagnosis.context || model.defaultContext,
        () => model.defaultContext);
      const references = new Map();
      const tracker = loadReferences(model, surah, ayah, ayahCount).then(remaining => {
        for (const reference of remaining) references.set(reference.ayah, reference);
        return remaining.length ? createAyahTracker(remaining) : null;
      });
      tracker.catch(() => {});

      take = await recordPractice({
        model, context, tracker, openMicrophone, signal, stopSignal: task.stop.signal,
        onListening() {
          task.listening = true;
          onState('listening');
        },
        onPosition(position) {
          if (position && !task.stop.signal.aborted) {
            onPosition({ ...position, surah, reference: references.get(position.ayah) });
          }
        },
      });
      if (task.interrupted || take.status === 'interrupted') {
        detail = { interrupted: true };
        return;
      }
      if (take.status === 'cancelled' || signal.aborted) {
        detail = { discarded: true };
        return;
      }

      const ranges = reading !== 'hafs' ? [{ ayah, status: 'different-reading' }]
        : take.ranges.length ? take.ranges : [{ ayah, status: 'unavailable' }];
      const results = await reviewPractice({
        ...take, ranges, references, model, context: await context, surah, reading, sharing: client.sharing, signal,
        calculate: calculateInWorker,
        onProgress: progress => onState('checking', { progress }),
      });
      onReview({ surah, references, tokens: model.tokens, results });
      finalState = 'complete';
    } catch (error) {
      if (task.interrupted) detail = { interrupted: true };
      else if (!signal.aborted) detail = { error };
    } finally {
      try { await take?.audio?.dispose(); }
      finally {
        active = undefined;
        onState(finalState, detail);
      }
    }
  }

  return {
    start,
    stop() {
      if (!active?.listening || active.stop.signal.aborted || active.cancel.signal.aborted) return;
      onState('finishing');
      active.stop.abort();
    },
    cancel(reason = 'user') {
      if (!active) return false;
      if (reason === 'hidden') {
        if (active.stop.signal.aborted) return true;
        active.interrupted = true;
      }
      if (reason === 'user') onState('canceling');
      active.cancel.abort();
      return true;
    },
  };
}

function calculateInWorker({ heads, ...input }, signal) {
  if (signal.aborted) return Promise.reject(new Error('Review canceled.'));
  const names = ['log_probs', 'inter1_log_probs', 'timing_log_probs', 'attr_qalqalah', 'gem'];
  const plainHeads = Object.fromEntries(names.map(name => {
    const head = heads.get(name);
    return [name, head && { frames: head.frames, classes: head.classes, values: head.values }];
  }));
  const worker = new Worker(new URL('./feedback/worker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    const cancel = () => stop(new Error('Review canceled.'));
    function close() {
      signal.removeEventListener('abort', cancel);
      worker.terminate();
    }
    function stop(error) { close(); reject(error); }
    signal.addEventListener('abort', cancel, { once: true });
    worker.onmessage = event => {
      close();
      if (event.data.error) reject(new Error(event.data.error));
      else resolve(event.data.result);
    };
    worker.onerror = event => stop(new Error(event.message));
    try { worker.postMessage({ ...input, heads: plainHeads }); }
    catch (error) { stop(error); }
  });
}
