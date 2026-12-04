export const courseJuz = [
  { number: 30, title: 'Juz’ Amma', ranges: [[114, 109], [108, 99], [98, 89], [88, 78]] },
  { number: 29, title: 'Juz 29', ranges: [[77, 73], [72, 67]] },
  { number: 28, title: 'Juz 28', ranges: [[66, 62], [61, 58]] },
].map(({ number, title, ranges }) => {
  const units = ranges.map(([first, last]) =>
    Array.from({ length: first - last + 1 }, (_, index) => first - index),
  );
  return { number, title, units, lessons: units.flat() };
});

const courseLessons = new Set(courseJuz.flatMap(juz => juz.lessons));
// Keep the original storage keys so existing progress and streaks carry over.
const progressKey = 'tajweed-juz-amma-progress';
const practicePrefix = progressKey + ':';

export function nextLesson({ practiced }, lessons) {
  return lessons.find(surah => !practiced.includes(surah));
}

export function parseProgress(value) {
  let progress;
  try { progress = JSON.parse(value); } catch { /* A corrupt save starts a fresh path. */ }
  const practiced = Array.isArray(progress?.practiced) ? progress.practiced : [];
  const days = Array.isArray(progress?.days) ? progress.days : [];
  return {
    practiced: [...new Set(practiced.filter(surah => courseLessons.has(surah)))],
    days: [...new Set(days.filter(isDay))],
  };
}

function isDay(day) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/u.test(day)) return false;
  const date = new Date(day);
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(day);
}

function localDay(date) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map(value => String(value).padStart(2, '0')).join('-');
}

export function recordPractice(progress, surah, date = new Date()) {
  if (!courseLessons.has(surah)) return progress;
  return {
    practiced: [...new Set([...progress.practiced, surah])],
    days: [...new Set([...progress.days, localDay(date)])],
  };
}

export function practiceStreak(progress, now = new Date()) {
  const days = new Set(progress.days);
  const date = new Date(now);
  if (!days.has(localDay(date))) date.setDate(date.getDate() - 1);
  let streak = 0;
  while (days.has(localDay(date))) {
    streak++;
    date.setDate(date.getDate() - 1);
  }
  return streak;
}

export function lessonFromUrl(url) {
  const surah = Number(url.searchParams.get('surah'));
  const ayah = Number(url.searchParams.get('ayah'));
  if (!courseLessons.has(surah)) return null;
  return { surah, ayah: Number.isSafeInteger(ayah) && ayah > 0 ? ayah : 1 };
}

export function createProgressStore(storage) {
  let temporary = parseProgress(null);

  function read() {
    const practiced = new Set(temporary.practiced);
    const days = new Set(temporary.days);
    try {
      const legacy = parseProgress(storage?.getItem(progressKey) ?? null);
      for (const surah of legacy.practiced) practiced.add(surah);
      for (const day of legacy.days) days.add(day);
      for (let index = 0; index < (storage?.length ?? 0); index++) {
        const key = storage.key(index);
        if (!key?.startsWith(practicePrefix)) continue;
        const [day, chapter] = key.slice(practicePrefix.length).split(':');
        const surah = Number(chapter);
        if (!isDay(day) || !courseLessons.has(surah)) continue;
        days.add(day);
        practiced.add(surah);
      }
    } catch { /* The current visit can still track practice. */ }
    return { practiced: [...practiced], days: [...days] };
  }

  return {
    read,
    save(surah, date = new Date()) {
      if (!courseLessons.has(surah)) return false;
      try {
        if (storage) {
          // Each completion has its own key, so independent tabs never replace each other's work.
          storage.setItem(`${practicePrefix}${localDay(date)}:${surah}`, '1');
          return true;
        }
      } catch { /* Keep progress in memory when writing fails. */ }
      temporary = recordPractice(temporary, surah, date);
      return false;
    },
    affects: key => key === null || key === progressKey || key.startsWith(practicePrefix),
  };
}
