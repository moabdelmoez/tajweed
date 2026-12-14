import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { courseJuz } from '../src/course.js';
import { displayWords, parseQuranText } from '../src/quran-text.js';

const source = () => readFileSync(new URL('../src/data/quran-uthmani.txt', import.meta.url), 'utf8');

test('indexes all 6,236 ayat and keeps the numbered basmala in Al-Fatihah', () => {
  const quran = parseQuranText(source());
  assert.equal(quran.slice(1).flat().filter(Boolean).length, 6236);
  assert.equal(quran[2].length - 1, 286);
  assert.equal(quran[1][1], source().split('\n')[0].split('|')[2]);
  assert.equal(quran[2][1], source().split('\n')[7].split('|')[2].split(' ').at(-1));
  assert.equal(quran[95][1].split(' ').length, 2);
});

test('maps the opening letters to one written span without shifting subsequent words', () => {
  const text = parseQuranText(source())[10][1];
  const words = displayWords(text, { surah: 10, ayah: 1, wordCount: 7 });
  assert.equal(words.map(span => span.text).join(''), text);
  assert.deepEqual(words[0].indices, [0, 1, 2]);
  assert.deepEqual(words[2].indices, [3]);
});

test('keeps an unexpected reference length from placing a review mark on the wrong word', () => {
  assert.deepEqual(displayWords('one two', { surah: 1, ayah: 2, wordCount: 4 })
    .flatMap(span => span.indices), []);
});

test('the reading asset preserves the complete Tanzil text and copyright notice verbatim', () => {
  assert.equal(createHash('sha256').update(source()).digest('hex'),
    'bf4f57b968d03f4131c070b1e285da9be0e0a108a21c910e872801ca273312c8');
});

test('juz ranges cover every ayah once, including divisions within a surah', () => {
  const quran = parseQuranText(source());
  const ayatByJuz = courseJuz.toReversed().map(({ lessons, start, end }) =>
    lessons.toReversed().flatMap(surah => {
      const first = surah === start.surah ? start.ayah : 1;
      const last = (surah === end.surah ? end.ayah : undefined) ?? quran[surah].length - 1;
      return Array.from({ length: last - first + 1 }, (_, index) => `${surah}:${first + index}`);
    }));
  assert.equal(ayatByJuz[1][0], '2:142');
  assert.equal(ayatByJuz[1].at(-1), '2:252');
  assert.deepEqual(ayatByJuz.slice(-3).map(ayat => ayat.length), [137, 431, 564]);
  assert.deepEqual(ayatByJuz.flat(), quran.flatMap((ayat, surah) => ayat.slice(1).map((_, index) => `${surah}:${index + 1}`)));
});
