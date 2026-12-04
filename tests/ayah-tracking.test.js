import assert from 'node:assert/strict';
import test from 'node:test';
import { createAyahTracker } from '../src/ayah-tracking.js';

const references = [
  { ayah: 1, units: [2, 3, 4, 1, 5, 6, 7], words: [0, 0, 0, 0, 1, 1, 1] },
  { ayah: 2, units: [8, 9, 10, 1, 11, 12, 13], words: [0, 0, 0, 0, 1, 1, 1] },
];

const anNasReferences = [
  [[2, 32, 24, 34, 27, 32], [26, 34, 13]],
  [[25, 32, 30], [14, 31, 11, 32], [24, 28, 31, 13, 28, 34, 13, 32], [24, 8, 31, 26, 34, 13]],
  [[2, 31, 24, 31, 10, 35], [29, 33, 28, 31, 13, 28, 32, 13, 33], [21, 35], [15, 33, 9, 36, 11, 32], [26, 34, 13]],
  [[25, 32, 26, 31], [24, 6, 32, 26, 31, 4, 32], [28, 31, 26, 34, 13]],
].map((words, index) => ({
  ayah: index + 3,
  units: words.flat(),
  words: words.flatMap((sounds, word) => sounds.map(() => word)),
}));

function trackerFixture(verses = references) {
  const tracker = createAyahTracker(verses);
  const tokens = [];
  return {
    tracker,
    hear(ids, startMs) {
      ids.forEach((id, i) => {
        const firstMs = startMs + i * 100;
        tokens.push({ id, firstMs, lastMs: firstMs + 80 });
      });
      return tracker.ingest({ tokens, settled: tokens.length });
    },
  };
}

test('holds position during a repeated word or unrelated sounds', () => {
  const { tracker, hear } = trackerFixture();
  assert.deepEqual(hear([2, 3, 4], 120), { ayah: 1, word: 0 });
  assert.deepEqual(hear([2, 3, 4, 32, 29], 500), { ayah: 1, word: 0 });
  assert.deepEqual(hear([5, 6, 7], 1100), { ayah: 1, word: 1 });
  assert.deepEqual(tracker.finish(1500).map(({ status }) => status), ['complete']);
});

test('advances across a stopped boundary and leaves a partial second ayah incomplete', () => {
  const { tracker, hear } = trackerFixture();
  hear([2, 3, 4, 5, 6, 7], 120);
  tracker.speechEnded(740);
  assert.deepEqual(hear([8, 9, 10], 1020), { ayah: 2, word: 0 });
  const ranges = tracker.finish(1420);
  assert.deepEqual(ranges.map(({ ayah, status }) => [ayah, status]), [[1, 'complete'], [2, 'incomplete']]);
  assert.ok(ranges[0].endMs < 1020);
});

test('shows the next ayah at a confirmed ending before the learner starts it', () => {
  const { tracker, hear } = trackerFixture();
  assert.deepEqual(hear([2, 3, 4, 5, 6, 7], 0), { ayah: 1, word: 1 });
  tracker.speechEnded(620);
  assert.deepEqual(hear([], 900), { ayah: 2, word: null });
  assert.deepEqual(tracker.finish(1150).map(({ ayah, status }) => [ayah, status]), [[1, 'complete']]);
});

test('keeps the last ayah visible at the end of the surah', () => {
  const { tracker, hear } = trackerFixture();
  hear([2, 3, 4, 5, 6, 7], 0);
  tracker.speechEnded(620);
  hear([8, 9, 10, 11, 12, 13], 1000);
  tracker.speechEnded(1620);
  assert.deepEqual(hear([], 1900), { ayah: 2, word: 1 });
});

test('keeps the audible ending when a final sound continues beyond its decoded token', () => {
  const { tracker, hear } = trackerFixture();
  hear([2, 3, 4, 5, 6, 7], 0);
  tracker.speechEnded(1180);
  hear([8, 9, 10], 1420);
  assert.ok(tracker.finish(1800)[0].endMs >= 1180);
});

test('preserves the sound up to manual Stop when no trailing pause was detected', () => {
  const { tracker, hear } = trackerFixture();
  hear([2, 3, 4, 5, 6, 7], 0);
  assert.equal(tracker.finish(940)[0].endMs, 940);
});

test('does not treat a distant pause after extra speech as the end of a recognized ayah', () => {
  const { tracker, hear } = trackerFixture();
  hear([2, 3, 4, 5, 6, 7], 0);
  tracker.speechStarted(1100);
  tracker.speechEnded(9500);
  assert.equal(tracker.finish(10000)[0].status, 'unclear');
});

test('keeps an internal stop outside calibrated review', () => {
  const { tracker, hear } = trackerFixture();
  hear([2, 3, 4], 0);
  tracker.speechEnded(320);
  hear([5, 6, 7], 2050);
  assert.equal(tracker.finish(2500)[0].status, 'inside-stop');
});

test('tracks joined ayat but withholds review on both sides of a joined boundary', () => {
  const { tracker, hear } = trackerFixture();
  hear([2, 3, 4, 5, 6, 7], 0);
  assert.deepEqual(hear([8, 9, 10, 11, 12, 13], 600), { ayah: 2, word: 1 });
  assert.deepEqual(tracker.finish(1220).map(({ status }) => status), ['unclear', 'unclear']);
});

test('follows the distinct opening of An-Nas ayah 4 when ayah 3 never locks onto its ending', () => {
  const { tracker, hear } = trackerFixture(anNasReferences.slice(0, 2));
  assert.deepEqual(hear([2, 32, 24, 34, 24, 34, 34, 13], 0), { ayah: 3, word: 0 });
  assert.deepEqual(hear([25, 32, 30], 950), { ayah: 3, word: 0 });
  assert.deepEqual(hear([14, 31], 1250), { ayah: 4, word: 1 });
  assert.notEqual(tracker.finish(1600)[0].status, 'complete');
});

test('follows An-Nas ayah 4 when the opening nasal is decoded as noon', () => {
  const verses = anNasReferences.slice(0, 2);
  const { tracker, hear } = trackerFixture(verses);
  assert.deepEqual(hear(verses[0].units, 0), { ayah: 3, word: 1 });
  tracker.speechEnded(1000);
  assert.deepEqual(hear([], 1200), { ayah: 4, word: null });

  assert.deepEqual(hear([25, 32, 26], 1500), { ayah: 4, word: 0 });
  assert.deepEqual(hear(verses[1].units.slice(3, 7), 1800), { ayah: 4, word: 1 });
  assert.deepEqual(hear(verses[1].units.slice(7, 15), 2200), { ayah: 4, word: 2 });
  assert.deepEqual(hear(verses[1].units.slice(15), 3000), { ayah: 4, word: 3 });
});

test('follows the last word of An-Nas ayah 4 after missing sounds within the preceding word', () => {
  const { hear } = trackerFixture(anNasReferences.slice(1, 2));
  assert.deepEqual(hear([25, 32, 30, 14, 31, 25, 14, 31, 20, 31, 29, 32, 24, 28, 13, 28], 0),
    { ayah: 4, word: 2 });
  assert.deepEqual(hear([8, 31, 24, 8, 31], 1600), { ayah: 4, word: 3 });
});

test('follows the final two ayat of An-Nas when two opening sounds are missing from the decode', () => {
  const verses = anNasReferences.slice(1);
  const { tracker, hear } = trackerFixture(verses);
  hear(verses[0].units, 0);
  tracker.speechEnded(2200);

  assert.deepEqual(hear(verses[1].units.slice(2, 5), 2700), { ayah: 5, word: null });
  assert.deepEqual(hear([verses[1].units[5]], 3000), { ayah: 5, word: 0 });
  assert.deepEqual(hear(verses[1].units.slice(6), 3100), { ayah: 5, word: 4 });
  tracker.speechEnded(5140);

  assert.deepEqual(hear(verses[2].units, 5600), { ayah: 6, word: 2 });
  assert.deepEqual(tracker.finish(7240).map(({ ayah, status }) => [ayah, status]),
    [[4, 'complete'], [5, 'unclear'], [6, 'complete']]);
});

test('uses the latest clearly stopped attempt when a complete ayah is repeated', () => {
  const { tracker, hear } = trackerFixture();
  hear([2, 3, 4, 5, 6, 7], 0);
  tracker.speechEnded(620);
  hear([2, 3, 4, 5, 6, 7], 1000);
  tracker.speechEnded(1620);
  hear([8, 9, 10, 11, 12, 13], 2000);
  const ranges = tracker.finish(2620);
  assert.deepEqual(ranges.map(({ status }) => status), ['complete', 'complete']);
  assert.ok(ranges[0].startMs >= 620);
  assert.ok(ranges[0].endMs >= 1620);
});

test('highlights At-Takathur ayah 1 again when there is no detected pause between readings', () => {
  const firstWord = [2, 31, 24, 27, 34, 23, 33, 25, 33];
  const lastWord = [4, 31, 23, 34, 5, 33, 11];
  const ayah = {
    ayah: 1,
    units: [...firstWord, ...lastWord],
    words: [...firstWord.map(() => 0), ...lastWord.map(() => 1)],
  };
  const { tracker, hear } = trackerFixture([ayah, references[1]]);
  assert.deepEqual(hear(firstWord, 0), { ayah: 1, word: 0 });
  assert.deepEqual(hear(lastWord, 900), { ayah: 1, word: 1 });
  assert.deepEqual(hear(firstWord, 1650), { ayah: 1, word: 0 });
  assert.deepEqual(hear(lastWord, 2550), { ayah: 1, word: 1 });
  assert.deepEqual(tracker.finish(3250).map(({ status }) => status), ['unclear']);
});

test('preserves position across session-local timestamp and token-index resets', () => {
  const { tracker, hear } = trackerFixture();
  hear([2, 3, 4], 0);
  assert.deepEqual(tracker.ingest({ tokens: [
    { id: 5, firstMs: 0, lastMs: 80 },
    { id: 6, firstMs: 100, lastMs: 180 },
    { id: 7, firstMs: 200, lastMs: 280 },
  ], settled: 3 }, 300), { ayah: 1, word: 1 });
  assert.equal(tracker.finish(600)[0].status, 'complete');
});

test('waits for distinct sounds when the next ayah shares the current opening', () => {
  const verses = [
    { ayah: 1, units: [2, 3, 4, 5, 6, 7, 8], words: [0, 0, 0, 0, 0, 1, 1] },
    { ayah: 2, units: [2, 3, 4, 5, 6, 12, 13], words: [0, 0, 0, 0, 0, 1, 1] },
  ];
  const { tracker, hear } = trackerFixture(verses);
  hear(verses[0].units, 0);
  tracker.speechEnded(690);
  assert.deepEqual(hear(verses[1].units.slice(0, 5), 1200), { ayah: 2, word: null });
  assert.deepEqual(hear(verses[1].units.slice(5), 1700), { ayah: 2, word: 1 });
  assert.deepEqual(tracker.finish(1900).map(({ ayah, status }) => [ayah, status]), [[1, 'complete'], [2, 'complete']]);
});

test('an internal stop detected from the audio is also ineligible for review', () => {
  const { tracker, hear } = trackerFixture();
  hear([2, 3, 4], 0);
  tracker.speechEnded(320);
  hear([5, 6, 7], 950);
  assert.equal(tracker.finish(1250)[0].status, 'inside-stop');
});
