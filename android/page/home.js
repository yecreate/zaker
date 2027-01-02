// Zaker's own screen: Tom, the timer, the statistics, the cat maker and the settings. The app
// around it keeps the time while this is closed, and both agree through what is saved.
import { CLOUD } from './web/js/cloud/config.js';
import { TOM } from './web/js/core/cat-config.js';
import { createFocus } from './web/js/core/focus.js';
import { keepProblems } from './web/js/core/problems.js';
import { breakFor } from './web/js/core/rounds.js';
import { DEFAULT_SETTINGS } from './web/js/core/settings.js';
import { createStore } from './web/js/core/store.js';
import { sameCat } from './web/js/core/draft.js';
import { days } from './web/js/core/week.js';
import { addWords, getLanguage, onLanguageChange, plural, preferredLanguage, setCat, setLanguage, t } from './web/js/ui/i18n.js';
import { listen } from './web/js/ui/input.js';
import { createMaker } from './web/js/ui/maker.js';
import { toText } from './web/js/cloud/vault.js';
import { createReport } from './web/js/ui/report.js';
import { createRewards } from './web/js/ui/rewards.js';
import { setSaver } from './web/js/ui/save-file.js';
import { createSubjects } from './web/js/ui/subjects.js';
import { createTimer } from './web/js/ui/timer.js';
import { createTom } from './web/js/ui/tom.js';
import { WORDS as DESKTOP_WORDS } from './desktop-words.js';
import { createPhone } from './phone.js';
import { createPicker } from './picker.js';
import { invoke, openStorage } from './program.js';
import { startingRules } from './rules.js';
import { WORDS } from './words.js';

const MINUTE = 60_000;
const find = (selector) => document.querySelector(selector);
addWords(DESKTOP_WORDS);
addWords(WORDS);
const store = createStore(await openStorage());
keepProblems({ store, page: 'home' });
const focus = createFocus({ store, saveClockEvery: MINUTE });
let cat = await store.get('cat') ?? TOM;
const settings = async () => await store.get('settings') ?? DEFAULT_SETTINGS;
const change = async (more) => store.set('settings', { ...await settings(), ...more });

/* ---------- Language ---------- */

const languages = document.querySelectorAll('[data-lang]');
onLanguageChange((code) => {
  for (const button of languages) button.setAttribute('aria-pressed', String(button.dataset.lang === code));
});
for (const button of languages) {
  button.addEventListener('click', () => {
    setLanguage(button.dataset.lang);
    change({ language: getLanguage() });
  });
}
setCat(cat);

/* ---------- Tom ---------- */

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
/** Something he only does when he is touched in the right way. */
const onMoment = (id) => { if (focus.state().session?.kind !== 'focus') store.add('earned', { id, at: Date.now() }); };
const tom = createTom({ place: find('.tom'), head: find('.pet'), look: cat, reducedMotion, onMoment });
listen({ tom, area: find('.scene'), head: find('.pet') });

/* ---------- Statistics ---------- */

function length(time) {
  const all = Math.round(time / MINUTE);
  const [hours, minutes] = [Math.floor(all / 60), all % 60];
  return hours ? t('focusTime', { hours, minutes }) : t('focusMinutes', { minutes });
}
const stat = (name) => find(`[data-stat="${name}"]`);
async function showStatistics() {
  const week = days(await store.list('history'), Date.now());
  const today = week.at(-1);
  const sum = (key) => week.reduce((total, day) => total + day[key], 0);
  stat('today').textContent = length(today.time);
  stat('todayCount').textContent = plural('sessions', today.sessions);
  stat('week').textContent = length(sum('time'));
  stat('weekCount').textContent = plural('sessions', sum('sessions'));
  const most = Math.max(60 * MINUTE, ...week.map(({ time }) => time));
  const name = new Intl.DateTimeFormat(getLanguage() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'short', timeZone: 'UTC' });
  stat('days').replaceChildren(...week.map(({ day, time }) => {
    const item = document.createElement('li');
    const height = Math.max(3, Math.round((92 * time) / most));
    item.innerHTML = `<svg viewBox="0 0 30 96" preserveAspectRatio="none" aria-hidden="true"><rect class="${
      time ? '' : 'empty'}" x="3" width="24" y="${96 - height}" height="${height}" rx="3"/></svg><span></span>`;
    item.querySelector('span').textContent = name.format(new Date(day));
    item.title = length(time);
    return item;
  }));
}
onLanguageChange(showStatistics);

/* ---------- The cat maker ---------- */

const maker = createMaker({
  dialog: find('.maker'),
  reducedMotion,
  level: () => rewards.level,
  onOpen: (open) => tom.rest(open),
  async onSave(next) {
    await store.set('cat', next);
    await loadCat();
  },
});
async function loadCat() {
  const next = await store.get('cat') ?? TOM;
  if (!sameCat(cat, next)) tom.setLook(next);
  cat = next;
  setCat(cat);
  setLanguage(getLanguage());
}
find('[data-open="maker"]').addEventListener('click', () => maker.open(cat));

/* ---------- Rewards ---------- */

const rewards = createRewards({
  card: find('.rewards'),
  dialog: find('.all-rewards'),
  news: find('.news'),
  store,
  cat: () => cat,
  kinds: ['outfit'],
  onOpen: (open) => tom.rest(open),
  async onUse(kind, name, colour) {
    await store.set('cat', { ...cat, accessory: name, colours: { ...cat.colours, accessory: colour } });
    await loadCat();
  },
});
let running = null;
focus.onChange(async ({ session }) => {
  const ended = running?.id !== session?.id ? running : null;
  running = session;
  if (ended?.kind !== 'focus') return;
  await null; // it is being saved right now
  rewards.refresh(ended.id);
  subjects.load();
});

/* ---------- Timer ---------- */

const phone = createPhone({ invoke });
let awake = false;
/** The screen stays on while someone waits to quit, because leaving Zaker cancels that. */
function stayAwake(on) {
  if (on === awake) return;
  awake = on;
  invoke('awake', { on });
}
const picker = createPicker({ root: find('.blocking'), store, invoke, session: () => focus.state().session });
const subjects = createSubjects({ root: find('.subjects'), store });
let busy;
const timer = createTimer({
  root: find('.timer'),
  focus,
  store,
  onState({ session, quit }, time) {
    const focusing = session?.kind === 'focus';
    tom.setTime(time);
    tom.setSession(focusing);
    tom.setBreak(breakFor(session, Date.now()));
    stayAwake(Boolean(quit));
    picker.sessionChanged();
    if (focusing === busy) return;
    busy = focusing;
    find('[data-open="maker"]').disabled = focusing;
    find('[data-open="note"]').hidden = !focusing;
    maker.setBusy(focusing);
    rewards.setBusy(focusing);
    subjects.setBusy(focusing);
  },
});

/* ---------- Settings ---------- */

const calm = find('[data-setting="calmTom"]');
calm.addEventListener('change', () => {
  tom.setCalm(calm.checked);
  change({ calmTom: calm.checked });
});
const notesBox = find('[data-setting="notesBox"]');
notesBox.addEventListener('change', () => change({ notesBox: notesBox.checked }));

// The phone asks where the file should go, which can take a while.
let saving = () => {};
window.fileSaved = (name) => saving(name);
setSaver((name, bytes) => new Promise((done, failed) => {
  saving = done;
  invoke('keep_file', { name, data: toText(bytes) }).catch(failed);
}), 'phone');

createReport({
  place: find('.extras'), config: CLOUD, store, platform: 'android', more: () => invoke('report'), copy: (text) => invoke('copy', { text }),
  openPage: () => invoke('open_instagram'),
});

/* ---------- Keeping time ---------- */

const check = () => focus.check().catch(() => {});
let beat = 0;
/** Twice a second, and more often while quitting so the bar moves smoothly. */
function keepTime() {
  clearTimeout(beat);
  if (document.hidden) return;
  beat = setTimeout(async () => {
    await check();
    keepTime();
  }, focus.state().quit?.stage === 'hold' ? 80 : 500);
}
find('[data-timer="hold"]').addEventListener('pointerdown', keepTime);
find('[data-timer="hold"]').addEventListener('keydown', keepTime);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    focus.cancelQuit(); // like leaving the website
    return;
  }
  check();
  keepTime();
});

// The app calls these.
window.cameBack = () => phone.load();
/** The back button: first out of an open window. Says whether there was something to close. */
window.goBack = () => {
  const open = [...document.querySelectorAll('dialog[open]')].at(-1);
  open?.querySelector('.maker-close, .sheet-close').click();
  return Boolean(open);
};

async function load() {
  await loadCat();
  ({ calmTom: calm.checked, notesBox: notesBox.checked } = await settings());
  tom.setCalm(calm.checked);
  await Promise.all([check(), timer.load(), subjects.load(), picker.load(), phone.load(), showStatistics(), rewards.refresh()]);
}
store.subscribe(load);
setLanguage((await settings()).language ?? preferredLanguage(navigator.languages));
// Blocking has to work before anyone opens the list.
if (!await store.get('rules')) await store.set('rules', startingRules(await invoke('installed_apps', { pictures: false })));
await load();
keepTime();
document.documentElement.dataset.ready = '';

// Tom's page syncs too while this one is closed. Only one of them does it at a time.
if (CLOUD) {
  const { addCloud } = await import('./web/js/ui/cloud.js');
  /** The phone's own list of accounts. The answer comes later, so the app can go on saving. */
  const askOutside = (about) => new Promise((done, failed) => {
    window.googleAnswered = (token, problem) => (token ? done(token) : failed(new Error(problem)));
    invoke('google', about).catch(failed);
  });
  await addCloud({
    config: CLOUD, store, focus, place: find('.extras'), onChange: load, platform: 'android', website: false, askOutside,
  });
}
