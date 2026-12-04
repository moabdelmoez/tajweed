export function logAdd(a, b) {
  if (a === -Infinity) return b;
  if (b === -Infinity) return a;
  const max = Math.max(a, b);
  return max + Math.log1p(Math.exp(Math.min(a, b) - max));
}

export function ctcLogLikelihood(head, sequence) {
  return likelihood(head, sequence);
}

export function createCtcScorer(head, baseline) {
  const columns = baseline.length * 2 + 1;
  const prefix = new Float64Array(head.frames * columns);
  likelihood(head, baseline, { rows: prefix, columns, record: true });
  return sequence => {
    let shared = 0;
    while (shared < baseline.length && shared < sequence.length && baseline[shared] === sequence[shared]) shared++;
    return likelihood(head, sequence, { rows: prefix, columns, shared: shared * 2 + 1 });
  };
}

function likelihood(head, sequence, prefix) {
  if (!head.frames) return sequence.length ? -Infinity : 0;
  const count = sequence.length * 2 + 1;
  const tokens = new Uint32Array(count);
  const canSkip = new Uint8Array(count);
  for (let index = 0; index < sequence.length; index++) {
    const state = index * 2 + 1;
    tokens[state] = sequence[index];
    canSkip[state] = index > 0 && sequence[index] !== sequence[index - 1];
  }

  // Earliest arrival and minimum remaining steps bound paths for each frame.
  const first = new Uint32Array(count);
  const remaining = new Uint32Array(count);
  for (let state = 2; state < count; state++) {
    first[state] = first[state - (canSkip[state] ? 2 : 1)] + 1;
  }
  for (let state = count - 3; state >= 0; state--) {
    remaining[state] = remaining[state + (canSkip[state + 2] ? 2 : 1)] + 1;
  }
  if (!prefix?.record && sequence.length && first[count - 2] >= head.frames) return -Infinity;

  const shared = prefix?.shared ?? 0;
  if (shared === count) {
    const end = (head.frames - 1) * prefix.columns + count - 1;
    return sequence.length ? logAdd(prefix.rows[end], prefix.rows[end - 1]) : prefix.rows[end];
  }
  let previous = new Float64Array(count).fill(-Infinity);
  let next = new Float64Array(count);
  previous[0] = head.values[0];
  if (sequence.length) previous[1] = head.values[sequence[0]];
  if (prefix?.record) prefix.rows.set(previous);
  let lower = shared;
  let upper = Math.min(1, count - 1);
  for (let frame = 1; frame < head.frames; frame++) {
    next.fill(-Infinity);
    const framesLeft = head.frames - frame - 1;
    if (!prefix?.record) while (remaining[lower] > framesLeft) lower++;
    while (upper + 1 < count && first[upper + 1] <= frame) upper++;
    const offset = frame * head.classes;
    if (shared && lower <= shared + 1) {
      const priorFrame = (frame - 1) * prefix.columns;
      previous[shared - 1] = prefix.rows[priorFrame + shared - 1];
      if (shared > 1) previous[shared - 2] = prefix.rows[priorFrame + shared - 2];
    }
    for (let state = lower; state <= upper; state++) {
      let score = previous[state];
      if (state > 0) score = logAdd(score, previous[state - 1]);
      if (canSkip[state]) score = logAdd(score, previous[state - 2]);
      next[state] = score + head.values[offset + tokens[state]];
    }
    if (prefix?.record) prefix.rows.set(next, frame * count);
    const row = previous;
    previous = next;
    next = row;
  }
  return sequence.length ? logAdd(previous[count - 1], previous[count - 2]) : previous[0];
}
