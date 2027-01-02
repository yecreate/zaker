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
import { addWords, getLanguage, preferredLanguage, setCat, setLanguage, t } from './web/js/ui/i18n.js';
import { createAnimations, motionName } from './web/js/ui/animations.js';
import { createAround } from './web/js/ui/around.js';
import { listen } from './web/js/ui/input.js';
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
/** The bars of the phone around the page get the same colour, also when Zaker opens the next time. */
let painted = '';
function paint(theme) {
  setTheme(theme);
  const styles = getComputedStyle(document.documentElement);
  const about = { colour: styles.getPropertyValue('--bg').trim(), dark: styles.colorScheme === 'dark' };
  if (about.colour === painted) return;
  painted = about.colour;
  invoke('paint', about);
}
paint((await store.get('settings'))?.theme); // first, because nothing shows before it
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
    tom.rest(place !== 'focus' || makerOpen);
    stand.setShown(place === 'cat' && !makerOpen);
    rewards.look();
    if (section === 'help') report.open();
    if (section === 'closes') picker.open();
    cloud?.look(place, section);
  },
});
setCat(cat);

/* ---------- Tom ---------- */

const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
/** Something he only does when he is touched in the right way. */
const onMoment = (id) => rewards.moment(id);
const tom = createTom({ place: find('.tom'), head: find('.pet'), look: cat, reducedMotion, onMoment });
listen({ tom, area: find('[data-place="focus"]'), head: find('.pet') });

/* ---------- The cat maker ---------- */

const maker = createMaker({
  dialog: find('.maker'),
  reducedMotion,
  level: () => rewards.level,
  onOpen(open) {
    makerOpen = open;
    tom.rest(open || shell.place !== 'focus');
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
    tom.setLook(next);
    stand.setLook(next);
    shell.setCat(next);
  }
  cat = next;
  setCat(cat);
  setLanguage(getLanguage());
}

/* ---------- Timer ---------- */

const phone = createPhone({ invoke, openSetup: () => shell.go('settings', 'phone'), onChange: () => shell.refresh() });
let awake = false;
/** The screen stays on while someone waits to quit, because leaving Zaker cancels that. */
function stayAwake(on) {
  if (on === awake) return;
  awake = on;
  invoke('awake', { on });
}
const picker = createPicker({ root: find('.blocking'), store, invoke, session: () => focus.state().session });
const progress = createProgress({ store });
let busy;
const timer = createTimer({
  root: find('.timer'),
  numbers: find('.numbers'),
  demo: find('.demo'),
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
    shell.setFocusing(focusing);
    stand.setBusy(focusing);
    maker.setBusy(focusing);
    rewards?.setBusy(focusing);
    subjects?.setBusy(focusing);
  },
  onProgress(now) {
    progress.set(now);
    shell.setStreak(now.streak);
  },
  onOwn: () => shell.go('settings', 'focus'),
});
const subjects = createSubjects({ root: find('[data-timer="subject"]'), times: [...document.querySelectorAll('.times')], store });
find('.timer').prepend(find('.seat'));

/* ---------- Rewards ---------- */

createAround({ wall: find('.home > .wall'), seat: find('.seat') }).show({ prop: 'none', room: 'none' });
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
calm.addEventListener('change', () => {
  tom.setCalm(calm.checked);
  change({ calmTom: calm.checked });
});
const themes = createThemes({ root: find('[data-section="look"]'), onPick: (theme) => change({ theme }).then(load) });
const animations = createAnimations({ root: find('[data-section="motion"]'), onPick: (more) => change(more).then(load) });
const notesBox = find('[data-setting="notesBox"]');
notesBox.addEventListener('change', () => change({ notesBox: notesBox.checked }));
const notes = createNotesPlace({ root: find('[data-place="notes"]'), store });

// The phone asks where the file should go, which can take a while.
let saving = () => {};
window.fileSaved = (name) => saving(name);
setSaver((name, bytes) => new Promise((done, failed) => {
  saving = done;
  invoke('keep_file', { name, data: toText(bytes) }).catch(failed);
}), 'phone');

report = createReport({
  place: find('[data-section="help"]'), config: CLOUD, store, platform: 'android', more: () => invoke('report'), copy: (text) => invoke('copy', { text }),
  openPage: () => invoke('open_instagram'),
});

// The phone itself keeps the alarms, see Reminders.kt.
const reminders = createReminders({ place: find('[data-section="reminders"]'), store, where: 'phone', onChange: () => shell.refresh() });

let saved = DEFAULT_SETTINGS;
const capital = (word) => word[0].toUpperCase() + word.slice(1);
shell.about({
  focus: () => `${t(`preset${capital(saved.preset)}`)}, ${saved.focusMinutes}/${saved.breakMinutes}`,
  closes: () => t(`mode${capital(picker.mode)}`),
  look: () => themeName(saved.theme),
  motion: () => motionName(saved),
  reminders: () => reminders.about(),
  tom: () => (saved.calmTom ? t('calmOn') : ''),
  phone: () => t(phone.ready ? 'setupReady' : 'setupOpen'),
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
window.cameBack = () => {
  phone.load();
  readInvitation();
};
/** An invite link that opened the app. It waits until accounts are ready. */
async function readInvitation() {
  if (!cloud) return;
  const link = await invoke('invited');
  if (link) cloud.openInvite(link);
}
/** The back button: first out of an open window, then back to the timer. Says whether there was somewhere to go. */
window.goBack = () => {
  const open = [...document.querySelectorAll('dialog[open]')].at(-1);
  open?.querySelector('.maker-close, .sheet-close, [data-row="close"]').click();
  return Boolean(open) || shell.back();
};

async function load() {
  await loadCat();
  saved = await settings();
  ({ calmTom: calm.checked, notesBox: notesBox.checked } = saved);
  themes.show(saved.theme);
  animations.show(saved);
  paint(saved.theme);
  tom.setCalm(calm.checked);
  await Promise.all([check(), timer.load(), subjects.load(), picker.load(), phone.load(), reminders.load(), progress.load(), rewards.refresh()]);
  await notes.load();
  shell.refresh();
}
store.subscribe(load);
setLanguage((await settings()).language ?? preferredLanguage(navigator.languages));
shell.setCat(cat);
shell.start();
// Blocking has to work before anyone opens the list.
if (!await store.get('rules')) await store.set('rules', startingRules(await invoke('installed_apps', { pictures: false })));
await load();
reminders.open();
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
    platform: 'android', website: false, askOutside, share: (text, address) => invoke('share', { text: `${text}\n${address}` }),
    push: () => invoke('push'),
  });
  readInvitation();
}
