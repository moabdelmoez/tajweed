import { number } from './arabic.js';
import { Microphone, TajweedClient } from '@quran-lab/tajweedformer';
import { createRecitationController, recorderErrorMessage } from './recitation.js';
import { createAyahView } from './ayah-view.js';
import { createLearningPath } from './learning-path.js';
import { createPracticeSession } from './practice-session.js';
import { parseQuranText } from './quran-text.js';
import { pruneStalePracticeAudio } from './take-audio.js';
import quranTextUrl from './data/quran-uthmani.txt?url';
import './style.css';

const elements = Object.fromEntries(
  ['appearance', 'listen', 'back-to-reading', 'finish', 'cancel', 'retry', 'sample', 'status', 'hint', 'debug', 'diagnosis', 'ayah', 'reading',
    'retry-text', 'reading-navigation', 'previous-ayah', 'next-ayah', 'verse-choice',
    'verse-error', 'ayah-label', 'ayah-text', 'ayah-placeholder', 'review-panel', 'feedback', 'sharing-settings'].map(id => [id, document.getElementById(id)]),
);

const systemDark = window.matchMedia('(prefers-color-scheme: dark)');
const themeColor = document.querySelector('meta[name="theme-color"]');
const themeKey = 'tajweed-appearance';
let chosenTheme;
try {
  const saved = localStorage.getItem(themeKey) ?? localStorage.getItem('quran-test-appearance');
  if (saved === 'light' || saved === 'dark') chosenTheme = saved;
} catch {
  // Storage can be unavailable in embedded or private browsing contexts.
}

function syncAppearance() {
  const theme = chosenTheme ?? (systemDark.matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  themeColor.content = getComputedStyle(document.documentElement).getPropertyValue(theme === 'dark' ? '--dark-canvas' : '--light-canvas').trim();
  elements.appearance.setAttribute('aria-pressed', String(theme === 'dark'));
}

syncAppearance();
systemDark.addEventListener('change', syncAppearance);
elements.appearance.addEventListener('click', () => {
  chosenTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  syncAppearance();
  try { localStorage.setItem(themeKey, chosenTheme); } catch { /* The choice still applies for this visit. */ }
});

const statusLabels = {
  loading: 'جارٍ تجهيز المسجّل…',
  ready: 'جاهز للاستماع',
  idle: '',
  requesting: 'بانتظار الإذن باستخدام الميكروفون…',
  sampling: 'جارٍ تشغيل العيّنة…',
  waiting: 'جارٍ إغلاق العيّنة السابقة…',
  listening: 'نستمع إليكِ…',
  finishing: 'جارٍ إنهاء التسجيل…',
  checking: 'جارٍ مراجعة تلاوتكِ…',
  canceling: 'جارٍ الإلغاء…',
  complete: 'اكتملت التلاوة',
  error: 'المسجّل غير متاح',
};
const statusHints = {
  loading: 'يلزم الاتصال بالإنترنت في المرة الأولى.',
  listening: 'اضغطي «أنهي التلاوة» عندما تنتهين.',
  canceling: 'أغلقي نافذة إذن الميكروفون للمتابعة.',
};

const readingButtons = [elements['previous-ayah'], elements['next-ayah']];
const recorderButtons = [elements.listen, elements.finish, elements.cancel, elements.retry, elements.sample];
const cancelableStates = ['requesting', 'waiting', 'sampling', 'listening', 'finishing', 'checking'];
const editableStates = new Set(['idle', 'loading', 'ready', 'complete', 'error']);
const view = createAyahView({
  label: elements['ayah-label'], text: elements['ayah-text'], placeholder: elements['ayah-placeholder'],
});
let quran;
let selectedSurah;
let assignment;
let quranLoad;
let textFailed = false;
let recorderState = 'idle';
let review;

const path = createLearningPath({
  onSelect(surah, ayah, task) {
    assignment = task;
    selectedSurah = surah;
    elements.ayah.value = number(ayah);
    clearReview();
    showSelection();
    if (recorderState === 'complete' || recorderState === 'ready') showRecorderState('ready');
  },
  onLeave() {
    practice.cancel();
    selectedSurah = undefined;
    assignment = undefined;
  },
});

function selectedAyah() {
  const input = elements.ayah.value.replace(/[٠-٩]/gu, digit => String(digit.charCodeAt(0) - 0x660));
  if (!/^\d{1,3}$/u.test(input)) return null;
  const ayah = Number(input);
  if (assignment && (ayah < assignment.first || ayah > assignment.last)) return null;
  return quran?.[selectedSurah]?.[ayah] ? { surah: selectedSurah, ayah } : null;
}

function loadQuran() {
  if (quran || quranLoad) return quranLoad;
  const retry = elements['retry-text'];
  const retryFocused = document.activeElement === retry;
  textFailed = false;
  showSelection();
  quranLoad = fetch(quranTextUrl).then(async response => {
    if (!response.ok) throw new Error('تعذّر تحميل نص القرآن.');
    quran = parseQuranText(await response.text());
    path.setAyat(quran);
    if (selectedSurah && !selectedAyah()) {
      const first = assignment?.first ?? 1;
      elements.ayah.value = number(first);
      path.setAyah(first);
    }
  }).catch(() => {
    textFailed = true;
  }).finally(() => {
    quranLoad = undefined;
    showSelection();
    if (retryFocused && selectedSurah && document.activeElement === document.body) {
      if (textFailed) retry.focus();
      else document.getElementById('lesson-title').focus();
    }
  });
  return quranLoad;
}

elements['retry-text'].addEventListener('click', loadQuran);

function showRecorderState(state, detail) {
  recorderState = state;
  const focused = document.activeElement;
  const ready = state === 'ready' || state === 'complete';
  elements.listen.disabled = (!ready && state !== 'idle') || !selectedAyah();
  elements.listen.hidden = !ready && state !== 'loading' && state !== 'idle';
  elements.listen.textContent = review ? 'أعيدي التلاوة' : state === 'idle' ? 'جهّزي المسجّل' : 'ابدئي التلاوة';
  elements.sample.disabled = !ready;
  elements['back-to-reading'].hidden = !ready || !review;
  elements['sharing-settings'].hidden = !ready || !controller.prepared().client?.sharing;
  const editable = editableStates.has(state);
  elements.ayah.disabled = !editable;
  elements.reading.disabled = !editable;
  elements.reading.parentElement.hidden = !editable || Boolean(review);
  syncAyahNavigation();
  elements['review-panel'].hidden = !review && state !== 'checking';
  path.setBusy(!editable);
  elements.finish.hidden = state !== 'listening';
  elements.cancel.hidden = !cancelableStates.includes(state);
  elements.cancel.textContent = state === 'checking' ? 'إلغاء المراجعة' : 'إلغاء';
  const error = state === 'error' ? recorderErrorMessage(detail) : null;
  elements.retry.hidden = !error?.retry;
  elements.status.textContent = statusLabels[state];
  elements.status.hidden = !statusLabels[state];
  elements.hint.textContent = error?.message ?? detail ?? statusHints[state] ?? '';
  document.body.dataset.state = state;

  const lostAction = recorderButtons.includes(focused) && (focused.disabled || focused.hidden);
  if (lostAction || focused === elements.status) {
    const next = [elements.retry, elements.finish, elements.cancel, elements.listen]
      .find(button => !button.hidden && !button.disabled) ?? elements.status;
    if (next !== focused) next.focus();
  }
}

const controller = createRecitationController({
  key: import.meta.env.VITE_QURANLAB_KEY,
  createClient: options => TajweedClient.create(options),
  onState(state, detail) {
    showRecorderState(state, detail);
  },
});

const sharingSettings = elements['sharing-settings'];
const sharingControls = sharingSettings.querySelector('quranlab-sharing-settings');
customElements.whenDefined('quranlab-sharing-settings').then(() => {
  const { client } = controller.prepared();
  if (client) sharingControls.client = client;
});

sharingSettings.addEventListener('toggle', () => {
  if (sharingSettings.open && customElements.get('quranlab-sharing-settings')) {
    sharingControls.client = controller.prepared().client;
  }
});

function showSelection() {
  const min = assignment?.first ?? 1;
  const max = assignment?.last ?? quran?.[selectedSurah]?.length - 1;

  const selected = selectedAyah();
  let warning = '';
  if (quran && max && elements.ayah.value && !selected) warning = `أدخلي رقم آية من ${number(min)} إلى ${number(max)}.`;
  elements['verse-error'].hidden = !warning;
  elements['verse-error'].textContent = warning;
  elements.ayah.setAttribute('aria-invalid', String(Boolean(warning)));
  elements.listen.disabled = !selected || !['idle', 'ready', 'complete'].includes(recorderState);
  elements['retry-text'].hidden = !textFailed;
  elements['ayah-placeholder'].textContent = textFailed ? 'تعذّر تحميل نص القرآن.'
    : quran ? 'اختاري آية.' : 'جارٍ تحميل الآية…';
  syncAyahNavigation();
  path.setReadable(Boolean(selected));
  view.show(selected ? { ...selected, canonical: quran[selected.surah][selected.ayah] } : {});
}

function syncAyahNavigation() {
  const first = assignment?.first ?? 1;
  const last = assignment?.last ?? quran?.[selectedSurah]?.length - 1;
  const index = review?.index ?? (selectedAyah()?.ayah ?? 0) - first;
  const count = review?.results.length ?? (quran ? last - first + 1 : 0);
  elements['reading-navigation'].hidden = !editableStates.has(recorderState) || !(count > 1);
  elements['verse-choice'].hidden = Boolean(review);
  elements['reading-navigation'].setAttribute('aria-label', review ? 'مراجعة الآيات' : 'قراءة الآيات');
  for (const [i, button] of readingButtons.entries()) {
    const direction = i === 0 ? 'السابقة' : 'التالية';
    button.setAttribute('aria-label', `الآية ${direction}${review ? ' في المراجعة' : ''}`);
    button.disabled = index < 0 || (i === 0 ? index === 0 : index >= count - 1);
  }
}

function clearReview() {
  review = undefined;
  elements.listen.textContent = recorderState === 'idle' ? 'جهّزي المسجّل' : 'ابدئي التلاوة';
  elements.reading.parentElement.hidden = !editableStates.has(recorderState);
  elements['review-panel'].hidden = true;
  elements['back-to-reading'].hidden = true;
  elements.feedback.replaceChildren();
}

function updateStartingAyah() {
  clearReview();
  showSelection();
  const selection = selectedAyah();
  if (selection) path.setAyah(selection.ayah);
}

elements.ayah.addEventListener('input', updateStartingAyah);
for (const [index, button] of readingButtons.entries()) {
  button.addEventListener('click', () => {
    const direction = index === 0 ? -1 : 1;
    if (review) {
      review.index += direction;
      showReview();
    } else {
      elements.ayah.value = number(selectedAyah().ayah + direction);
      updateStartingAyah();
    }
    if (button.disabled) readingButtons[1 - index].focus();
  });
}

let followedAyah;
const practice = createPracticeSession({
  openMicrophone: () => Microphone.open(),
  onState(state, { progress, interrupted, discarded, error } = {}) {
    if (state === 'requesting') {
      followedAyah = undefined;
      clearReview();
      showSelection();
    }
    if (state === 'checking' || state === 'complete' || state === 'ready') view.follow(undefined);
    if (discarded || interrupted || error) showSelection();

    if (progress) {
      const { ayah, current, total } = progress;
      showRecorderState(state, `مراجعة الآية ${number(ayah)} · ${number(current)} من ${number(total)}`);
      elements.feedback.textContent = `جارٍ مراجعة الآية ${number(ayah)}…`;
      return;
    }
    let detail;
    if (interrupted) detail = 'توقّف التسجيل. ابدئي تسجيلًا جديدًا.';
    else if (error) detail = error.name === 'NotAllowedError' || error.code === 'microphone_denied'
      ? 'اسمحي باستخدام الميكروفون ثم حاولي مجددًا.' : 'تعذّر التسجيل. حاولي مجددًا.';
    showRecorderState(state, detail);
  },
  onPosition({ surah, ayah, word, reference }) {
    if (surah !== selectedSurah) return;
    if (followedAyah !== ayah) {
      followedAyah = ayah;
      view.show({ surah, ayah, canonical: quran[surah][ayah], reference });
    }
    view.follow(word);
  },
  onReview({ surah, references, tokens, results }) {
    if (surah !== selectedSurah) return;
    const firstMarked = results.findIndex(result => suggestionsFor(result).length);
    review = { surah, references, tokens, results, index: Math.max(0, firstMarked) };
    showReview();
  },
});

elements.listen.addEventListener('click', async () => {
  if (recorderState === 'idle') {
    try { await controller.prepare(); } catch { /* The recorder displays its own error. */ }
    return;
  }
  if (review) elements.ayah.value = number(review.results[review.index].ayah);
  const selected = selectedAyah();
  if (!selected) return;
  path.setAyah(selected.ayah);
  const ayahCount = assignment?.last ?? quran[selected.surah].length - 1;
  return practice.start({ ...selected, ayahCount, reading: elements.reading.value, ...controller.prepared() });
});

elements['back-to-reading'].addEventListener('click', () => {
  elements.ayah.value = number(review.results[review.index].ayah);
  updateStartingAyah();
  showRecorderState('ready');
  elements.ayah.focus();
});

elements.finish.addEventListener('click', () => practice.stop());
elements.cancel.addEventListener('click', async () => {
  if (practice.cancel()) return;
  showRecorderState('canceling');
  try { await controller.cancel(); } catch { /* The status explains the failure. */ }
});

elements.retry.addEventListener('click', async () => {
  try { await controller.retry(); }
  catch { /* The recorder displays its own error. */ }
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) practice.cancel('hidden');
});
window.addEventListener('pagehide', () => practice.cancel('pagehide'));

function suggestionsFor(result) {
  return result.status === 'ready' ? result.value.sites.filter(site => site.flagged.strict.site_class) : [];
}

const reviewMessages = {
  incomplete: 'لم يكتمل تسجيل الآية',
  unclear: 'لم تتضح بداية الآية أو نهايتها، فتعذّرت المراجعة.',
  'inside-stop': 'تعذّرت المراجعة لوجود وقفة في وسط الآية.',
  unavailable: 'تعذّرت مراجعة هذه الآية.',
  'different-reading': 'لرؤية الملاحظات، اختاري حفص عن عاصم قبل التسجيل.',
  sharing: 'المراجعة غير متاحة أثناء مشاركة التسجيلات.',
  cancelled: 'أُلغيت مراجعة هذه الآية.',
};

function showReview() {
  const { surah, results, index, references, tokens } = review;
  const result = results[index];
  const { ayah } = result;
  const suggestions = suggestionsFor(result);
  view.show({
    surah, ayah, canonical: quran[surah][ayah], reference: references.get(ayah),
    marks: new Set(suggestions.map(site => site.word)),
  });
  syncAyahNavigation();
  elements.feedback.replaceChildren();
  const title = document.createElement('strong');
  title.textContent = reviewMessages[result.status] ?? (suggestions.length ? 'كلمات للمراجعة' : 'لم يحدّد المسجّل أصواتًا للمراجعة.');
  elements.feedback.append(title);
  if (result.status === 'sharing') {
    const settingsLink = document.createElement('a');
    settingsLink.href = '#sharing-settings';
    settingsLink.textContent = 'إدارة مشاركة التسجيلات';
    settingsLink.addEventListener('click', event => {
      event.preventDefault();
      sharingSettings.open = true;
      sharingSettings.querySelector('summary').focus();
    });
    const item = document.createElement('p');
    item.append(settingsLink);
    elements.feedback.append(item);
  }
  const labels = { vowel_sub: 'الحركة', vowel_del: 'الحركة', vowel_ins: 'الحركة', short_to_long: 'طول الحركة', long_to_short: 'طول الحركة', cons_sub: 'الحرف', cons_del: 'الحرف' };
  for (const site of suggestions) {
    const cls = site.flagged.strict.site_class;
    const expected = site.window.map(id => tokens.name(id)).join(' ');
    const heard = site.classes[cls].alternative.map(id => tokens.name(id)).join(' ');
    const item = document.createElement('p');
    const word = view.wordText(site.word);
    if (word) {
      const arabic = document.createElement('bdi');
      arabic.lang = 'ar';
      arabic.dir = 'rtl';
      arabic.textContent = word;
      item.append(arabic, ' · ');
    } else item.append(`الكلمة ${number(site.word + 1)} · `);
    const note = heard ? `ربما التقط المسجّل «${heard}» بدلًا من «${expected}».`
      : `ربما لم يلتقط المسجّل «${expected}».`;
    item.append(`${labels[cls] ?? 'الصوت'}. ${note}`);
    elements.feedback.append(item);
  }
}

async function playSample() {
  clearReview();
  showSelection();
  try {
    const result = await controller.runSample();
    if (result.cancelled) return;
    elements.diagnosis.textContent = JSON.stringify(result.diagnosis, null, 2);
    elements.diagnosis.dataset.result = result.final ? 'complete' : 'no-final-output';
    elements.diagnosis.dataset.endedReason = result.endedReason ?? 'unknown';
    console.info('Quran Lab sample diagnosis:', result.diagnosis);
  } catch (error) {
    elements.diagnosis.textContent = error.message;
    elements.diagnosis.dataset.result = 'error';
  }
}

if (import.meta.env.DEV) {
  const params = new URLSearchParams(location.search);
  elements.debug.hidden = !params.has('quranlab-sample') && !params.has('quranlab-engine-check');
  elements.sample.addEventListener('click', playSample);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(`${import.meta.env.BASE_URL}service-worker.js`).catch(console.warn);
}

showRecorderState('idle');
path.restoreLocation();
void pruneStalePracticeAudio();
void loadQuran();

try {
  const params = new URLSearchParams(location.search);
  const sample = import.meta.env.DEV && params.has('quranlab-sample');
  const engineCheck = import.meta.env.DEV && params.has('quranlab-engine-check');
  if (sample || engineCheck) await controller.prepare();
  if (sample) {
    await playSample();
  }
  if (engineCheck) {
    const { runLiveCheck } = await import('./feedback/live-check.js');
    try {
      const result = await runLiveCheck({ model: controller.prepared().model,
        onProgress: message => { elements.diagnosis.textContent = `Checking ${message}…`; } });
      elements.diagnosis.textContent = JSON.stringify(result, null, 2);
      elements.diagnosis.dataset.result = result.status;
    } catch (error) {
      elements.diagnosis.textContent = error.message;
      elements.diagnosis.dataset.result = 'error';
    }
  }
} catch (error) {
  showRecorderState('error', error);
  elements.diagnosis.textContent = error.message;
  elements.diagnosis.dataset.result = 'error';
}
