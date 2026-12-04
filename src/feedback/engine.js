import { createCtcScorer, logAdd } from './ctc.js';

const SITE_SETS = ['strict', 'balanced', 'sensitive', 'very_sensitive'];
const SHORT_SETS = ['strict', 'balanced'];
const WORD_SETS = ['strict', 'general', 'beginner'];
const isConsonant = token => token >= 2 && token <= 30;
const isVowel = token => token >= 31 && token <= 36;
const isShort = token => token >= 31 && token <= 33;
const isLong = token => token >= 34 && token <= 36;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function allowed(status, check, optIn) {
  return status === 'validated' || (status !== 'off' && optIn.includes(check));
}

function pathFor(reference) {
  const path = [];
  const pathWord = [];
  reference.units.forEach((unit, i) => {
    if (unit !== 1) {
      path.push(unit);
      pathWord.push(reference.words[i]);
    }
  });
  return { path, pathWord };
}

function foldedHead(head) {
  const values = Float64Array.from(head.values);
  for (let frame = 0; frame < head.frames; frame += 1) {
    const offset = frame * head.classes;
    values[offset] = logAdd(values[offset], values[offset + 1]);
    values[offset + 1] = -Infinity;
  }
  return { frames: head.frames, classes: head.classes, values };
}

function editClass(kind, previous, next) {
  if (kind === 'insert') return 'vowel_ins';
  if (kind === 'delete') return isVowel(previous) ? 'vowel_del' : 'cons_del';
  if (!isVowel(previous)) return 'cons_sub';
  if (isShort(previous) && next === previous + 3) return 'short_to_long';
  if (isLong(previous) && next === previous - 3) return 'long_to_short';
  return 'vowel_sub';
}

function alternatives(window, allowEmpty = true) {
  const edits = [];
  for (let index = 0; index < window.length; index += 1) {
    const old = window[index];
    if (!isConsonant(old) && !isVowel(old)) continue;
    const min = isVowel(old) ? 31 : 2;
    const max = isVowel(old) ? 36 : 30;
    for (let token = min; token <= max; token += 1) {
      if (token === old) continue;
      const changed = window.slice();
      changed[index] = token;
      edits.push({ alternative: changed, cls: editClass('substitute', old, token), kind: 'sub', index, token });
    }
    if (allowEmpty || window.length > 1) {
      const changed = window.slice();
      changed.splice(index, 1);
      edits.push({ alternative: changed, cls: editClass('delete', old), kind: 'del', index });
    }
    if (isConsonant(old) && !isVowel(window[index + 1])) {
      for (let token = 31; token <= 36; token += 1) {
        const changed = window.slice();
        changed.splice(index + 1, 0, token);
        edits.push({ alternative: changed, cls: 'vowel_ins', kind: 'ins', index, token });
      }
    }
  }
  return edits;
}

function alignment(head, path, pathWord) {
  const states = [{ token: 0, unit: null }];
  for (let i = 0; i < path.length; i += 1) {
    if (i && pathWord[i] !== pathWord[i - 1]) states.push({ token: 0, unit: null });
    states.push({ token: path[i], unit: i });
  }
  states.push({ token: 0, unit: null });
  const count = states.length;
  const trace = new Int32Array(head.frames * count).fill(-1);
  let previous = new Float64Array(count).fill(-Infinity);
  previous[0] = head.values[0];
  if (path.length) previous[1] = head.values[states[1].token];
  for (let frame = 1; frame < head.frames; frame += 1) {
    const next = new Float64Array(count).fill(-Infinity);
    for (let state = 0; state < count; state += 1) {
      let best = previous[state];
      let from = state;
      if (state && previous[state - 1] > best) { best = previous[state - 1]; from = state - 1; }
      if (state >= 2 && states[state - 1].unit === null && states[state].unit !== null && previous[state - 2] > best) {
        best = previous[state - 2]; from = state - 2;
      }
      next[state] = best + head.values[frame * head.classes + states[state].token];
      trace[frame * count + state] = from;
    }
    previous = next;
  }
  let state = previous[count - 1] >= previous[count - 2] ? count - 1 : count - 2;
  const spans = path.map((_, index) => [index, null, null]);
  for (let frame = head.frames - 1; frame >= 0; frame -= 1) {
    const unit = states[state]?.unit;
    if (unit !== null && unit !== undefined) {
      spans[unit][1] = frame;
      if (spans[unit][2] === null) spans[unit][2] = frame + 1;
    }
    if (frame) state = trace[frame * count + state];
  }
  return spans;
}

function measuredReadouts({ heads, path, pathWord, reference, context, spans, optIn }) {
  const short = path.flatMap((unit, i) => isShort(unit) && spans[i][1] !== null ? [spans[i][2] - spans[i][1]] : []).sort((a, b) => a - b);
  const middle = Math.floor(short.length / 2);
  const median = short.length >= context.madd.min_short_vowels
    ? (short.length % 2 ? short[middle] : (short[middle - 1] + short[middle]) / 2) : null;
  const entries = (reference.lengthening ?? []).map(entry => ({ ...entry, aared_at_stop: false }));
  const lastWord = pathWord.at(-1);
  for (let i = 0; i < path.length - 1; i += 1) {
    if (!isLong(path[i]) || pathWord[i] !== lastWord || i + 2 !== path.length || path[i + 1] < 2 || path[i + 1] > 29) continue;
    let entry = entries.find(item => item.unit === i);
    if (!entry) { entry = { unit: i, class: 'free', scoring: [2, 4, 6] }; entries.push(entry); }
    else if (entry.class !== 'fixed2') continue;
    entry.class = 'free'; entry.scoring = [2, 4, 6]; entry.aared_at_stop = true;
  }
  entries.sort((a, b) => a.unit - b.unit);
  const items = entries.map(entry => {
    const span = spans[entry.unit];
    const ratio = median && span?.[1] !== null ? (span[2] - span[1]) / median : null;
    const count = {};
    const flagged = {};
    for (const set of SHORT_SETS) {
      const cuts = context.madd.preset_cuts?.[set]?.[entry.class] ?? context.madd.cuts?.[entry.class] ?? context.madd.cuts.free;
      const lower = cuts['2|4'];
      const upper = Math.max(cuts['4|6'], lower);
      count[set] = ratio === null ? null : ratio < lower ? 2 : ratio < upper ? 4 : 6;
      const lazimAllowed = entry.class !== 'lazim' || allowed(context.madd.cuts.lazim.status, 'lazim', optIn);
      flagged[set] = ratio !== null && allowed(context.madd.status, 'madd', optIn) && lazimAllowed && !entry.scoring.includes(count[set]);
    }
    return { i: entry.unit, class: entry.class, scoring: entry.scoring, aared_at_stop: entry.aared_at_stop, ratio, count, flagged };
  });
  const qalqalah = [];
  for (let i = 0; i < path.length; i += 1) {
    if (![3, 6, 9, 17, 22].includes(path[i])) continue;
    if (pathWord[i] === pathWord[i + 1] && isVowel(path[i + 1])) continue;
    const head = heads.attr_qalqalah;
    const start = spans[i][2] + 2;
    const end = Math.min(spans[i][2] + 14, head.frames);
    let probability = null;
    if (start < end) {
      let sum = 0;
      for (let frame = start; frame < end; frame += 1) sum += head.values[frame * head.classes + 1] + head.values[frame * head.classes + 2];
      probability = sum / (end - start);
    }
    const flagged = {};
    for (const set of SHORT_SETS) flagged[set] = probability !== null && allowed(context.qalqalah.status, 'qalqalah', optIn) && probability < (context.qalqalah.preset_tau?.[set] ?? context.qalqalah.tau);
    qalqalah.push({ i, p_burst: probability, flagged });
  }
  const gemination = (reference.geminate ?? []).map(i => {
    const head = heads.gem;
    const start = spans[i][1];
    const end = Math.min(head.frames, Math.max(start + 1, spans[i][2]));
    let sum = 0;
    for (let frame = start; frame < end; frame += 1) sum += head.values[frame * head.classes + 1];
    const probability = end > start ? sum / (end - start) : null;
    const flagged = {};
    for (const set of SHORT_SETS) flagged[set] = probability !== null && allowed(context.gemination.status, 'gemination', optIn) && probability < (context.gemination.preset_tau?.[set] ?? context.gemination.tau);
    return { i, p_held: probability, flagged };
  });
  return { madd: { short_vowel_median_frames: median, items }, qalqalah, gemination };
}

export function evaluateTake({ heads, calibration, context: contextName, reference, optIn = [] }) {
  const get = name => typeof heads.get === 'function' ? heads.get(name) : heads[name];
  const headMap = Object.fromEntries(['log_probs', 'inter1_log_probs', 'timing_log_probs', 'attr_qalqalah', 'gem'].map(name => [name, get(name)]));
  const context = calibration.contexts[contextName];
  if (!context || Object.values(headMap).some(head => !head)) throw new Error('The take is missing calibration or required model heads.');
  const { path, pathWord } = pathFor(reference);
  const a = headMap.log_probs;
  const b = foldedHead(headMap.inter1_log_probs);
  const scoreA = createCtcScorer(a, path);
  const scoreB = createCtcScorer(b, path);
  const baseA = scoreA(path);
  const baseB = scoreB(path);
  if (!path.length || !Number.isFinite(baseA) || !Number.isFinite(baseB)) {
    throw new Error('The take could not be aligned to the selected ayah.');
  }
  const likelihoods = new Map();
  function score(edit, start, end) {
    const sequence = [...path.slice(0, start), ...edit.alternative, ...path.slice(end)];
    const key = sequence.join(',');
    let pair = likelihoods.get(key);
    if (!pair) {
      pair = [scoreA(sequence) - baseA, scoreB(sequence) - baseB];
      likelihoods.set(key, pair);
    }
    const weight = context.fusion.a[edit.cls] ?? context.fusion.a.default;
    let fused = weight * pair[0] + (1 - weight) * pair[1];
    if (Number.isNaN(fused)) fused = -30;
    fused = clamp(fused, ...context.fusion.clip);
    return { ...edit, llr_log_probs: clamp(pair[0], -30, 30), llr_inter1: clamp(pair[1], -30, 30), fused };
  }
  const sites = [];
  for (let i = 0; i < path.length; i += 1) {
    if (path[i] < 2 || path[i] > 29) continue;
    const end = i + (pathWord[i] === pathWord[i + 1] && isVowel(path[i + 1]) ? 2 : 1);
    const window = path.slice(i, end);
    const classes = {};
    for (const edit of alternatives(window)) {
      const result = score(edit, i, end);
      if (!classes[edit.cls] || result.fused > classes[edit.cls].fused) classes[edit.cls] = result;
    }
    const flagged = {};
    for (const set of SITE_SETS) {
      const chosen = calibration.classes.filter(cls => classes[cls] && allowed(context.sites[cls].status, cls, optIn) && classes[cls].fused > context.sites[cls].thresholds[set]);
      let best = null;
      for (const cls of chosen) if (best === null || classes[cls].fused > classes[best].fused) best = cls;
      flagged[set] = { classes: chosen, site_class: best };
    }
    sites.push({ i, window, word: pathWord[i], classes, flagged });
  }
  const words = [];
  if (context.word) {
    for (let start = 0; start < path.length;) {
      let end = start + 1;
      while (end < path.length && pathWord[end] === pathWord[start]) end += 1;
      let best = null;
      for (const edit of alternatives(path.slice(start, end), false)) {
        const result = score(edit, start, end);
        if (!best || result.fused > best.fused) best = result;
      }
      const flagged = {};
      for (const set of WORD_SETS) flagged[set] = Boolean(best && allowed(context.word.status, 'word', optIn) && best.fused >= Math.max(context.word.presets[set].tau, context.word.floor));
      words.push({ word: pathWord[start], fused: best?.fused ?? null, class: best?.cls ?? null, flagged });
      start = end;
    }
  }
  const spans = alignment(headMap.timing_log_probs, path, pathWord);
  if (spans.some(([, first, last]) => first === null || last === null)) {
    throw new Error('The take could not be aligned to the selected ayah.');
  }
  const readouts = measuredReadouts({ heads: headMap, path, pathWord, reference, context, spans, optIn });
  const must_flag = Object.fromEntries(SITE_SETS.map(set => [set, sites.filter(site => site.flagged[set].site_class).map(site => [site.i, site.flagged[set].site_class])]));
  return { path, path_word: pathWord, sites, words, spans, ...readouts, must_flag };
}
