// Zaker's own window: the timer, the statistics, the cat maker and the settings. Tom's page
// keeps the time when this one is closed, and both agree through what is saved.
import { CLOUD } from './web/js/cloud/config.js';
import { TOM } from './web/js/core/cat-config.js';
import { createFocus } from './web/js/core/focus.js';
import { keepProblems } from './web/js/core/problems.js';
import { DEFAULT_SETTINGS } from './web/js/core/settings.js';
import { createStore } from './web/js/core/store.js';
import { days } from './web/js/core/week.js';
import { addWords, getLanguage, onLanguageChange, plural, preferredLanguage, setCat, setLanguage, t } from './web/js/ui/i18n.js';
import { createMaker } from './web/js/ui/maker.js';
import { toText } from './web/js/cloud/vault.js';
import { createReport } from './web/js/ui/report.js';
import { createRewards } from './web/js/ui/rewards.js';
import { setSaver } from './web/js/ui/save-file.js';
import { createSubjects } from './web/js/ui/subjects.js';
import { createTimer } from './web/js/ui/timer.js';
import { createMove } from './move.js';
import { createPicker } from './picker.js';
import { invoke, openStorage } from './program.js';
import { WORDS } from './words.js';

const MINUTE = 60_000;
const find = (selector) => document.querySelector(selector);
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
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'),
  level: () => rewards.level,
  onOpen() {},
  async onSave(next) {
    await store.set('cat', next);
    await loadCat();
  },
});
async function loadCat() {
  cat = await store.get('cat') ?? TOM;
  setCat(cat);
  setLanguage(getLanguage());
}
find('[data-open="maker"]').addEventListener('click', () => maker.open(cat));

/* ---------- Rewards ---------- */

// Tom sits on real windows here, so there is no room around him.
const rewards = createRewards({
  card: find('.rewards'),
  dialog: find('.all-rewards'),
  news: find('.news'),
  store,
  cat: () => cat,
  kinds: ['outfit'],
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

const picker = createPicker({ root: find('.blocking'), store, invoke, session: () => focus.state().session });
const subjects = createSubjects({ root: find('.subjects'), store });
const move = createMove({ root: find('.move'), store, invoke, t, onDone: () => load() });
onLanguageChange(move.show);
let busy;
const timer = createTimer({
  root: find('.timer'),
  focus,
  store,
  onState({ session }) {
    const focusing = session?.kind === 'focus';
    picker.sessionChanged();
    if (focusing === busy) return;
    busy = focusing;
    find('[data-open="maker"]').disabled = focusing;
    find('[data-open="note"]').hidden = !focusing;
    maker.setBusy(focusing);
    rewards.setBusy(focusing);
    subjects.setBusy(focusing);
    move.setBusy(focusing);
  },
});

/* ---------- Settings ---------- */

const calm = find('[data-setting="calmTom"]');
calm.addEventListener('change', () => change({ calmTom: calm.checked }));
const notesBox = find('[data-setting="notesBox"]');
notesBox.addEventListener('change', () => change({ notesBox: notesBox.checked }));

const autostart = find('[data-setting="autostart"]');
const showAutostart = async (on = null) => { autostart.checked = await invoke('autostart', { on }).catch(() => false); };
autostart.addEventListener('change', () => showAutostart(autostart.checked));
showAutostart();

setSaver((name, bytes) => invoke('keep_file', { name, data: toText(bytes) }), 'computer');

createReport({
  place: find('.extras'), config: CLOUD, store, platform: navigator.userAgent.includes('Windows') ? 'windows' : 'linux', more: () => invoke('about'),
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
  if (document.hidden) return;
  check();
  keepTime();
});

async function load() {
  await loadCat();
  ({ calmTom: calm.checked, notesBox: notesBox.checked } = await settings());
  await Promise.all([check(), timer.load(), subjects.load(), picker.load(), showStatistics(), rewards.refresh()]);
}
store.subscribe(load);
setLanguage((await settings()).language ?? preferredLanguage(navigator.languages));
await load();
keepTime();
document.documentElement.dataset.ready = '';

// Tom's page does the syncing, because it is always there. This one shows the account and the groups.
if (CLOUD) {
  const { addCloud, computer } = await import('./web/js/ui/cloud.js');
  await addCloud({
    config: CLOUD, store, focus, place: find('.extras'), onChange: load, platform: computer(), syncs: false, website: false,
    askOutside: (about) => invoke('google', about),
  });
}
