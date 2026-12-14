import months from './data/memorization-plan.json' with { type: 'json' };
import { localDay } from './course.js';

// Ranges are inclusive [surah, first ayah, last ayah]. The day numbers
// follow the printed tables, so a blank weekly rest day has no tasks.
export const plan = months.map((rows, index) => rows.map(row => {
  const month = index + 1;
  const id = `${month}-${row.day}`;
  function task(kind, [surah, first, last]) {
    return { kind, surah, first, last, id: `${id}-${kind}-${surah}` };
  }
  const tasks = [task('memorize', row.memorize)];
  if (row.connect) tasks.push(task('connect', row.connect));
  for (const range of row.review ?? []) tasks.push(task('review', range));
  return { month, day: row.day, id, tasks };
}));

const allDays = plan.flatMap((rows, index) => {
  const month = index + 1;
  return Array.from({ length: rows.at(-1).day }, (_, i) => {
    const day = i + 1;
    return rows.find(row => row.day === day) ?? { month, day, id: `${month}-${day}`, rest: true, tasks: [] };
  });
});
const byId = new Map(allDays.map(day => [day.id, day]));
export const planDay = id => byId.get(id);
export const unfinishedTask = (day, done) => day.tasks.find(task => !done.has(task.id));

export function nextDay(day, done) {
  const after = allDays.indexOf(day) + 1;
  return allDays.slice(after).find(item => unfinishedTask(item, done))
    ?? allDays.slice(0, after).find(item => unfinishedTask(item, done));
}

const prefix = 'khadija-plan:';
const bookmark = prefix + 'bookmark';

export function createPlanStore(storage) {
  const temporary = new Set();
  let lastVisit;
  function read(date = new Date()) {
    const done = new Set(temporary);
    let visit = lastVisit;
    try {
      for (let index = 0; index < (storage?.length ?? 0); index++) {
        const key = storage.key(index);
        if (key?.startsWith(prefix) && key !== bookmark) done.add(key.slice(prefix.length));
      }
      visit ??= JSON.parse(storage?.getItem(bookmark) ?? 'null');
    } catch { /* A missing bookmark leaves the completed tasks intact. */ }
    const last = planDay(visit?.id);
    let resume = last;
    if (!last || (!unfinishedTask(last, done) && visit.date !== localDay(date))) {
      const yesterday = new Date(date);
      yesterday.setDate(yesterday.getDate() - 1);
      const following = last && planDay(`${last.month}-${last.day + 1}`);
      resume = following?.rest && visit.date === localDay(yesterday)
        ? following : nextDay(last, done) ?? allDays.at(-1);
    }
    return { done, resume };
  }

  return {
    read,
    save(day, task, date = new Date()) {
      const visit = { id: day.id, date: localDay(date) };
      // Repeating a finished passage earns daily practice without moving the bookmark.
      if (temporary.has(task.id)) return false;
      try {
        if (storage) {
          if (storage.getItem(prefix + task.id) === '1') return true;
          storage.setItem(prefix + task.id, '1');
          storage.setItem(bookmark, JSON.stringify(visit));
          lastVisit = undefined;
          return true;
        }
      } catch { /* Allow practice when browser storage is full or disabled. */ }
      lastVisit = visit;
      temporary.add(task.id);
      return false;
    },
    affects: key => key === null || key.startsWith(prefix),
  };
}
