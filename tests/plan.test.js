import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createProgressStore } from '../src/course.js';
import { createPlanStore, nextDay, plan, planDay, unfinishedTask } from '../src/plan.js';
import { parseQuranText } from '../src/quran-text.js';
import { ayat, dayLabel, number } from '../src/arabic.js';

const quran = parseQuranText(readFileSync(new URL('../src/data/quran-uthmani.txt', import.meta.url), 'utf8'));

test('the 51 printed months keep their day numbers, weekly breaks and shorter final month', () => {
  assert.equal(plan.length, 51);
  assert.equal(plan.flat().length, 1313);
  for (const [index, month] of plan.entries()) {
    const length = index === 50 ? 15 : 30;
    const days = Array.from({ length }, (_, n) => n + 1);
    assert.deepEqual(month.map(row => row.day), days.filter(n => n % 7 !== 0));
    for (const day of days) {
      const row = planDay(`${index + 1}-${day}`);
      assert.equal(row.month, index + 1);
      assert.equal(row.tasks.length === 0, day % 7 === 0);
    }
  }
  assert.equal(planDay('51-16'), undefined);
});

test('each task has a unique identity and an inclusive range inside the bundled Quran', () => {
  const ids = new Set();
  const covered = new Set();
  for (const { tasks } of plan.flat()) {
    assert.equal(tasks[0].kind, 'memorize');
    for (const { id, surah, kind, first, last } of tasks) {
      assert.ok(!ids.has(id), id);
      ids.add(id);
      assert.ok(first <= last && quran[surah][first] && quran[surah][last], id);
      assert.ok(['memorize', 'connect', 'review'].includes(kind));
      if (kind === 'memorize') {
        for (let n = first; n <= last; n++) covered.add(`${surah}:${n}`);
      }
    }
  }
  const opening = planDay('1-1').tasks[1];
  assert.equal(opening.kind, 'review');
  assert.deepEqual([opening.surah, opening.first, opening.last], [1, 1, 7]);
  assert.equal(covered.size, 6236 - 7);
  for (let surah = 2; surah <= 114; surah++) {
    for (let n = 1; n < quran[surah].length; n++) assert.ok(covered.has(`${surah}:${n}`));
  }
});

test('printed assignments include linking, groups of surahs, partial reviews and single ayat', () => {
  const ranges = key => planDay(key).tasks.map(({ kind, surah, first, last }) => [kind, surah, first, last]);
  assert.deepEqual(ranges('1-8'), [['memorize', 109, 4, 6], ['connect', 109, 1, 3]]);
  assert.deepEqual(ranges('1-20')[1], ['connect', 102, 1, 8]);
  assert.deepEqual(ranges('2-3').slice(2).map(row => row[1]), [114, 113, 112, 111, 110, 109]);
  assert.deepEqual(ranges('9-3')[0], ['memorize', 61, 10, 14]);
  assert.deepEqual(ranges('11-8')[0], ['memorize', 55, 68, 78]);
  assert.deepEqual(ranges('40-16')[0], ['memorize', 7, 117, 133]);
  assert.deepEqual(ranges('51-13')[0], ['memorize', 2, 282, 282]);
  assert.deepEqual(ranges('51-15'), [['memorize', 2, 283, 286], ['connect', 2, 1, 282], ['review', 5, 27, 56]]);
});

function storage() {
  const values = new Map();
  return {
    get length() { return values.size; },
    key: index => [...values.keys()][index],
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

test('the plan resumes on its first unfinished task and each local date earns at most one piece', () => {
  const data = storage();
  const first = createPlanStore(data);
  const second = createPlanStore(data);
  const rewards = createProgressStore(data);
  const today = new Date(2026, 11, 31, 23, 55);
  const tomorrow = new Date(2027, 0, 1, 0, 15);
  const day = first.read(today).resume;
  const [memorize, review] = day.tasks;
  assert.equal(day.id, '1-1');
  first.save(day, memorize, today);
  rewards.save(memorize.surah, today);
  const progress = second.read(tomorrow);
  assert.equal(progress.resume, day);
  assert.equal(unfinishedTask(day, progress.done), review);
  second.save(day, review, today);
  rewards.save(review.surah, today);
  assert.equal(first.read(today).resume, day);
  assert.equal(first.read(tomorrow).resume.id, '1-2');
  assert.equal(first.read(today).done.size, 2);
  assert.deepEqual(rewards.read().days, ['2026-12-31']);
  assert.ok(rewards.placePiece('2026-12-31'));
  rewards.save(memorize.surah, tomorrow);
  second.save(day, memorize, tomorrow);
  assert.equal(first.read(tomorrow).resume.id, '1-2');
  assert.deepEqual(rewards.puzzle(rewards.read().days), { placed: 1, nextDay: '2027-01-01' });
});

test('a scheduled break lasts one calendar day and does not consume a practice day', () => {
  const store = createPlanStore();
  const sixth = planDay('1-6');
  store.save(sixth, sixth.tasks[0], new Date(2026, 11, 6, 22));
  const rest = store.read(new Date(2026, 11, 7, 18));
  assert.equal(rest.resume.id, '1-7');
  assert.equal(rest.resume.rest, true);
  assert.equal(rest.done.size, 1);
  assert.equal(store.read(new Date(2026, 11, 8)).resume.id, '1-8');
  assert.equal(store.read(new Date(2026, 11, 12)).resume.id, '1-8');
});

test('repeat passages in a surah are separate, and the course wraps to unfinished work only', () => {
  const store = createPlanStore({ setItem() { throw new Error('full'); } });
  const day = planDay('5-19');
  for (const task of day.tasks) assert.equal(store.save(day, task), false);
  const { done } = store.read();
  assert.equal(unfinishedTask(day, done), undefined);
  assert.equal(nextDay(day, done).id, '5-20');
  assert.equal(nextDay(planDay('1-30'), done).id, '2-1');
  assert.equal(nextDay(planDay('51-15'), done).id, '1-1');
  const complete = new Set(plan.flat().flatMap(item => item.tasks.map(task => task.id)));
  assert.equal(nextDay(planDay('51-15'), complete), undefined);
});

test('the interface labels single ayat, whole surahs and partial passages in Arabic', () => {
  assert.equal(number(51), '٥١');
  assert.equal(dayLabel(planDay('1-8')), 'الشهر ١ · اليوم ٨');
  assert.equal(ayat(planDay('1-1').tasks[0], 6), 'السورة كاملة');
  assert.equal(ayat(planDay('51-13').tasks[0], 286), 'الآية ٢٨٢');
  assert.equal(ayat(planDay('51-15').tasks[0], 286), 'من ٢٨٣ إلى ٢٨٦');
});
