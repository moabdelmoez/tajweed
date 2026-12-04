import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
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

test('the reading asset contains verbatim Juz 28–30 and the full source notice', () => {
  const subset = readFileSync(new URL('../src/data/juz-28-30-uthmani.txt', import.meta.url), 'utf8');
  const expected = source().slice(source().indexOf('\n58|1|') + 1);
  assert.equal(subset, expected);
  const quran = parseQuranText(subset, { firstSurah: 58 });
  const countAyat = (first, last) => quran.slice(first, last + 1).reduce((sum, surah) => sum + surah.length - 1, 0);
  assert.equal(countAyat(58, 66), 137);
  assert.equal(countAyat(67, 77), 431);
  assert.equal(countAyat(78, 114), 564);
});
