import assert from 'node:assert/strict';
import test from 'node:test';
import { courseJuz, createProgressStore, lessonFromUrl, nextLesson, parseProgress, recordPractice, practiceStreak } from '../src/course.js';

test('the practice path covers Juz 30, 29, and 28 in reverse surah order', () => {
  assert.deepEqual(courseJuz.map(juz => juz.number), [30, 29, 28]);
  for (const [index, [first, count]] of [[114, 37], [77, 11], [66, 9]].entries()) {
    const { units, lessons } = courseJuz[index];
    assert.deepEqual(units.flat(), Array.from({ length: count }, (_, offset) => first - offset));
    assert.equal(nextLesson({ practiced: [114, 77, 66] }, lessons), first - 1);
    assert.equal(nextLesson({ practiced: lessons }, lessons), undefined);
  }
});

test('progress ignores disconnected or malformed saved values', () => {
  assert.deepEqual(parseProgress('{'), { practiced: [], days: [] });
  assert.deepEqual(parseProgress(JSON.stringify({
    practiced: [1, 57, 58, 77, 78, 114, 114, '113'],
    days: ['2026-11-28', '2026-11-28', '2026-02-30', 'yesterday'],
  })), { practiced: [58, 77, 78, 114], days: ['2026-11-28'] });
});

test('a repeated surah counts once toward the course and can keep a daily streak going', () => {
  let progress = parseProgress(null);
  progress = recordPractice(progress, 114, new Date(2026, 10, 28, 23));
  progress = recordPractice(progress, 114, new Date(2026, 10, 29, 9));
  progress = recordPractice(progress, 66, new Date(2026, 10, 29, 10));
  assert.equal(recordPractice(progress, 57, new Date(2026, 10, 30, 9)), progress);
  assert.deepEqual(progress.practiced, [114, 66]);
  assert.equal(practiceStreak(progress, new Date(2026, 10, 30, 8)), 2);
  assert.equal(practiceStreak(progress, new Date(2026, 11, 1, 8)), 0);
});

test('lesson links preserve the selected surah and ayah and reject out-of-course surahs', () => {
  assert.deepEqual(lessonFromUrl(new URL('https://example.test/?surah=114&ayah=3')), { surah: 114, ayah: 3 });
  assert.deepEqual(lessonFromUrl(new URL('https://example.test/?surah=78&ayah=-1')), { surah: 78, ayah: 1 });
  assert.deepEqual(lessonFromUrl(new URL('https://example.test/?surah=77&ayah=2')), { surah: 77, ayah: 2 });
  assert.deepEqual(lessonFromUrl(new URL('https://example.test/?surah=58&ayah=22')), { surah: 58, ayah: 22 });
  assert.equal(lessonFromUrl(new URL('https://example.test/?surah=57&ayah=1')), null);
});

test('concurrent lesson saves commute and keep historical progress', () => {
  const values = new Map([
    ['tajweed-juz-amma-progress', '{"practiced":[112],"days":["2026-11-28"]}'],
    ['tajweed-juz-amma-progress:2026-11-28:114', '1'],
  ]);
  const storage = {
    get length() { return values.size; },
    key: index => [...values.keys()][index],
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  const first = createProgressStore(storage);
  const second = createProgressStore(storage);
  first.read();
  second.read();
  first.save(77, new Date(2026, 10, 29, 9));
  second.save(66, new Date(2026, 10, 30, 9));
  assert.deepEqual(first.read(), {
    practiced: [112, 114, 77, 66],
    days: ['2026-11-28', '2026-11-29', '2026-11-30'],
  });
  assert.equal(second.affects('unrelated'), false);
  assert.equal(second.affects(null), true);
});
