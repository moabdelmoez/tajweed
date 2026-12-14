import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const position = id => {
  const index = html.indexOf(`id="${id}"`);
  assert.ok(index >= 0, `Expected #${id}`);
  return index;
};

test('the ayah and its feedback precede the action for another recording', () => {
  assert.ok(position('ayah-text') < position('feedback'));
  assert.ok(position('feedback') < position('listen'));
  assert.ok(position('feedback') < position('reading-navigation'));
  assert.doesNotMatch(html, /id="review-navigation"/u);
});

test('the Arabic home leads with the daily assignment and puzzle before the month calendar', () => {
  assert.match(html, /<html lang="ar" dir="rtl">/u);
  assert.match(html, /<title>Quran Khadija<\/title>/u);
  assert.ok(position('assignments') < position('start-practice'));
  assert.ok(position('start-practice') < position('days'));
  assert.ok(position('open-puzzle') < position('days'));
  assert.doesNotMatch(html, /id="juz-template"/u);
});

test('the ayah selector is grouped with navigation above recording controls', () => {
  assert.equal(html.includes('id="lesson-position"'), false);
  assert.ok(position('reading-navigation') < position('ayah'));
  assert.ok(position('ayah') < position('next-ayah'));
});

test('progress uses text and hides streak and storage notes initially', () => {
  assert.match(html, /<label for="month-progress" id="month-count">/u);
  assert.match(html, /id="streak-count"[^>]*hidden/u);
  assert.match(html, /class="progress-note" hidden/u);
});

test('the full Quran is still accessible from the library dialog', () => {
  assert.match(html, /<dialog id="library"/u);
  assert.ok(position('library-tab') < position('library'));
  assert.ok(position('library') < position('juz-choice'));
  assert.ok(position('juz-choice') < position('surah-list'));
});

test('practice starts with Hafs without a reading selector', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /id="reading"|حفص عن عاصم/u);
  assert.doesNotMatch(main, /elements\.reading\b/u);
  assert.match(main, /practice\.start\(\{[^}]*reading: 'hafs'/u);
});

test('Tanzil is credited in page metadata outside the lesson', () => {
  assert.match(html, /<link rel="license"[^>]*tanzil\.net[^>]*Tanzil Project/u);
  assert.doesNotMatch(html, /class="ayah-source"|نص القرآن من تنزيل/u);
});

test('the lesson gives learners access to the SDK sharing settings', () => {
  assert.ok(position('sharing-settings') > position('listen'));
  assert.match(html, /<quranlab-sharing-settings\b/u);
});

test('Quran text has a dedicated retry beside its loading error', () => {
  assert.ok(position('ayah-placeholder') < position('retry-text'));
  assert.ok(position('retry-text') < position('listen'));
});

test('discarded and interrupted takes reset the displayed ayah together', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.match(main, /if \(discarded \|\| interrupted \|\| error\) showSelection\(\)/u);
});

test('feedback describes marked sounds and treats deletion as omission', () => {
  const main = readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');
  assert.ok(main.includes('لم يحدّد المسجّل أصواتًا للمراجعة.'));
  assert.ok(main.includes('ربما لم يلتقط المسجّل'));
  assert.equal(main.includes("|| 'a pause'"), false);
});

test('the service worker build has no retired animation files to cache', async () => {
  const { existsSync } = await import('node:fs');
  assert.equal(existsSync(new URL('../public/assets/moments/moments.js', import.meta.url)), false);
});

test('review can return to reading without starting another recording', () => {
  assert.ok(position('feedback') < position('back-to-reading'));
  assert.ok(position('listen') < position('back-to-reading'));
});
