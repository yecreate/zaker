import { CLOUD } from './cloud/config.js';
import { isBlocked } from './core/blocker.js';
import { createFocus } from './core/focus.js';
import { keepProblems } from './core/problems.js';
import { createReminding } from './core/reminders.js';
import { breakFor } from './core/rounds.js';
import { DEFAULT_SETTINGS } from './core/settings.js';
import { createStore } from './core/store.js';
import { TOM } from './core/cat-config.js';
import { sameCat } from './core/draft.js';
import { createAnimations, motionName } from './ui/animations.js';
import { createAround } from './ui/around.js';
import { createBlocking } from './ui/blocking.js';
import { createDesktop } from './ui/desktop.js';
import { getLanguage, preferredLanguage, setCat, setLanguage, t } from './ui/i18n.js';
import { listen } from './ui/input.js';
import { createMaker } from './ui/maker.js';
import { createWebNote } from './ui/note-field.js';
import { createNotesPlace } from './ui/notes-place.js';
import { createProgress } from './ui/progress.js';
import { createReminderBar, createReminders } from './ui/reminders.js';
import { createReport } from './ui/report.js';
import { createRewards, wearing } from './ui/rewards.js';
import { createShell } from './ui/shell.js';
import { createSound } from './ui/sound.js';
import { createStand } from './ui/stand.js';
import { createSubjects } from './ui/subjects.js';
import { createThemes, themeName } from './ui/themes.js';
import { createTimer } from './ui/timer.js';
import { createTom } from './ui/tom.js';

const find = (selector) => document.querySelector(selector);
const store = createStore();
keepProblems({ store, page: 'page' });
const focus = createFocus({ store });
let cat = await store.get('cat') ?? TOM;
const settings = await store.get('settings') ?? DEFAULT_SETTINGS;

const change = async (more) => store.set('settings', { ...await store.get('settings') ?? DEFAULT_SETTINGS, ...more });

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
    cloud?.look(place, section);
  },
});
setCat(cat);

/* ---------- Tom and his desktop ---------- */

const head = find('.pet');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const sound = createSound();
const tom = createTom({
  place: find('.tom'), head, look: cat, reducedMotion, onPurr: (strength) => sound.setPurr(strength), onMoment: (name) => rewards.moment(name),
});
listen({ tom, area: find('[data-place="focus"]'), head });

const desktop = createDesktop({ dock: find('.dock'), windows: find('.windows'), onChange: enforce });
const blocking = createBlocking({
  root: find('.blocking'), store, session: () => focus.state().session, onChange: enforce,
});

/** Tom deals with one unwanted window at a time, the oldest first. */
let watched = 0;
function enforce() {
  const { session } = focus.state();
  const unwanted = desktop.open().find(({ app }) => isBlocked(app.item, blocking.rules(), session));
  const open = desktop.open().length;
  // On a phone the dock is far below him, and he is what people want to see.
  if (open > watched && !shell.wide.matches) scrollTo({ top: 0, behavior: reducedMotion.matches ? 'auto' : 'smooth' });
  watched = open;
  tom.setDistraction(unwanted && {
    button: unwanted.button,
    onTap() {
      desktop.close(unwanted.app.name);
      focus.stepIn();
      timer.say('tomClosed', { app: t(unwanted.app.name) });
    },
  });
}

/* ---------- The cat maker ---------- */

/** Show another cat, with his name and he or she in every text. */
function useCat(next) {
  if (sameCat(cat, next)) return;
  cat = next;
  tom.setLook(cat);
  stand.setLook(cat);
  setCat(cat);
  shell.setCat(cat);
  setLanguage(getLanguage());
}
const loadCat = async () => useCat(await store.get('cat') ?? TOM);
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
    useCat(next);
  },
});
stand = createStand({ root: find('.stand'), look: cat, reducedMotion, onEdit: () => maker.open(cat), onMoment: (name) => rewards.moment(name) });
function makerDuring(focusing) {
  stand.setBusy(focusing);
  maker.setBusy(focusing);
}

/* ---------- Timer ---------- */

const progress = createProgress({ store });
const timer = createTimer({
  root: find('.timer'),
  numbers: find('.numbers'),
  demo: find('.demo'),
  focus,
  store,
  onState({ session }, time) {
    const focusing = session?.kind === 'focus';
    tom.setTime(time);
    tom.setSession(focusing);
    makerDuring(focusing);
    rewards?.setBusy(focusing);
    sound.setSession(session);
    subjects?.setBusy(focusing);
    shell.setFocusing(focusing);
    tom.setBreak(breakFor(session, Date.now()));
    blocking.sessionChanged();
    enforce();
  },
  onProgress(now) {
    progress.set(now);
    shell.setStreak(now.streak);
  },
  onOwn: () => shell.go('settings', 'focus'),
});
const subjects = createSubjects({ root: find('[data-timer="subject"]'), times: [find('.times')], store });

/** On the notes he has room for the windows beside him. Where there is less, he sits on the timer. */
function takeSeat() {
  const edge = find(shell.wide.matches ? '.notes' : '.timer');
  edge.prepend(find('.seat'));
  find(shell.wide.matches ? '.desk' : '.timer').append(find('.windows'));
}
takeSeat();
shell.wide.addEventListener('change', takeSeat);

/* ---------- Rewards ---------- */

const around = createAround({ wall: find('.home > .wall'), seat: find('.seat') });
rewards = createRewards({
  closet: find('.closet'),
  badges: find('.badges'),
  news: find('.news'),
  store,
  cat: () => cat,
  onLevel(now) {
    shell.setLevel(now);
    stand.setLevel(now.level);
  },
  onShow(now) {
    around.show(now);
    stand.around.show(now);
  },
  async onUse(kind, name, colour) {
    if (kind !== 'outfit') return;
    const next = wearing(cat, name, colour);
    await store.set('cat', next);
    useCat(next);
  },
});

/** A focus session that is over may have earned something, whichever tab ended it. */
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

for (const button of document.querySelectorAll('[data-show]')) {
  button.addEventListener('click', () => {
    shell.go('focus');
    tom.show(button.dataset.show);
  });
}

/* ---------- Settings ---------- */

const sounds = document.querySelectorAll('[data-sound]');
const valueOf = (input) => (input.type === 'checkbox' ? input.checked : input.value);
for (const input of sounds) {
  input.addEventListener('change', async () => {
    const more = { [input.dataset.sound]: valueOf(input) };
    sound.setWants({ ...await store.get('settings') ?? DEFAULT_SETTINGS, ...more });
    if (valueOf(input)) sound.try(input.type === 'checkbox' ? input.dataset.sound : input.value);
    await change(more);
    await loadSettings();
  });
}
const calm = find('[data-setting="calmTom"]');
calm.addEventListener('change', async () => {
  await change({ calmTom: calm.checked });
  await loadSettings();
});
const themes = createThemes({ root: find('[data-section="look"]'), onPick: (theme) => change({ theme }).then(loadSettings) });
const animations = createAnimations({ root: find('[data-section="motion"]'), onPick: (more) => change(more).then(loadSettings) });
let saved = DEFAULT_SETTINGS;
async function loadSettings() {
  saved = await store.get('settings') ?? DEFAULT_SETTINGS;
  for (const input of sounds) input[input.type === 'checkbox' ? 'checked' : 'value'] = saved[input.dataset.sound];
  sound.setWants(saved);
  themes.show(saved.theme);
  animations.show(saved);
  calm.checked = saved.calmTom;
  tom.setCalm(calm.checked);
  shell.refresh();
}
const reminders = createReminders({ place: find('[data-section="reminders"]'), store, where: 'browser', onChange: () => shell.refresh() });
createReminding({ store, onDue: createReminderBar({ onStart: () => shell.go('focus') }), busy: () => focus.state().session?.kind === 'focus' });
const capital = (word) => word[0].toUpperCase() + word.slice(1);
shell.about({
  focus: () => `${t(`preset${capital(saved.preset)}`)}, ${saved.focusMinutes}/${saved.breakMinutes}`,
  closes: () => t(`mode${capital(blocking.rules().mode)}`),
  look: () => themeName(saved.theme),
  motion: () => motionName(saved),
  tom: () => (saved.calmTom ? t('calmOn') : ''),
  reminders: () => reminders.about(),
  sounds: () => t(`ambience${capital(saved.ambience)}`),
});

const notes = createNotesPlace({ root: find('[data-place="notes"]'), store });
const note = createWebNote({ text: find('.notes textarea'), store });

report = createReport({ place: find('[data-section="help"]'), config: CLOUD, store, platform: 'web' });

/* ---------- Keeping time ---------- */

const check = () => focus.check().catch(() => {});
let beat = 0;
/** Twice a second, and more often while quitting so the bar moves smoothly. */
function keepTime() {
  clearTimeout(beat);
  beat = setTimeout(async () => {
    await check();
    keepTime();
  }, focus.state().quit?.stage === 'hold' ? 80 : 500);
}
find('[data-timer="hold"]').addEventListener('pointerdown', keepTime);
find('[data-timer="hold"]').addEventListener('keydown', keepTime);

const reload = () => Promise.all([check(), timer.load(), subjects.load(), blocking.load(), loadSettings(), note.load(), notes.load(), reminders.load(), progress.load(), loadCat().then(() => rewards.refresh())]);
store.subscribe(reload);
document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });

// Leaving the page cancels quitting. The browser may keep the page and bring it
// back exactly as it was, so this is done on the way out and again on the way in.
window.addEventListener('pagehide', () => focus.cancelQuit());
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  focus.cancelQuit();
  reload();
});

setLanguage(settings.language ?? preferredLanguage(navigator.languages));
shell.setCat(cat);
shell.start();
await reload();
reminders.open();
keepTime();
document.documentElement.dataset.ready = '';

/* ---------- Accounts and groups ---------- */

// Last, and only if there is a project for them, so the page never waits for it.
if (CLOUD) {
  const { addCloud } = await import('./ui/cloud.js');
  cloud = await addCloud({
    config: CLOUD, store, focus, shell, friends: find('[data-place="friends"]'), notes: find('[data-place="notes"]'), account: find('[data-section="account"]'), cat: () => cat, onChange: reload,
  });
}
