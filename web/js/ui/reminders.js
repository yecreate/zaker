// Reminders to study: the form, the list, my own ones in the settings, and how the website shows one that is due.
import { makeId } from '../core/id.js';
import { cleanLine } from '../core/chat.js';
import { MOST_OWN, nextTime, timeFrom } from '../core/reminders.js';
import { getLanguage, nameInText, t } from './i18n.js';
import { createSheet, make } from './sheet.js';

const locale = () => (getLanguage() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB');
const format = (time, options) => new Intl.DateTimeFormat(locale(), options).format(time);
const weekday = (day) => format(new Date(2027, 0, 3 + day), { weekday: 'long' }); // January 3, 2027 is a Sunday
const WEEK = [6, 0, 1, 2, 3, 4, 5]; // from Saturday

// Lists instead of the browser's own fields for a time, because the one in the Linux app has none.
export const REMINDER_FORM = `<form class="reminder" data-do="addReminder">
  <label><span data-i18n="reminderWhat"></span><input type="text" name="what" maxlength="60" dir="auto" autocomplete="off" data-i18n-placeholder="reminderHint" required></label>
  <div class="when"><select name="day" data-i18n-label="reminderDay"></select><select name="hour" data-i18n-label="reminderHour"></select><select name="minute" data-i18n-label="reminderMinute"></select></div>
  <button type="submit" class="soft" data-i18n="reminderAdd"></button></form>`;

/** The choices, in the language on the screen. What was chosen stays. */
export function fillReminderForm({ elements }) {
  if (elements.day.lang === getLanguage()) return;
  const fill = (select, usual, options) => {
    const chosen = select.value || usual;
    select.replaceChildren(...options.map(([value, text]) => make('option', text, { value })));
    select.value = chosen;
  };
  fill(elements.day, 'today', [['today', t('reminderToday')], ['tomorrow', t('reminderTomorrow')], ['daily', t('reminderDaily')],
    ...WEEK.map((day) => [String(day), t('reminderWeekly', { day: weekday(day) })])]);
  fill(elements.hour, '20', Array.from({ length: 24 }, (_, hour) => [String(hour), format(new Date(2027, 0, 1, hour), { hour: 'numeric', hour12: true })]));
  fill(elements.minute, '0', Array.from({ length: 12 }, (_, n) => [String(n * 5), String(n * 5).padStart(2, '0')]));
  elements.day.lang = getLanguage();
}
/** What someone filled in: { text, at, every }, or { problem } with the key of a text. */
export function readReminderForm({ elements }, now) {
  const text = cleanLine(elements.what.value, 60);
  if (!text) return { problem: 'reminderEmpty' };
  const time = timeFrom({ day: elements.day.value, hour: Number(elements.hour.value), minute: Number(elements.minute.value) }, now);
  return time ? { text, ...time } : { problem: 'reminderPast' };
}

/** Such as "Every Saturday 8:00 pm", or "Tomorrow 8:00 pm". next is the next time it comes. */
export function whenText({ every }, next, now = Date.now()) {
  const time = format(next, { hour: 'numeric', minute: '2-digit', hour12: true });
  const day = (at) => new Date(at).toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const name = every === 'day' ? t('reminderDaily')
    : every === 'week' ? t('reminderWeekly', { day: format(next, { weekday: 'long' }) })
      : day(next) === day(now) ? t('reminderToday')
        : day(next) === day(tomorrow) ? t('reminderTomorrow') : format(next, { weekday: 'long', day: 'numeric', month: 'long' });
  return `${name} \u2068${time}\u2069`;
}
/** One line of a list. about is what stands under it, and remove the button's attributes, or null. */
export function reminderRow({ text }, about, remove) {
  const item = make('li');
  const words = make('div');
  words.append(make('bdi', text), make('small', about));
  item.append(words);
  if (remove) item.append(make('button', t('reminderRemove'), { type: 'button', class: 'link danger', ...remove }));
  return item;
}
export const reminderText = ({ text, group }) => (group
  ? t('reminderGroupNow', { group: nameInText(group), text: nameInText(text) }) : t('reminderNow', { text: nameInText(text) }));

/* ---------- My own, in the settings ---------- */

const WHERE = { browser: 'reminderInBrowser', computer: 'reminderOnComputer', phone: 'reminderOnPhone' };
/** Chrome on phones has the question, but shows nothing afterwards. */
const canAsk = (where) => where === 'browser' && 'Notification' in globalThis && !/Android/.test(navigator.userAgent);

/** where: 'browser', 'computer' or 'phone'. onChange: the list is another one. */
export function createReminders({ place, store, where, onChange = () => {} }) {
  let list = [];
  const open = () => list.filter((one) => nextTime(one, Date.now()));
  const save = async (next) => {
    list = next;
    await store.set('reminders', { list });
    onChange();
  };
  const sheet = createSheet({
    name: 'reminders',
    place,
    content: `<p class="quiet" data-i18n="remindersWhy"></p><p data-slot="none" data-i18n="reminderNone"></p><ul class="reminders" data-slot="list"></ul>${REMINDER_FORM}
      <p class="quiet" data-i18n="${WHERE[where]}"></p><div data-slot="ask" hidden><button type="button" class="soft" data-do="allow" data-i18n="reminderAllow"></button></div>`,
    actions: {
      async addReminder(form) {
        const { problem, ...reminder } = readReminderForm(form, Date.now());
        if (problem) return [problem, {}, true];
        if (open().length >= MOST_OWN) return ['reminderMany', { count: MOST_OWN }, true];
        await save([...open(), { id: makeId(), ...reminder }]);
        form.elements.what.value = '';
        return ['reminderAdded'];
      },
      removeReminder: ({ dataset }) => save(list.filter(({ id }) => id !== dataset.reminder)),
      allow: async () => (await Notification.requestPermission() === 'granted' ? ['reminderAllowed'] : ['reminderRefused', {}, true]),
    },
    update() {
      fillReminderForm(sheet.find('form'));
      const now = Date.now();
      const shown = open().map((one) => [one, nextTime(one, now)]).sort(([, a], [, b]) => a - b);
      sheet.part('none').hidden = shown.length > 0;
      sheet.part('list').hidden = shown.length === 0;
      sheet.part('list').replaceChildren(...shown.map(([one, next]) => (
        reminderRow(one, whenText(one, next, now), { 'data-do': 'removeReminder', 'data-reminder': one.id }))));
      sheet.part('ask').hidden = !canAsk(where) || Notification.permission !== 'default';
    },
  });
  async function load() {
    ({ list } = await store.get('reminders') ?? { list: [] });
    if (sheet.shown) sheet.refresh();
    onChange();
  }
  return { load, open: sheet.open, about: () => (open().length ? t('reminderCount', { count: open().length }) : '') };
}

/* ---------- A reminder that is due, on the website ---------- */

/** A bar at the bottom of the page, and a message from the browser if that is allowed. */
export function createReminderBar({ onStart }) {
  const bar = make('div', '', { class: 'due', role: 'alert', hidden: true });
  const text = make('p');
  const start = make('button', '', { type: 'button', class: 'main' });
  const close = make('button', '', { type: 'button', class: 'link' });
  bar.append(text, start, close);
  document.body.append(bar);
  const hide = () => { bar.hidden = true; };
  close.addEventListener('click', hide);
  start.addEventListener('click', () => { hide(); onStart(); });
  return (reminder) => {
    const said = reminderText(reminder);
    text.textContent = said;
    start.textContent = t('reminderStart');
    close.textContent = t('reminderClose');
    bar.hidden = false;
    if (!document.hidden || !canAsk('browser') || Notification.permission !== 'granted') return;
    const message = new Notification('Zaker', { body: said, tag: reminder.id }); // the same tag, so several tabs show one
    message.addEventListener('click', () => { focus(); message.close(); });
  };
}
