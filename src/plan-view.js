import { courseJuz } from './course.js';
import { plan, planDay, nextDay, unfinishedTask } from './plan.js';
import { number, dayLabel, surahName, taskLabels, ayat } from './arabic.js';

const find = id => document.getElementById(id);
const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;

export function createPlanView({ start, openSurah }) {
  const months = find('month-choice');
  const startButton = find('start-practice');
  const reviews = find('review-list');
  const library = find('library');
  let selected;
  let resume;
  let done;
  let counts = [];

  function selectDay(day, focus = true) {
    selected = day;
    months.value = day.month;
    renderDay();
    renderMonth();
    if (focus) {
      find('daily-title').focus({ preventScroll: true });
      window.scrollTo(0, 0);
    }
  }

  function startTask(task) {
    reviews.close();
    start({ task, day: selected });
  }

  function assignment(tasks) {
    const [first] = tasks;
    const { kind, surah } = first;
    const group = tasks.length > 1;
    const completed = tasks.filter(task => done.has(task.id)).length;
    const label = document.createElement('button');
    label.type = 'button';
    label.className = `assignment ${kind}`;
    const title = group ? `من ${surahName(surah)} إلى ${surahName(tasks.at(-1).surah)}` : `سورة ${surahName(surah)}`;
    const range = group ? `${number(completed)} من ${number(tasks.length)}` : ayat(first, counts[surah]);
    const complete = completed === tasks.length;
    const symbol = kind === 'memorize' ? 'book' : kind;
    label.classList.toggle('done', complete);
    label.innerHTML = `<span class="task-icon">${icon(complete ? 'check' : symbol)}</span>
      <span class="task-copy">
        <strong>${title}</strong>
        <span>${taskLabels[kind]} · <span class="range">${range}</span></span>
      </span>
      ${complete ? '<span class="sr-only">مكتمل</span>' : ''}
      ${icon('chevron')}`;
    if (group) label.setAttribute('aria-haspopup', 'dialog');
    label.addEventListener('click', () => {
      if (!group) return startTask(first);
      find('review-items').replaceChildren(...tasks.map(task => assignment([task])));
      reviews.showModal();
    });
    return label;
  }

  function renderDay() {
    find('day-label').textContent = dayLabel(selected);
    if (selected.rest) {
      find('daily-title').textContent = 'يوم راحة';
      find('assignments').textContent = 'لا حفظ جديد اليوم. استمتعي بوقتكِ يا خديجة.';
      startButton.querySelector('span').textContent = 'الوِرد التالي';
      return;
    }
    const pending = unfinishedTask(selected, done);
    const title = pending ? (selected === resume ? 'وِرد اليوم' : 'وِرد الحفظ') : 'أتممتِ الوِرد';
    find('daily-title').textContent = title;
    const rows = [];
    for (const kind of Object.keys(taskLabels)) {
      const tasks = selected.tasks.filter(task => task.kind === kind);
      if (tasks.length) rows.push(assignment(tasks));
    }
    find('assignments').replaceChildren(...rows);
    startButton.querySelector('span').textContent = pending ? `ابدئي ${taskLabels[pending.kind]}`
      : nextDay(selected, done) ? 'انتقلي لليوم التالي' : 'أعيدي التدريب';
  }

  startButton.addEventListener('click', () => {
    const pending = unfinishedTask(selected, done);
    if (pending) return startTask(pending);
    const next = nextDay(selected, done);
    if (next) selectDay(next);
    else if (selected.rest) selectDay(planDay(`${selected.month}-${selected.day + 1}`));
    else startTask(selected.tasks[0]);
  });

  function renderMonth() {
    const month = Number(months.value);
    const days = plan[month - 1];
    find('previous-month').disabled = month === 1;
    find('next-month').disabled = month === plan.length;
    const total = days.filter(day => !unfinishedTask(day, done)).length;
    find('month-progress').max = days.length;
    find('month-progress').value = total;
    find('month-count').textContent = `أنجزتِ ${number(total)} من ${number(days.length)} يومًا`;
    const cells = [];
    for (let value = 1; value <= days.at(-1).day; value++) {
      const day = planDay(`${month}-${value}`);
      const cell = document.createElement('button');
      cells.push(cell);
      cell.type = 'button';
      cell.className = 'day';
      cell.addEventListener('click', () => selectDay(day));
      if (day === selected) cell.setAttribute('aria-current', 'step');
      if (day.rest) {
        cell.classList.add('rest');
        cell.innerHTML = `<span class="day-number">${icon('moon')}</span>راحة`;
        cell.setAttribute('aria-label', `اليوم ${number(value)} راحة`);
        continue;
      }
      const { surah } = day.tasks[0];
      const complete = !unfinishedTask(day, done);
      const partial = !complete && day.tasks.some(task => done.has(task.id));
      const state = complete ? 'مكتمل' : partial ? 'بدأتِ فيه' : '';
      cell.setAttribute('aria-label', `اليوم ${number(value)}، سورة ${surahName(surah)}، ${ayat(day.tasks[0], counts[surah])} ${state}`);
      if (complete) cell.classList.add('done');
      if (partial) cell.classList.add('partial');
      cell.innerHTML = `<span class="day-number">${number(value)}${complete ? icon('check') : ''}</span>${surahName(surah)}`;
    }
    find('days').replaceChildren(...cells);
  }

  plan.forEach((_, index) => months.add(new Option(`الشهر ${number(index + 1)} من ${number(plan.length)}`, index + 1)));
  function changeMonth() {
    const days = plan[months.selectedIndex];
    const first = days.find(day => unfinishedTask(day, done)) ?? days[0];
    selectDay(resume.month === Number(months.value) ? resume : first, false);
  }
  months.addEventListener('change', changeMonth);
  for (const [button, delta] of [['previous-month', -1], ['next-month', 1]]) {
    find(button).addEventListener('click', () => {
      months.selectedIndex += delta;
      changeMonth();
    });
  }
  find('home-tab').addEventListener('click', () => selectDay(resume));
  find('plan-tab').addEventListener('click', () => {
    find('plan-title').focus({ preventScroll: true });
    find('learning-path').scrollIntoView();
  });
  const observer = new IntersectionObserver(([entry]) => {
    if (!entry.boundingClientRect.width) return;
    const atPlan = !entry.isIntersecting;
    for (const tab of ['home-tab', 'plan-tab']) {
      if (atPlan === (tab === 'plan-tab')) find(tab).setAttribute('aria-current', 'location');
      else find(tab).removeAttribute('aria-current');
    }
  });
  observer.observe(find('daily-title'));

  find('library-tab').addEventListener('click', () => {
    library.showModal();
    library.scrollTop = 0;
  });
  const choice = find('juz-choice');
  function showJuz() {
    const juz = courseJuz[choice.selectedIndex];
    const list = juz.lessons.map(surah => {
      const first = juz.start.surah === surah ? juz.start.ayah : 1;
      const last = (juz.end.surah === surah && juz.end.ayah) || counts[surah];
      const button = document.createElement('button');
      button.type = 'button';
      button.innerHTML = `سورة ${surahName(surah)}<span>${last ? ayat({ first, last }, counts[surah]) : ''}</span>${icon('chevron')}`;
      button.addEventListener('click', () => {
        library.close();
        openSurah(surah, first);
      });
      return button;
    });
    find('surah-list').replaceChildren(...list);
  }
  for (const juz of courseJuz) choice.add(new Option(`الجزء ${number(juz.number)}`, juz.number));
  choice.addEventListener('change', showJuz);
  showJuz();

  return {
    selectDay,
    update(progress) {
      const follow = !selected || selected === resume;
      done = progress.done;
      resume = progress.resume;
      selectDay(follow ? resume : selected, false);
      const now = new Date();
      find('date').textContent = now.toLocaleDateString('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    },
    setAyat(quran) {
      counts = quran.map(surah => surah.length - 1);
      renderDay();
      renderMonth();
      showJuz();
    },
    close() {
      reviews.close();
      library.close();
    },
  };
}
