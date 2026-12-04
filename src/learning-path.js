import { courseJuz, createProgressStore, lessonFromUrl, nextLesson, practiceStreak } from './course.js';
import surahNames from './data/surahs.json';

export function createLearningPath({ onSelect, onLeave }) {
  const find = id => document.getElementById(id);
  const lesson = find('lesson');
  const course = document.querySelectorAll('[data-course-view]');
  const lessonTitle = find('lesson-title');
  const close = find('close-lesson');
  const complete = find('complete-lesson');
  const progressNote = document.querySelector('.progress-note');
  const streakCount = find('streak-count');
  const lessonRows = new Map();
  let storage;
  try { storage = window.localStorage; } catch { /* Practice still works without storage. */ }
  const progressStore = createProgressStore(storage);
  let progress = progressStore.read();
  if (!storage) showTemporaryProgress();
  let selected;
  let opener;
  let courseScroll = 0;
  let busy = false;
  let readable = false;
  let announcement;

  function showTemporaryProgress() {
    progressNote.hidden = false;
  }

  const sections = courseJuz.map(juz => {
    const section = find('juz-template').content.firstElementChild.cloneNode(true);
    const title = section.querySelector('.course-title');
    title.id = `juz-${juz.number}-title`;
    title.textContent = juz.title;
    section.setAttribute('aria-labelledby', title.id);
    const units = juz.units.map(lessons => createUnit(lessons, juz));
    section.querySelector('.course-units').append(...units.map(unit => unit.details));
    find('learning-path').append(section);
    return { juz, units, progressSummary: section.querySelector('.progress-summary') };
  });

  function createUnit(lessons, juz) {
    const details = document.createElement('details');
    details.className = 'course-unit';
    details.name = `surah-range-${juz.number}`;
    const summary = document.createElement('summary');
    summary.className = 'unit-summary';
    summary.innerHTML = '<span class="unit-title"></span><span class="unit-count"></span><span class="chevron" aria-hidden="true"></span>';
    const [first] = surahNames[lessons[0] - 1];
    const [last] = surahNames[lessons.at(-1) - 1];
    summary.querySelector('.unit-title').textContent = `${first} to ${last}`;
    const list = document.createElement('ol');
    list.className = 'lesson-list';

    for (const surah of lessons) {
      const [name, arabic] = surahNames[surah - 1];
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'lesson-row';
      button.innerHTML = '<span class="lesson-details"><strong></strong><span class="lesson-meta"></span></span><bdi class="lesson-arabic" lang="ar" dir="rtl"></bdi>';
      button.querySelector('strong').textContent = name;
      button.querySelector('bdi').textContent = arabic;
      const meta = button.querySelector('.lesson-meta');
      lessonRows.set(surah, { button, meta, ayat: 0, juz });
      button.addEventListener('click', () => openLesson(surah, button));
      item.append(button);
      list.append(item);
    }

    details.append(summary, list);
    return { details, lessons, count: summary.querySelector('.unit-count') };
  }

  function syncLessonActions() {
    close.disabled = busy;
    complete.disabled = busy || !readable;
  }

  function openLesson(surah, source, { ayah = 1, fromHistory = false } = {}) {
    if (lesson.hidden) {
      opener = source;
      courseScroll = window.scrollY;
    } else if (surah === selected && fromHistory) {
      onSelect(surah, ayah);
      return;
    }
    if (!fromHistory) {
      const url = lessonUrl(surah, ayah);
      url.hash = '';
      history.pushState({ tajweedLesson: true }, '', url);
    }
    selected = surah;
    const [name] = surahNames[surah - 1];
    lessonTitle.textContent = name;
    onSelect(surah, ayah);
    for (const region of course) region.hidden = true;
    lesson.hidden = false;
    window.scrollTo(0, 0);
    lessonTitle.focus({ preventScroll: true });
  }

  function lessonUrl(surah, ayah) {
    const url = new URL(location.href);
    if (surah) {
      url.searchParams.set('surah', surah);
      url.searchParams.set('ayah', ayah);
    } else {
      url.searchParams.delete('surah');
      url.searchParams.delete('ayah');
    }
    return url;
  }

  function returnToCourse() {
    onLeave();
    lesson.hidden = true;
    for (const region of course) region.hidden = false;
    window.scrollTo(0, courseScroll);
    const group = opener?.closest('details');
    const focusTarget = group?.open ? opener : group?.querySelector('summary');
    focusTarget?.focus({ preventScroll: true });
    focusTarget?.scrollIntoView({ block: 'nearest' });
    if (announcement) find('practice-announcement').textContent = announcement;
    announcement = undefined;
  }

  function closeLesson() {
    if (history.state?.tajweedLesson) history.back();
    else {
      history.replaceState(history.state, '', lessonUrl());
      returnToCourse();
    }
  }

  function restoreLocation() {
    const route = lessonFromUrl(new URL(location.href));
    if (route) openLesson(route.surah, lessonRows.get(route.surah).button, { ...route, fromHistory: true });
    else if (!lesson.hidden) returnToCourse();
  }

  window.addEventListener('popstate', restoreLocation);

  function render({ revealNextIn } = {}) {
    const practiced = new Set(progress.practiced);
    const streak = practiceStreak(progress);

    streakCount.hidden = streak === 0;
    streakCount.textContent = `${streak}-day streak`;

    for (const { juz, units, progressSummary } of sections) {
      const next = nextLesson(progress, juz.lessons);
      const total = juz.lessons.filter(surah => practiced.has(surah)).length;
      progressSummary.textContent = `${total} of ${juz.lessons.length} surahs practiced`;

      for (const surah of juz.lessons) {
        const { button, meta, ayat } = lessonRows.get(surah);
        const done = practiced.has(surah);
        button.dataset.lessonState = done ? 'practiced' : surah === next ? 'next' : 'available';
        if (surah === next) button.setAttribute('aria-current', 'step');
        else button.removeAttribute('aria-current');
        const status = done ? 'Practiced' : surah === next ? 'Up next' : '';
        meta.textContent = [status, ayat ? `${ayat} ayat` : ''].filter(Boolean).join(' · ');
      }

      for (const { details, lessons, count } of units) {
        count.textContent = `${lessons.filter(surah => practiced.has(surah)).length}/${lessons.length}`;
        if (juz === revealNextIn && lessons.includes(next ?? juz.lessons[0])) details.open = true;
      }
    }
  }

  close.addEventListener('click', closeLesson);
  lesson.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !busy && !event.defaultPrevented) closeLesson();
  });

  complete.addEventListener('click', () => {
    if (!progressStore.save(selected)) showTemporaryProgress();
    progress = progressStore.read();
    render({ revealNextIn: lessonRows.get(selected).juz });
    announcement = `${surahNames[selected - 1][0]} marked as practiced.`;
    closeLesson();
  });

  window.addEventListener('storage', event => {
    if (event.storageArea !== storage || !progressStore.affects(event.key)) return;
    progress = progressStore.read();
    render();
  });
  window.addEventListener('focus', () => {
    progress = progressStore.read();
    render();
  });
  render({ revealNextIn: courseJuz[0] });

  return {
    restoreLocation,
    setAyah(ayah) {
      if (!lesson.hidden) history.replaceState(history.state, '', lessonUrl(selected, ayah));
    },
    setAyat(quran) {
      for (const [surah, row] of lessonRows) row.ayat = quran[surah].length - 1;
      render();
    },
    setBusy(value) {
      busy = value;
      syncLessonActions();
    },
    setReadable(value) {
      readable = value;
      syncLessonActions();
    },
  };
}
