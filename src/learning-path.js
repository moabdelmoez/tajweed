import { createProgressStore, lessonFromUrl, practiceStreak } from './course.js';
import { createPlanStore, planDay } from './plan.js';
import { createPlanView } from './plan-view.js';
import { createGiftPuzzle } from './gift-puzzle.js';
import { ayat, dayLabel, number, surahName, taskLabels } from './arabic.js';

export function createLearningPath({ onSelect, onLeave }) {
  const find = id => document.getElementById(id);
  const lesson = find('lesson');
  const course = document.querySelectorAll('[data-course-view]');
  const lessonTitle = find('lesson-title');
  const close = find('close-lesson');
  const complete = find('complete-lesson');
  const streakCount = find('streak-count');
  let storage;
  try { storage = window.localStorage; } catch { /* Practice still works without storage. */ }
  const progress = createProgressStore(storage);
  const assignments = createPlanStore(storage);
  let selected;
  let courseScroll = 0;
  let busy = false;
  let readable = false;
  let earnedPiece = false;
  let announcement;
  let counts = [];

  function showTemporaryProgress() {
    document.querySelector('.progress-note').hidden = false;
  }
  if (!storage) showTemporaryProgress();

  const puzzle = createGiftPuzzle(day => {
    if (!progress.placePiece(day)) showTemporaryProgress();
    puzzle.update(progress.puzzle(progress.read().days));
  });
  const view = createPlanView({
    start: ({ task, day }) => openLesson({ surah: task.surah, ayah: task.first, day, task }),
    openSurah: (surah, ayah) => openLesson({ surah, ayah }),
  });

  function render() {
    const practice = progress.read();
    const streak = practiceStreak(practice);
    streakCount.hidden = streak === 0;
    streakCount.textContent = streak === 1 ? 'يوم واحد' : streak === 2 ? 'يومان متتاليان'
      : `${number(streak)} ${streak <= 10 ? 'أيام متتالية' : 'يومًا متتاليًا'}`;
    puzzle.update(progress.puzzle(practice.days));
    view.update(assignments.read());
  }

  function syncLessonActions() {
    close.disabled = busy;
    complete.disabled = busy || !readable;
  }

  function lessonUrl(selection) {
    const url = new URL(location.href);
    url.hash = '';
    for (const key of ['surah', 'ayah', 'day', 'task']) url.searchParams.delete(key);
    if (selection) {
      url.searchParams.set('surah', selection.surah);
      url.searchParams.set('ayah', selection.ayah);
      if (selection.task) {
        url.searchParams.set('day', selection.day.id);
        url.searchParams.set('task', selection.task.kind);
      }
    }
    return url;
  }

  function describeLesson() {
    const { surah, task, day } = selected;
    lessonTitle.textContent = `سورة ${surahName(surah)}`;
    find('lesson-detail').textContent = task
      ? `${dayLabel(day)} · ${taskLabels[task.kind]} · ${ayat(task, counts[surah])}` : 'قراءة حرّة';
    complete.textContent = task ? `أتممتُ ${taskLabels[task.kind]}` : 'أتممتُ التدريب';
  }

  function openLesson(selection, fromHistory = false) {
    puzzle.close();
    view.close();
    earnedPiece = false;
    if (lesson.hidden) courseScroll = window.scrollY;
    if (!fromHistory) history.pushState({ khadijaLesson: true }, '', lessonUrl(selection));
    selected = selection;
    if (selection.day) view.selectDay(selection.day, false);
    describeLesson();
    onSelect(selection.surah, selection.ayah, selection.task);
    for (const region of course) region.hidden = true;
    lesson.hidden = false;
    window.scrollTo(0, 0);
    lessonTitle.focus({ preventScroll: true });
  }

  function returnToCourse() {
    onLeave();
    lesson.hidden = true;
    for (const region of course) region.hidden = false;
    window.scrollTo(0, courseScroll);
    find(selected.task ? 'start-practice' : 'library-tab').focus({ preventScroll: true });
    selected = undefined;
    if (announcement) find('practice-announcement').textContent = announcement;
    announcement = undefined;
    if (earnedPiece) puzzle.open();
    earnedPiece = false;
  }

  function closeLesson() {
    if (history.state?.khadijaLesson) history.back();
    else {
      history.replaceState(history.state, '', lessonUrl());
      returnToCourse();
    }
  }

  function restoreLocation() {
    const url = new URL(location.href);
    const route = lessonFromUrl(url);
    if (route) {
      const day = planDay(url.searchParams.get('day'));
      const task = day?.tasks.find(item => item.surah === route.surah && item.kind === url.searchParams.get('task'));
      if (task && (route.ayah < task.first || route.ayah > task.last)) route.ayah = task.first;
      if (counts[route.surah] && route.ayah > counts[route.surah]) route.ayah = 1;
      openLesson(task ? { ...route, task, day } : route, true);
    } else if (!lesson.hidden) returnToCourse();
  }

  window.addEventListener('popstate', restoreLocation);
  close.addEventListener('click', closeLesson);
  lesson.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !busy && !event.defaultPrevented) closeLesson();
  });

  complete.addEventListener('click', () => {
    const { surah, task, day } = selected;
    const date = new Date();
    const previousDays = progress.read().days.length;
    if (!progress.save(surah, date)) showTemporaryProgress();
    if (task && !assignments.save(day, task, date)) showTemporaryProgress();
    earnedPiece = progress.read().days.length > previousDays;
    render();
    announcement = `سجّلنا تدريبكِ على سورة ${surahName(surah)}.`;
    closeLesson();
  });

  window.addEventListener('storage', event => {
    if (event.storageArea === storage && (progress.affects(event.key) || assignments.affects(event.key))) render();
  });
  window.addEventListener('focus', render);
  render();

  return {
    restoreLocation,
    setAyah(ayah) {
      if (!lesson.hidden) history.replaceState(history.state, '', lessonUrl({ ...selected, ayah }));
    },
    setAyat(quran) {
      counts = quran.map(surah => surah.length - 1);
      view.setAyat(quran);
      if (selected) describeLesson();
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
