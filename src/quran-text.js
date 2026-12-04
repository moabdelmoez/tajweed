// The phonetics reference counts each recited letter of these written openings as a word.
const expandedOpenings = new Set([
  '2:1', '3:1', '7:1', '10:1', '11:1', '12:1', '13:1', '14:1', '15:1',
  '19:1', '20:1', '26:1', '27:1', '28:1', '29:1', '30:1', '31:1', '32:1',
  '36:1', '40:1', '41:1', '42:1', '42:2', '43:1', '44:1', '45:1', '46:1',
]);

const ayahTotals = { 1: 6236, 58: 1132, 78: 564 };

export function parseQuranText(source, { firstSurah = 1 } = {}) {
  const quran = Array.from({ length: 115 }, () => ['']);
  let total = 0;
  for (const line of source.split(/\r?\n/)) {
    const match = /^(\d+)\|(\d+)\|(.+)$/u.exec(line);
    if (!match) continue;
    const surah = Number(match[1]);
    const ayah = Number(match[2]);
    if (surah < firstSurah || surah > 114 || ayah !== quran[surah].length) {
      throw new Error('The Quran text contains an invalid ayah sequence.');
    }
    const text = match[3];
    // Tanzil prefixes the unnumbered basmala to the first ayah of these surahs.
    quran[surah].push(ayah === 1 && surah !== 1 && surah !== 9 ? text.replace(/^(?:\S+ ){4}/u, '') : text);
    total++;
  }
  if (total !== ayahTotals[firstSurah] || quran.slice(firstSurah).some(surah => surah.length === 1)) {
    throw new Error('The Quran text is incomplete.');
  }
  return quran;
}

export function displayWords(text, { surah, ayah, wordCount } = {}) {
  const parts = text.match(/\s+|\S+/gu) ?? [];
  const words = parts.filter(part => !/^\s/u.test(part));
  const expands = expandedOpenings.has(`${surah}:${ayah}`);
  const firstCount = expands ? (words[0]?.match(/\p{L}/gu)?.length ?? 1) : 1;
  const canMap = words.length + firstCount - 1 === wordCount;
  let index = 0;
  return parts.map(part => {
    if (!canMap || /^\s/u.test(part)) return { text: part, indices: [] };
    const count = index === 0 ? firstCount : 1;
    const indices = Array.from({ length: count }, () => index++);
    return { text: part, indices };
  });
}
