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

test('the course leads with its lesson list', () => {
  assert.doesNotMatch(html, /class="hero-art"|id="start-lesson"/u);
  const template = html.slice(position('juz-template'), html.indexOf('</template>'));
  assert.match(template, /<h2 class="course-title"><\/h2>\s*<p class="progress-summary"><\/p>\s*<div class="course-units">/u);
});

test('the ayah selector is grouped with navigation above recording controls', () => {
  assert.equal(html.includes('id="lesson-position"'), false);
  assert.ok(position('reading-navigation') < position('ayah'));
  assert.ok(position('ayah') < position('next-ayah'));
});

test('progress uses text and hides streak and storage notes initially', () => {
  assert.equal(html.includes('<progress'), false);
  assert.match(html, /id="streak-count"[^>]*hidden/u);
  assert.match(html, /class="progress-note" hidden/u);
});

test('course rows use surah ranges and avoid decorative tiles and numbering', () => {
  const path = readFileSync(new URL('../src/learning-path.js', import.meta.url), 'utf8');
  assert.equal(path.includes('lesson-node'), false);
  assert.equal(path.includes('unit-index'), false);
  assert.equal(path.includes('Building up'), false);
  assert.match(path, /surahNames\[lessons\.at\(-1\) - 1\]/u);
});

test('learners explicitly choose the reading used for feedback', () => {
  assert.ok(position('reading') < position('listen'));
  assert.match(html, /<option value="" selected>/u);
  const entry = readFileSync(new URL('../src/practice-session.js', import.meta.url), 'utf8');
  assert.equal(entry.includes("reading: 'hafs'"), false);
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
  assert.ok(main.includes('No sounds marked for review.'));
  assert.ok(main.includes('may have missed'));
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
