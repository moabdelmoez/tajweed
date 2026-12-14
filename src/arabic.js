import names from './data/surahs.json' with { type: 'json' };

const numbers = new Intl.NumberFormat('ar-EG', { useGrouping: false });
export const number = value => numbers.format(value);
export const surahName = surah => names[surah - 1][1];
export const taskLabels = { memorize: 'الحفظ', connect: 'الربط', review: 'المراجعة' };

export function ayat({ first, last }, count) {
  if (first === 1 && last === count) return 'السورة كاملة';
  if (first === last) return `الآية ${number(first)}`;
  return `من ${number(first)} إلى ${number(last)}`;
}

export function dayLabel({ month, day }) {
  return `الشهر ${number(month)} · اليوم ${number(day)}`;
}
