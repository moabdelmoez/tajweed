import { number } from './arabic.js';
import { displayWords } from './quran-text.js';

export function createAyahView({ label, text, placeholder }) {
  let words = new Map();
  let current;

  function show({ surah, ayah, canonical, reference, marks = new Set() }) {
    words = new Map();
    current = undefined;
    label.hidden = !canonical;
    text.hidden = !canonical;
    placeholder.hidden = Boolean(canonical);
    const caption = canonical ? `الآية ${number(ayah)}` : '';
    if (label.textContent !== caption) label.textContent = caption;
    const spans = displayWords(canonical ?? '', { surah, ayah, wordCount: reference?.wordCount });
    const document = text.ownerDocument;
    const content = spans.map(span => {
      if (!span.indices.length) return document.createTextNode(span.text);
      const word = document.createElement('span');
      word.className = 'ayah-word';
      word.textContent = span.text;
      if (span.indices.some(index => marks.has(index))) word.dataset.review = '';
      for (const index of span.indices) words.set(index, word);
      return word;
    });
    text.replaceChildren(...content);
  }

  function follow(index) {
    const word = words.get(index);
    if (current === word) return;
    current?.removeAttribute('data-current');
    if (word) word.dataset.current = '';
    current = word;
  }

  return { show, follow, wordText: index => words.get(index)?.textContent };
}
