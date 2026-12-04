import { createTakeAudio } from './take-audio.js';
import { createPauseDetector } from './speech-pauses.js';

const LIVE_SESSION_MS = (20 * 60 - 10) * 1000;
const INPUT_TIMEOUT_MS = 2000;
const INTERRUPTED = new Set(['background', 'hidden', 'interrupted', 'limit', 'error']);

export async function recordPractice({
  model, context, openMicrophone, tracker, signal, stopSignal,
  onListening = () => {}, onPosition = () => {}, rolloverMs = LIVE_SESSION_MS, inputTimeoutMs = INPUT_TIMEOUT_MS,
}) {
  const microphone = await openMicrophone();
  const { sampleRate } = microphone;
  const audio = createTakeAudio();
  const limit = Math.max(1, Math.floor(rolloverMs * sampleRate / 1000));
  const toMs = samples => samples * 1000 / sampleRate;
  let samples = 0;
  let stream;
  let failure;
  let microphoneClosed = false;
  let interrupted = false;
  let keepAudio = false;
  let notifyClosed;
  const closed = new Promise(resolve => { notifyClosed = resolve; });
  const closeMicrophone = () => {
    if (microphoneClosed) return;
    microphoneClosed = true;
    microphone.close();
    notifyClosed(null);
  };

  signal?.addEventListener('abort', closeMicrophone, { once: true });
  stopSignal?.addEventListener('abort', closeMicrophone, { once: true });

  async function closeStream(cancelled) {
    if (!stream) return;
    const { session, consume } = stream;
    stream = null;
    try {
      if (cancelled) await session.cancel();
      else await session.finish();
    } finally {
      await consume;
    }
  }

  try {
    if (signal?.aborted) return { status: 'cancelled' };
    const blocks = microphone.samples()[Symbol.asyncIterator]();
    const prepared = await Promise.race([Promise.all([tracker, context]), closed]);
    if (signal?.aborted) return { status: 'cancelled' };
    if (!prepared) return { status: 'interrupted' };
    const [guide, takeContext] = prepared;
    onListening();

    function startStream() {
      const offsetMs = toMs(samples);
      const session = model.session({
        context: takeContext, sampleRate, heads: ['log_probs', 'timing_log_probs'],
        onEvent(event) {
          if (event.type === 'speechStarted') guide?.speechStarted(offsetMs + event.atMs);
          if (event.type === 'speechEnded') guide?.speechEnded(offsetMs + event.atMs);
          if (event.type === 'interrupted' || (event.type === 'ended' && INTERRUPTED.has(event.reason))) {
            interrupted = true;
            closeMicrophone();
          }
        },
      });
      const detectPause = guide && createPauseDetector(guide, offsetMs);
      const consume = (async () => {
        for await (const chunk of session.chunks) {
          if (signal?.aborted || !guide) continue;
          detectPause(chunk);
          onPosition(guide.ingest(chunk.decoded, offsetMs));
        }
      })().catch(error => {
        failure = error;
        closeMicrophone();
      });
      stream = { session, consume, samples: 0 };
    }

    async function nextBlock() {
      const timer = setTimeout(() => {
        interrupted = true;
        closeMicrophone();
      }, inputTimeoutMs);
      try { return await blocks.next(); }
      finally { clearTimeout(timer); }
    }

    try {
      while (!signal?.aborted && !interrupted && !failure) {
        const { value: block, done } = await nextBlock();
        if (done) break;
        let offset = 0;
        while (offset < block.length && !signal?.aborted && !interrupted && !failure) {
          if (stream?.samples === limit) await closeStream(false);
          if (signal?.aborted || interrupted || failure) break;
          if (!stream) startStream();
          const count = Math.min(block.length - offset, limit - stream.samples);
          const part = block.subarray(offset, offset + count);
          await audio.append(part);
          if (signal?.aborted || interrupted || failure) break;
          stream.session.push(part);
          stream.samples += count;
          samples += count;
          offset += count;
        }
      }
    } finally {
      await blocks.return?.();
    }

    await closeStream(signal?.aborted || interrupted || !stopSignal?.aborted);
    if (signal?.aborted) return { status: 'cancelled' };
    if (failure) throw failure;
    if (interrupted || !stopSignal?.aborted) return { status: 'interrupted' };
    const durationMs = toMs(samples);
    const ranges = guide?.finish(durationMs) ?? [];
    keepAudio = true;
    return { status: 'stopped', audio, sampleRate, durationMs, ranges };
  } catch (error) {
    if (signal?.aborted) return { status: 'cancelled' };
    throw error;
  } finally {
    signal?.removeEventListener('abort', closeMicrophone);
    stopSignal?.removeEventListener('abort', closeMicrophone);
    closeMicrophone();
    await closeStream(true).catch(() => {});
    if (!keepAudio) await audio.dispose();
  }
}

export async function replayAyah({ model, context, audio, sampleRate, startMs, endMs, signal, canReplay = () => true }) {
  if (signal?.aborted || !canReplay()) return null;
  const start = Math.floor(startMs * sampleRate / 1000);
  const end = Math.round(endMs * sampleRate / 1000);
  const samples = await audio.read(start, end);
  if (!samples?.length || signal?.aborted || !canReplay()) return null;
  const session = await model.listen({ from: samples, context, sampleRate, pace: 'fast',
    heads: ['log_probs', 'inter1_log_probs', 'timing_log_probs', 'attr_qalqalah', 'gem'] });
  let cancellation;
  const cancel = () => { cancellation ??= Promise.resolve().then(() => session.cancel()).catch(() => {}); };
  signal?.addEventListener('abort', cancel, { once: true });
  try {
    if (signal?.aborted) { cancel(); return null; }
    for await (const chunk of session.chunks) {
      if (signal?.aborted) return null;
      void chunk;
    }
    if (signal?.aborted) return null;
    const heads = await session.finish();
    return signal?.aborted ? null : heads;
  } catch (error) {
    cancel();
    if (signal?.aborted) return null;
    throw error;
  } finally {
    signal?.removeEventListener('abort', cancel);
    await cancellation;
  }
}
