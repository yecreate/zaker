import { CLOUD } from './cloud/config.js';
import { isBlocked } from './core/blocker.js';
import { createFocus } from './core/focus.js';
import { DEFAULT_SETTINGS } from './core/settings.js';
import { createStore } from './core/store.js';
import { TOM } from './core/cat-config.js';
import { sameCat } from './core/draft.js';
import { createBlocking } from './ui/blocking.js';
import { createDesktop } from './ui/desktop.js';
import { getLanguage, onLanguageChange, preferredLanguage, setCat, setLanguage, t } from './ui/i18n.js';
import { listen } from './ui/input.js';
import { createMaker } from './ui/maker.js';
import { createTimer } from './ui/timer.js';
import { createTom } from './ui/tom.js';

const find = (selector) => document.querySelector(selector);
const store = createStore();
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
const tom = createTom({ place: find('.tom'), head, look: cat, reducedMotion });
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

/* ---------- Timer ---------- */

const timer = createTimer({
  root: find('.timer'),
  focus,
  store,
  onState({ session }, time) {
    tom.setTime(time);
    tom.setSession(session?.kind === 'focus');
    makerDuring(session?.kind === 'focus');
    tom.setBreak(session?.kind === 'break' ? Date.now() - session.startedAt : undefined);
    blocking.sessionChanged();
    enforce();
  },
});

for (const button of document.querySelectorAll('[data-show]')) {
  button.addEventListener('click', () => tom.show(button.dataset.show));
}

/* ---------- Settings ---------- */

const calm = find('[data-setting="calmTom"]');
calm.addEventListener('change', async () => {
  tom.setCalm(calm.checked);
  await store.set('settings', { ...(await store.get('settings') ?? DEFAULT_SETTINGS), calmTom: calm.checked });
});
async function loadCalm() {
  calm.checked = (await store.get('settings') ?? DEFAULT_SETTINGS).calmTom;
  tom.setCalm(calm.checked);
}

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

const reload = () => Promise.all([check(), timer.load(), blocking.load(), loadCalm(), loadCat()]);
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
