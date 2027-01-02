// Zaker's own window: the timer, the statistics, the cat maker and the settings. Tom's page
// keeps the time when this one is closed, and both agree through what is saved.
import { CLOUD } from './web/js/cloud/config.js';
import { TOM } from './web/js/core/cat-config.js';
import { createFocus } from './web/js/core/focus.js';
import { keepProblems } from './web/js/core/problems.js';
import { DEFAULT_SETTINGS } from './web/js/core/settings.js';
import { sameCat } from './web/js/core/draft.js';
import { createStore } from './web/js/core/store.js';
import { addWords, getLanguage, onLanguageChange, preferredLanguage, setCat, setLanguage, t } from './web/js/ui/i18n.js';
import { createAnimations, motionName } from './web/js/ui/animations.js';
import { createMaker } from './web/js/ui/maker.js';
import { toText } from './web/js/cloud/vault.js';
import { createNotesPlace } from './web/js/ui/notes-place.js';
import { createProgress } from './web/js/ui/progress.js';
import { createReminders } from './web/js/ui/reminders.js';
import { createReport } from './web/js/ui/report.js';
import { createRewards, wearing } from './web/js/ui/rewards.js';
import { setSaver } from './web/js/ui/save-file.js';
import { createShell } from './web/js/ui/shell.js';
import { createStand } from './web/js/ui/stand.js';
import { createSubjects } from './web/js/ui/subjects.js';
import { setTheme } from './web/js/ui/theme.js';
import { createThemes, themeName } from './web/js/ui/themes.js';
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
setTheme((await store.get('settings'))?.theme); // first, because nothing shows before it
const focus = createFocus({ store, saveClockEvery: MINUTE });
let cat = await store.get('cat') ?? TOM;
const settings = async () => await store.get('settings') ?? DEFAULT_SETTINGS;
const change = async (more) => store.set('settings', { ...await settings(), ...more });

/* ---------- The frame ---------- */

if (!CLOUD) for (const gone of document.querySelectorAll('[data-place="friends"], [data-section="account"]')) gone.remove();
// These come later, and the frame only calls them once everything is there.
let stand;
let rewards;
let report;
let cloud;
let makerOpen = false;
const shell = createShell({
  friends: Boolean(CLOUD),
  onLanguage: (language) => change({ language }),
  onPlace(place, section) {
    stand.setShown(place === 'cat' && !makerOpen);
    rewards.look();
    if (section === 'help') report.open();
    if (section === 'closes') picker.open();
    cloud?.look(place, section);
  },
});
setCat(cat);

/* ---------- The cat maker ---------- */

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const maker = createMaker({
  dialog: find('.maker'),
  reducedMotion,
  level: () => rewards.level,
  onOpen(open) {
    makerOpen = open;
    stand.setShown(!open && shell.place === 'cat');
  },
  async onSave(next) {
    await store.set('cat', next);
    await loadCat();
  },
});
stand = createStand({
  root: find('.stand'), look: cat, reducedMotion, onEdit: () => maker.open(cat), onMoment: (id) => rewards.moment(id),
});
async function loadCat() {
  const next = await store.get('cat') ?? TOM;
  if (!sameCat(cat, next)) {
    stand.setLook(next);
    shell.setCat(next);
  }
  cat = next;
  setCat(cat);
  setLanguage(getLanguage());
}

/* ---------- Timer ---------- */

const picker = createPicker({ root: find('.blocking'), store, invoke, session: () => focus.state().session });
const progress = createProgress({ store });
const move = createMove({ root: find('.move'), store, invoke, t, onDone: () => load() });
onLanguageChange(move.show);
let busy;
const timer = createTimer({
  root: find('.timer'),
  numbers: find('.numbers'),
  demo: find('.demo'),
  focus,
  store,
  onState({ session }) {
    const focusing = session?.kind === 'focus';
    picker.sessionChanged();
    if (focusing === busy) return;
    busy = focusing;
    shell.setFocusing(focusing);
    stand.setBusy(focusing);
    maker.setBusy(focusing);
    rewards?.setBusy(focusing);
    subjects?.setBusy(focusing);
    move.setBusy(focusing);
  },
  onProgress(now) {
    progress.set(now);
    shell.setStreak(now.streak);
  },
  onOwn: () => shell.go('settings', 'focus'),
});
const subjects = createSubjects({ root: find('[data-timer="subject"]'), times: [...document.querySelectorAll('.times')], store });

/* ---------- Rewards ---------- */

// Tom sits on real windows here, so there is no room around him.
rewards = createRewards({
  closet: find('.closet'),
  badges: find('.badges'),
  news: find('.news'),
  store,
  cat: () => cat,
  kinds: ['outfit'],
  onLevel(now) {
    shell.setLevel(now);
    stand.setLevel(now.level);
  },
  async onUse(kind, name, colour) {
    await store.set('cat', wearing(cat, name, colour));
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
  progress.load();
});

/* ---------- Settings ---------- */

const calm = find('[data-setting="calmTom"]');
calm.addEventListener('change', () => change({ calmTom: calm.checked }));
const themes = createThemes({ root: find('[data-section="look"]'), onPick: (theme) => change({ theme }).then(load) });
const animations = createAnimations({ root: find('[data-section="motion"]'), onPick: (more) => change(more).then(load) });
const notesBox = find('[data-setting="notesBox"]');
notesBox.addEventListener('change', () => change({ notesBox: notesBox.checked }));
const notes = createNotesPlace({ root: find('[data-place="notes"]'), store });

const autostart = find('[data-setting="autostart"]');
const showAutostart = async (on = null) => { autostart.checked = await invoke('autostart', { on }).catch(() => false); };
autostart.addEventListener('change', () => showAutostart(autostart.checked));
showAutostart();

setSaver((name, bytes) => invoke('keep_file', { name, data: toText(bytes) }), 'computer');

report = createReport({
  place: find('[data-section="help"]'), config: CLOUD, store, platform: navigator.userAgent.includes('Windows') ? 'windows' : 'linux', more: () => invoke('about'),
  openPage: () => invoke('open_instagram'),
});

const reminders = createReminders({ place: find('[data-section="reminders"]'), store, where: 'computer', onChange: () => shell.refresh() });

let saved = DEFAULT_SETTINGS;
const capital = (word) => word[0].toUpperCase() + word.slice(1);
shell.about({
  focus: () => `${t(`preset${capital(saved.preset)}`)}, ${saved.focusMinutes}/${saved.breakMinutes}`,
  closes: () => t(`mode${capital(picker.mode)}`),
  look: () => themeName(saved.theme),
  motion: () => motionName(saved),
  reminders: () => reminders.about(),
  tom: () => (saved.calmTom ? t('calmOn') : ''),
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
  saved = await settings();
  ({ calmTom: calm.checked, notesBox: notesBox.checked } = saved);
  themes.show(saved.theme);
  animations.show(saved);
  await Promise.all([check(), timer.load(), subjects.load(), picker.load(), reminders.load(), progress.load(), rewards.refresh()]);
  await notes.load();
  shell.refresh();
}
store.subscribe(load);
setLanguage((await settings()).language ?? preferredLanguage(navigator.languages));
shell.setCat(cat);
shell.start();
await load();
reminders.open();
keepTime();
document.documentElement.dataset.ready = '';

// Tom's page does the syncing, because it is always there. This one shows the account and the groups.
if (CLOUD) {
  const { addCloud, computer } = await import('./web/js/ui/cloud.js');
  cloud = await addCloud({
    config: CLOUD,
    store,
    focus,
    shell,
    friends: find('[data-place="friends"]'),
    notes: find('[data-place="notes"]'),
    account: find('[data-section="account"]'),
    cat: () => cat,
    onChange: load,
    platform: computer(), syncs: false, website: false,
    askOutside: (about) => invoke('google', about),
  });
}
