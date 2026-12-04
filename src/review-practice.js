import { assessTake } from './feedback/feedback.js';
import { replayAyah } from './practice-audio.js';

async function boundedReview(check, signal, timeoutMs) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeoutMs);
  signal?.addEventListener('abort', abort, { once: true });
  try {
    if (signal?.aborted) abort();
    controller.signal.throwIfAborted();
    const canceled = new Promise((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(controller.signal.reason), { once: true });
    });
    return await Promise.race([check(controller.signal), canceled]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

export async function reviewPractice({
  ranges, references, model, context, surah, reading, audio, sampleRate, sharing, signal,
  calculate, onProgress = () => {}, timeoutMs = 20000,
}) {
  const results = ranges.map(range => ({ ...range }));
  const complete = results.filter(range => range.status === 'complete');
  const canReplay = () => sharing?.isOn !== true;

  for (const [index, range] of complete.entries()) {
    if (signal?.aborted) range.status = 'cancelled';
    else if (reading !== 'hafs') range.status = 'different-reading';
    else if (!model.calibration?.json || !context) range.status = 'unavailable';
    else if (!canReplay()) range.status = 'sharing';
    else {
      onProgress({ ayah: range.ayah, current: index + 1, total: complete.length });
      try {
        const result = await boundedReview(async checkSignal => {
          const heads = await replayAyah({ ...range, model, context, audio, sampleRate, signal: checkSignal, canReplay });
          checkSignal.throwIfAborted();
          if (!heads && !canReplay()) return { status: 'sharing' };
          return assessTake({
            model, heads, context, surah, ayah: range.ayah, reading, completedByUser: true,
            reference: references?.get(range.ayah),
            calculate: input => {
              checkSignal.throwIfAborted();
              return calculate(input, checkSignal);
            },
          });
        }, signal, timeoutMs);
        Object.assign(range, result);
      } catch {
        range.status = 'unavailable';
      }
      if (signal?.aborted) range.status = 'cancelled';
    }
  }
  return results;
}
