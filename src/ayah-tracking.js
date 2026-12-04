const WORD_BAR = 1;
const NOON = 26;
const IKHFA_NASAL = 30;
const ANCHOR_LENGTH = 3;
const NEXT_AYAH_ANCHOR_LENGTH = ANCHOR_LENGTH + 2;
const LOOKAHEAD_UNITS = 8;
const AUDIO_LEAD_MS = 320;
const AUDIO_TAIL_MS = 160;
const EVENT_TOLERANCE_MS = 80;
const MANUAL_END_WINDOW_MS = 600;

// The live tracker can locate a recited word with either nasal token.
function positionSound(id) {
  return id === IKHFA_NASAL ? NOON : id;
}

function referenceSounds(reference) {
  return reference.units.flatMap((id, index) => id === WORD_BAR || id === 0
    ? [] : [{ id: positionSound(id), word: reference.words[index] }]);
}

function matches(sounds, start, tokens) {
  return tokens.every(({ id }, index) => sounds[start + index]?.id === id);
}

export function createAyahTracker(references) {
  const verses = references.map(reference => {
    const sounds = referenceSounds(reference);
    return { ayah: reference.ayah, sounds, wordCount: new Set(sounds.map(sound => sound.word)).size };
  });
  if (!verses.length || verses.some(verse => !verse.sounds.length)) {
    throw new Error('Expected Quran sounds are unavailable.');
  }
  const sharedOpenings = verses.map((verse, index) => {
    const next = verses[index + 1];
    let length = 0;
    while (length < verse.sounds.length && verse.sounds[length].id === next?.sounds[length]?.id) length++;
    return length;
  });
  const recentLimit = Math.max(NEXT_AYAH_ANCHOR_LENGTH, ...sharedOpenings.map(length => length + 1));
  const attempts = [];
  const pauses = [];
  const starts = [];
  const recent = [];
  let verseIndex = 0;
  let current;
  let seen = 0;
  let sessionOffset;

  function stopBetween(end, start) {
    return pauses.find(time => time >= end - EVENT_TOLERANCE_MS && time < start);
  }

  function confirmedEnd(last, following = Infinity) {
    const time = stopBetween(last.lastMs, following);
    return time != null && time - last.lastMs <= MANUAL_END_WINDOW_MS ? time : null;
  }

  function startMatch(verse, start = 0, anchorLength = ANCHOR_LENGTH) {
    const count = Math.min(anchorLength, verse.sounds.length - start);
    if (count < 1 || recent.length < count) return null;
    const anchor = recent.slice(-count);
    return matches(verse.sounds, start, anchor) ? { start, anchor } : null;
  }

  function nextStart(verse, nearEnd) {
    const prefix = startMatch(verse);
    if (prefix || !nearEnd || verse.sounds.length <= ANCHOR_LENGTH) return prefix;
    const afterOneSound = startMatch(verse, 1);
    if (afterOneSound) return afterOneSound;

    // A weaker onset needs a longer anchor entirely within the opening word.
    const start = 2;
    const length = ANCHOR_LENGTH + 1;
    if (verse.sounds[start + length - 1]?.word !== verse.sounds[0].word) return null;
    return startMatch(verse, start, length);
  }

  function begin(match) {
    const { start, anchor } = match;
    const prior = recent.at(-anchor.length - 1);
    const position = start + anchor.length - 1;
    const attempt = {
      ayah: verses[verseIndex].ayah,
      startMs: anchor[0].firstMs,
      priorEndMs: prior?.lastMs ?? current?.last.lastMs,
      firstUnit: start,
      position,
      last: anchor.at(-1),
      covered: new Set(verses[verseIndex].sounds.slice(start, position + 1).map(sound => sound.word)),
    };
    if (current) current.followingStartMs = attempt.startMs;
    attempts.push(attempt);
    current = attempt;
  }

  function progress(sounds) {
    const position = current.position;
    const previous = sounds[position];
    const following = sounds[position + 1];
    const token = recent.at(-1);
    if (following?.word === previous.word && following.id === token.id && recent.at(-2) === current.last) {
      return { start: position + 1, end: position + 1 };
    }

    const limit = Math.min(position + LOOKAHEAD_UNITS, sounds.length - 1);
    for (let size = Math.min(recent.length, ANCHOR_LENGTH + 1); size >= 2; size--) {
      const anchor = recent.slice(-size);
      for (let end = position + 1; end <= limit; end++) {
        const start = end - size + 1;
        if (start < 0 || !matches(sounds, start, anchor)) continue;
        if (start <= position && anchor[position - start] === current.last) return { start, end };
        if (size < ANCHOR_LENGTH) continue;

        const repeated = anchor.some((_, index) => {
          const earlier = position - index - size + 1;
          return earlier >= 0 && matches(sounds, earlier, anchor);
        });
        if (!repeated) return { start, end };
      }
    }
    // A long word can put the next word past the usual sound lookahead.
    const start = sounds.findIndex((sound, index) => index > position && sound.word !== previous.word);
    const end = start + ANCHOR_LENGTH - 1;
    if (start < 0 || end <= limit || sounds[end]?.word !== sounds[start].word || recent.length < ANCHOR_LENGTH) return null;
    const anchor = recent.slice(-ANCHOR_LENGTH);
    if (!matches(sounds, start, anchor) || sounds.some((_, index) => index < start && matches(sounds, index, anchor))) {
      return null;
    }
    return { start, end };
  }

  function hear(token) {
    recent.push(token);
    if (recent.length > recentLimit) recent.shift();
    const verse = verses[verseIndex];
    const sounds = verse.sounds;
    const prefix = startMatch(verse);
    if (!current) {
      if (prefix) begin(prefix);
      else {
        for (let start = 1; start <= Math.min(LOOKAHEAD_UNITS, sounds.length - ANCHOR_LENGTH); start++) {
          const match = startMatch(verse, start);
          if (match) { begin(match); break; }
        }
      }
      return;
    }

    const nearEnd = current.position >= sounds.length - 4 &&
      sounds[current.position].word === sounds.at(-1).word;
    const atEnd = current.position === sounds.length - 1;
    const nextVerse = verses[verseIndex + 1];
    const shared = atEnd ? sharedOpenings[verseIndex] : 0;
    const repeat = shared >= ANCHOR_LENGTH ? startMatch(verse, 0, shared + 1) : prefix;
    const next = nextVerse && (shared >= ANCHOR_LENGTH
      ? startMatch(nextVerse, 0, shared + 1) : nextStart(nextVerse, nearEnd));
    if (repeat) {
      const first = repeat.anchor[0];
      const followsPause = (atEnd || sounds[current.position].word > 0) && (!next || shared < ANCHOR_LENGTH) &&
        stopBetween(current.last.lastMs, first.firstMs) != null;
      // A distinct new opening can restart a finished ayah even across a short gap.
      const followsEnd = atEnd && !next && repeat.anchor.length >= ANCHOR_LENGTH && repeat.anchor.length > shared &&
        first.firstMs >= current.last.lastMs && first !== current.last;
      if (followsPause || followsEnd) {
        begin(repeat);
        return;
      }
    }

    const match = progress(sounds);
    if (match) {
      for (let i = match.start; i <= match.end; i++) current.covered.add(sounds[i].word);
      current.position = match.end;
      current.last = token;
      return;
    }

    if (nextVerse) {
      const alsoInCurrent = next && !nearEnd && sounds.some((_, index) =>
        index > current.position && matches(sounds, index, next.anchor));
      let opening = next && (nearEnd || (!alsoInCurrent && stopBetween(current.last.lastMs, next.anchor[0].firstMs) != null))
        ? next : null;
      // A distinct longer opening can recover the live position after an unrecognized ending.
      if (!opening && nextVerse.sounds.length >= NEXT_AYAH_ANCHOR_LENGTH) {
        const candidate = startMatch(nextVerse, 0, NEXT_AYAH_ANCHOR_LENGTH);
        if (candidate && !sounds.some((_, index) => matches(sounds, index, candidate.anchor))) opening = candidate;
      }
      if (opening && opening.anchor[0].firstMs >= current.last.lastMs) {
        verseIndex++;
        begin(opening);
        return;
      }
    }
    // The next opening may still be accumulating. Keep the boundary preview until it can be resolved.
    const openingCount = shared >= ANCHOR_LENGTH ? recent.indexOf(current.last) : -1;
    const pendingOpening = shared >= ANCHOR_LENGTH && openingCount >= 0 &&
      recent.length - openingCount - 1 <= shared &&
      matches(sounds, 0, recent.slice(openingCount + 1));
    if (atEnd && !pendingOpening) current.firstExtraMs ??= token.firstMs;
  }

  function ingest(decoded, offsetMs = 0) {
    if (offsetMs !== sessionOffset) {
      sessionOffset = offsetMs;
      seen = 0;
    }
    const count = decoded.isFinal ? decoded.tokens.length : decoded.settled;
    for (; seen < count; seen++) {
      const { id, firstMs, lastMs } = decoded.tokens[seen];
      if (id !== WORD_BAR && id !== 0 && Number.isFinite(firstMs) && lastMs >= firstMs) {
        hear({ id: positionSound(id), firstMs: firstMs + offsetMs, lastMs: lastMs + offsetMs });
      }
    }
    if (!current) return null;
    const verse = verses[verseIndex];
    const next = verses[verseIndex + 1];
    if (next && current.position === verse.sounds.length - 1 &&
        confirmedEnd(current.last, current.firstExtraMs) != null) {
      return { ayah: next.ayah, word: null };
    }
    return { ayah: current.ayah, word: verse.sounds[current.position].word };
  }

  function finish(durationMs) {
    if (!attempts.length) return [{ ayah: verses[0].ayah, status: 'incomplete' }];
    const results = new Map();
    const byAyah = new Map(verses.map(verse => [verse.ayah, verse]));
    for (const attempt of attempts) {
      const { ayah, startMs, priorEndMs, position, firstUnit, covered, last, followingStartMs, firstExtraMs } = attempt;
      const verse = byAyah.get(ayah);
      const reachedEnd = position === verse.sounds.length - 1;
      const following = firstExtraMs ?? followingStartMs;
      const startBoundary = priorEndMs == null ? 0 : stopBetween(priorEndMs, startMs);
      const endBoundary = confirmedEnd(last, following ?? durationMs);
      const stoppedAtEnd = following == null && durationMs - last.lastMs <= MANUAL_END_WINDOW_MS &&
        !starts.some(time => time > last.lastMs + EVENT_TOLERANCE_MS);
      let range = { ayah, status: 'incomplete' };
      if (reachedEnd && covered.size === verse.wordCount) {
        if (firstUnit === 0 && startBoundary != null && (stoppedAtEnd || endBoundary != null)) {
          const speechStart = starts.findLast(time => time >= startBoundary && time <= startMs + EVENT_TOLERANCE_MS);
          const start = Math.max(startBoundary, Math.min(startMs - AUDIO_LEAD_MS, speechStart ?? startMs));
          const end = endBoundary == null ? durationMs : Math.min(durationMs, following ?? durationMs, endBoundary + AUDIO_TAIL_MS);
          if (pauses.some(time => time > startMs + EVENT_TOLERANCE_MS && time < last.firstMs - EVENT_TOLERANCE_MS)) {
            range = { ayah, status: 'inside-stop' };
          } else if (end > start) range = { ayah, status: 'complete', startMs: start, endMs: end };
        } else range = { ayah, status: 'unclear' };
      }
      if (range.status === 'complete' || results.get(ayah)?.status !== 'complete') results.set(ayah, range);
    }
    return [...results.values()];
  }

  return { ingest, speechStarted: atMs => starts.push(atMs), speechEnded: atMs => pauses.push(atMs), finish };
}
