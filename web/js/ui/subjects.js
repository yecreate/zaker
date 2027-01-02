// What is being studied: a short list of subjects or tasks with the rounds each needs, and
// the focus time of every subject. Nothing is counted here, see core/tasks.js and core/rounds.js.
import { subjectTimes } from '../core/rounds.js';
import { MOST_ROUNDS } from '../core/streak.js';
import { addTask, chooseTask, NO_TASKS, openTasks, removeTask, roundsDone } from '../core/tasks.js';
import { nameInText, onLanguageChange, t, translate } from './i18n.js';

const MINUTE = 60_000;
const MOST_SHOWN = 8;
const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7 17 17M17 7 7 17"/></svg>';
const CARD = `<h2 id="subjects-title" data-i18n="subjects"></h2>
  <ul class="tasks"></ul>
  <form class="add-task">
    <input type="text" name="subject" maxlength="40" dir="auto" autocomplete="off" data-i18n-label="subjectName" data-i18n-placeholder="subjectName">
    <input type="number" name="rounds" class="num" inputmode="numeric" min="1" max="${MOST_ROUNDS}" value="4" data-i18n-label="subjectRounds">
    <button type="submit" data-i18n="subjectAdd"></button>
  </form>
  <p class="note" data-subjects="later" data-i18n="subjectLater" hidden></p>
  <details class="times" hidden><summary data-i18n="subjectTimes"></summary><p class="note" data-i18n="subjectWeek"></p><ol></ol></details>`;

export function createSubjects({ root, store, newId = () => crypto.randomUUID(), now = Date.now }) {
  root.innerHTML = CARD;
  translate(root);
  const list = root.querySelector('.tasks');
  const form = root.querySelector('form');
  const times = root.querySelector('.times');
  let busy = false; // during focus
  let tasks = NO_TASKS;
  let history = [];

  const make = (tag, text = '') => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };
  function length(time) {
    const all = Math.round(time / MINUTE);
    const [hours, minutes] = [Math.floor(all / 60), all % 60];
    return hours ? t('timeHours', { hours, minutes }) : t('timeMinutes', { minutes });
  }

  async function save(change) {
    tasks = change(await store.get('tasks') ?? NO_TASKS);
    await store.set('tasks', tasks);
    await load();
  }

  function row(task) {
    const item = document.createElement('li');
    const label = document.createElement('label');
    const radio = Object.assign(document.createElement('input'), {
      type: 'radio', name: 'task', value: task?.id ?? '', checked: tasks.current === (task?.id ?? null), disabled: busy,
    });
    const name = document.createElement('bdi');
    name.textContent = task?.name ?? t('subjectNone');
    label.append(radio, name);
    item.append(label);
    if (!task) return item;
    const done = roundsDone(task, history);
    const count = make('span', t('subjectDone', { count: done, rounds: task.rounds }));
    count.className = 'count';
    item.classList.toggle('done', done >= task.rounds);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'remove';
    remove.disabled = busy;
    remove.innerHTML = CLOSE;
    remove.setAttribute('aria-label', t('subjectRemove', { name: nameInText(task.name) }));
    remove.addEventListener('click', () => {
      save((old) => removeTask(old, task.id, now()));
      form.elements.subject.focus({ preventScroll: true });
    });
    item.append(count, remove);
    return item;
  }

  function show() {
    const held = list.contains(document.activeElement) ? document.activeElement.value : undefined;
    const open = openTasks(tasks);
    list.hidden = open.length === 0;
    list.replaceChildren(...[...open, undefined].map(row));
    if (held !== undefined) [...list.querySelectorAll('input')].find(({ value }) => value === held)?.focus();
    for (const field of form.elements) field.disabled = busy;
    root.querySelector('[data-subjects="later"]').hidden = !busy || open.length === 0;

    const all = subjectTimes(history, now());
    times.hidden = !all.some(({ subject }) => subject);
    const most = Math.max(1, ...all.map(({ week }) => week));
    times.querySelector('ol').replaceChildren(...all.slice(0, MOST_SHOWN).map(({ subject, week, total }) => {
      const item = document.createElement('li');
      const name = document.createElement('bdi');
      name.textContent = subject || t('subjectOther');
      const bar = document.createElement('i');
      bar.append(document.createElement('b'));
      bar.firstElementChild.style.transform = `scaleX(${(week / most).toFixed(3)})`;
      item.append(name, make('span', length(week)), bar, make('small', t('subjectTotal', { time: length(total) })));
      return item;
    }));
  }

  async function load() {
    [tasks = NO_TASKS, history] = await Promise.all([store.get('tasks'), store.list('history')]);
    show();
  }

  list.addEventListener('change', ({ target }) => {
    if (target.name === 'task') save((old) => chooseTask(old, target.value || null));
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const { subject, rounds } = form.elements;
    const about = { id: newId(), name: subject.value, rounds: Math.round(Number(rounds.value)) || 1, now: now() };
    subject.value = '';
    save((old) => addTask(old, about));
  });
  onLanguageChange(show);

  return {
    load,
    /** What a round is for can't change halfway. */
    setBusy(value) {
      if (busy === value) return;
      busy = value;
      show();
    },
  };
}
