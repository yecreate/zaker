import { CLOUD } from './cloud/config.js';
import { isBlocked } from './core/blocker.js';
import { createFocus } from './core/focus.js';
import { keepProblems } from './core/problems.js';
import { breakFor } from './core/rounds.js';
import { DEFAULT_SETTINGS } from './core/settings.js';
import { createStore } from './core/store.js';
import { TOM } from './core/cat-config.js';
import { sameCat } from './core/draft.js';
import { createAround } from './ui/around.js';
import { createBlocking } from './ui/blocking.js';
import { createDesktop } from './ui/desktop.js';
import { getLanguage, onLanguageChange, preferredLanguage, setCat, setLanguage, t } from './ui/i18n.js';
import { listen } from './ui/input.js';
import { createMaker } from './ui/maker.js';
import { createWebNote } from './ui/note-field.js';
import { createReport } from './ui/report.js';
import { createRewards } from './ui/rewards.js';
import { createSound } from './ui/sound.js';
import { createSubjects } from './ui/subjects.js';
import { createTimer } from './ui/timer.js';
import { createTom } from './ui/tom.js';

const find = (selector) => document.querySelector(selector);
const store = createStore();
keepProblems({ store, page: 'page' });
const focus = createFocus({ store });
let cat = await store.get('cat') ?? TOM;
const settings = await store.get('settings') ?? DEFAULT_SETTINGS;

/* ---------- Language ---------- */

const languages = document.querySelectorAll('[data-lang]');
onLanguageChange((code) => {
  for (const button of languages) button.setAttribute('aria-pressed', String(button.dataset.lang === code));
});
for (const button of languages) {
  button.addEventListener('click', async () => {
    setLanguage(button.dataset.lang);
    await store.set('settings', { ...(await store.get('settings') ?? DEFAULT_SETTINGS), language: getLanguage() });
  });
}
setCat(cat);

/* ---------- Tom and his desktop ---------- */

const head = find('.pet');
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const sound = createSound();
const tom = createTom({
  place: find('.tom'), head, look: cat, reducedMotion, onPurr: (strength) => sound.setPurr(strength), onMoment: (name) => rewards.moment(name),
});
listen({ tom, area: find('.scene'), head });

const desktop = createDesktop({ dock: find('.dock'), windows: find('.scene'), onChange: enforce });
const blocking = createBlocking({
  root: find('.blocking'), store, session: () => focus.state().session, onChange: enforce,
});

/** Tom deals with one unwanted window at a time, the oldest first. */
function enforce() {
  const { session } = focus.state();
  const unwanted = desktop.open().find(({ app }) => isBlocked(app.item, blocking.rules(), session));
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
  setCat(cat);
  setLanguage(getLanguage());
}
const loadCat = async () => useCat(await store.get('cat') ?? TOM);
const maker = createMaker({
  dialog: find('.maker'),
  reducedMotion,
  level: () => rewards.level,
  onOpen: (open) => tom.rest(open),
  async onSave(next) {
    await store.set('cat', next);
    useCat(next);
  },
});
const openMaker = find('[data-open="maker"]');
openMaker.addEventListener('click', () => maker.open(cat));
function makerDuring(focusing) {
  openMaker.disabled = focusing;
  find('[data-open="note"]').hidden = !focusing;
  maker.setBusy(focusing);
}

/* ---------- Rewards ---------- */

const around = createAround({ scene: find('.scene'), edge: find('.notes') });
const rewards = createRewards({
  card: find('.rewards'),
  dialog: find('.all-rewards'),
  news: find('.news'),
  store,
  cat: () => cat,
  onOpen: (open) => tom.rest(open),
  onShow: (now) => around.show(now),
  async onUse(kind, name, colour) {
    if (kind !== 'outfit') return;
    const next = { ...cat, accessory: name, colours: { ...cat.colours, accessory: colour } };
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
});

/* ---------- Timer ---------- */

const subjects = createSubjects({ root: find('.subjects'), store });
const timer = createTimer({
  root: find('.timer'),
  focus,
  store,
  onState({ session }, time) {
    tom.setTime(time);
    tom.setSession(session?.kind === 'focus');
    makerDuring(session?.kind === 'focus');
    rewards.setBusy(session?.kind === 'focus');
    sound.setSession(session);
    subjects.setBusy(session?.kind === 'focus');
    tom.setBreak(breakFor(session, Date.now()));
    blocking.sessionChanged();
    enforce();
  },
});

for (const button of document.querySelectorAll('[data-show]')) {
  button.addEventListener('click', () => tom.show(button.dataset.show));
}

/* ---------- Settings ---------- */

const sounds = document.querySelectorAll('[data-sound]');
const valueOf = (input) => (input.type === 'checkbox' ? input.checked : input.value);
for (const input of sounds) {
  input.addEventListener('change', async () => {
    const next = { ...(await store.get('settings') ?? DEFAULT_SETTINGS), [input.dataset.sound]: valueOf(input) };
    sound.setWants(next);
    if (valueOf(input)) sound.try(input.type === 'checkbox' ? input.dataset.sound : input.value);
    await store.set('settings', next);
  });
}
async function loadSounds() {
  const saved = await store.get('settings') ?? DEFAULT_SETTINGS;
  for (const input of sounds) input[input.type === 'checkbox' ? 'checked' : 'value'] = saved[input.dataset.sound];
  sound.setWants(saved);
}

const calm = find('[data-setting="calmTom"]');
calm.addEventListener('change', async () => {
  tom.setCalm(calm.checked);
  await store.set('settings', { ...(await store.get('settings') ?? DEFAULT_SETTINGS), calmTom: calm.checked });
});
async function loadCalm() {
  calm.checked = (await store.get('settings') ?? DEFAULT_SETTINGS).calmTom;
  tom.setCalm(calm.checked);
}

const note = createWebNote({ text: find('.notes textarea'), store });

createReport({ place: find('.extras'), config: CLOUD, store, platform: 'web' });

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

const reload = () => Promise.all([check(), timer.load(), subjects.load(), blocking.load(), loadCalm(), loadSounds(), note.load(), loadCat().then(() => rewards.refresh())]);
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
await reload();
keepTime();
document.documentElement.dataset.ready = '';

/* ---------- Accounts and groups ---------- */

// Last, and only if there is a project for them, so the page never waits for it.
if (CLOUD) {
  const { addCloud } = await import('./ui/cloud.js');
  await addCloud({ config: CLOUD, store, focus, place: find('.extras'), onChange: reload });
}
