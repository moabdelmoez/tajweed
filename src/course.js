// Juz starts [surah, ayah] from Tanzil Quran Metadata (CC BY, 2008–2009 Tanzil.info).
const juzStarts = [
  [1, 1], [2, 142], [2, 253], [3, 93], [4, 24], [4, 148],
  [5, 82], [6, 111], [7, 88], [8, 41], [9, 93], [11, 6],
  [12, 53], [15, 1], [17, 1], [18, 75], [21, 1], [23, 1],
  [25, 21], [27, 56], [29, 46], [33, 31], [36, 28], [39, 32],
  [41, 47], [46, 1], [51, 31], [58, 1], [67, 1], [78, 1],
];

const unitStarts = { 28: [66, 61], 29: [77, 72], 30: [114, 108, 98, 88] };

export const courseJuz = juzStarts.map(([firstSurah, firstAyah], index) => {
  const number = index + 1;
  const title = number === 30 ? 'Juz’ Amma' : `Juz ${number}`;
  const [nextSurah, nextAyah] = juzStarts[number] ?? [115, 1];
  const lastSurah = nextAyah === 1 ? nextSurah - 1 : nextSurah;
  const starts = unitStarts[number] ?? [lastSurah];
  const units = starts.map((first, unitIndex) => {
    const stop = starts[unitIndex + 1] ?? firstSurah - 1;
    return Array.from({ length: first - stop }, (_, offset) => first - offset);
  });
  return {
    number, title, units, lessons: units.flat(),
    start: { surah: firstSurah, ayah: firstAyah },
    end: { surah: lastSurah, ayah: nextAyah > 1 ? nextAyah - 1 : undefined },
  };
}).reverse();

const courseLessons = new Set(courseJuz.flatMap(juz => juz.lessons));
// Keep the original storage keys so existing progress and streaks carry over.
const progressKey = 'tajweed-juz-amma-progress';
const practicePrefix = progressKey + ':';
const piecePrefix = 'tajweed-puzzle-piece:';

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

export function localDay(date) {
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
  const temporaryPieces = new Set();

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
    puzzle(days) {
      const pending = days.filter(day => {
        if (temporaryPieces.has(day)) return false;
        try { return storage?.getItem(piecePrefix + day) !== '1'; }
        catch { return true; }
      }).sort();
      return { placed: days.length - pending.length, nextDay: pending[0] };
    },
    placePiece(day) {
      // Two tabs placing the same earned piece write the same marker.
      if (!read().days.includes(day)) return false;
      try {
        if (storage) {
          storage.setItem(piecePrefix + day, '1');
          return true;
        }
      } catch { /* Keep this piece for the current visit. */ }
      temporaryPieces.add(day);
      return false;
    },
    affects: key => key === null || key === progressKey || key.startsWith(practicePrefix) || key.startsWith(piecePrefix),
  };
}
