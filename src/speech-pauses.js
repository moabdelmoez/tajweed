const QUIET_MS = 240;

function isBlank(head, frame) {
  const offset = frame * head.classes;
  const blank = head.values[offset];
  for (let id = 1; id < head.classes; id++) {
    if (head.values[offset + id] > blank) return false;
  }
  return true;
}

export function createPauseDetector(guide, sessionOffset) {
  let quietFrom;
  let previousEnd;
  let heardSpeech = false;

  return ({ heads, startMs }) => {
    const ctc = heads.get('log_probs');
    const timing = heads.get('timing_log_probs');
    if (!ctc?.frames || timing?.frames !== ctc.frames * 2) return;
    if (startMs !== previousEnd) quietFrom = undefined;
    for (let i = 0; i < ctc.frames; i++) {
      const from = startMs + i * ctc.frameMs;
      const to = from + ctc.frameMs;
      const quiet = isBlank(ctc, i) && isBlank(timing, i * 2) && isBlank(timing, i * 2 + 1);
      if (quiet) {
        quietFrom ??= from;
        if (heardSpeech && from - quietFrom < QUIET_MS && to - quietFrom >= QUIET_MS) {
          guide.speechEnded(sessionOffset + quietFrom);
        }
      } else {
        if (!heardSpeech || (quietFrom !== undefined && from - quietFrom >= QUIET_MS)) {
          guide.speechStarted(sessionOffset + from);
        }
        heardSpeech = true;
        quietFrom = undefined;
      }
      previousEnd = to;
    }
  };
}
