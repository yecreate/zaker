import { isBlocked } from './core/blocker.js';
import { createFocus } from './core/focus.js';
import { DEFAULT_SETTINGS } from './core/settings.js';
import { createStore } from './core/store.js';
import { createBlocking } from './ui/blocking.js';
import { createDesktop } from './ui/desktop.js';
import { getLanguage, onLanguageChange, preferredLanguage, setLanguage, setName, t } from './ui/i18n.js';
import { listen } from './ui/input.js';
import { createTimer } from './ui/timer.js';
import { createTom } from './ui/tom.js';

const find = (selector) => document.querySelector(selector);
const store = createStore();
const focus = createFocus({ store });
const cat = await store.get('cat');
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
setName(cat?.name);

/* ---------- Tom and his desktop ---------- */

const head = find('.pet');
const tom = createTom({
  place: find('.tom'), head, look: cat ?? {}, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'),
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
      timer.say('tomClosed', { app: t(unwanted.app.name) });
    },
  });
}

/* ---------- Timer ---------- */

const timer = createTimer({
  root: find('.timer'),
  focus,
  store,
  onState({ session }, time) {
    tom.setTime(time);
    tom.setSession(session?.kind === 'focus');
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

const reload = () => Promise.all([check(), timer.load(), blocking.load(), loadCalm()]);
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
