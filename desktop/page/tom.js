// The page in Tom's window. It draws him, keeps the time of a session and fills the menu
// in the panel, so all of that goes on while Zaker's own window is closed.
import { CLOUD } from './web/js/cloud/config.js';
import { TOM } from './web/js/core/cat-config.js';
import { sameCat } from './web/js/core/draft.js';
import { createFocus } from './web/js/core/focus.js';
import { keepProblems } from './web/js/core/problems.js';
import { createReminding } from './web/js/core/reminders.js';
import { breakFor, isLong, warnsAt } from './web/js/core/rounds.js';
import { DEFAULT_SETTINGS } from './web/js/core/settings.js';
import { createStore } from './web/js/core/store.js';
import { addWords, preferredLanguage, setCat, setLanguage, t } from './web/js/ui/i18n.js';
import { listen } from './web/js/ui/input.js';
import { createNotesBox } from './web/js/ui/notes-box.js';
import { reminderText } from './web/js/ui/reminders.js';
import { clock } from './web/js/ui/timer.js';
import { createTom } from './web/js/ui/tom.js';
import { createBrowser } from './browser.js';
import { carryAlong } from './carry.js';
import { createGuard } from './guard.js';
import { watchOutline } from './outline.js';
import { invoke, openStorage } from './program.js';
import { WORDS } from './words.js';

const MINUTE = 60_000;
const options = new URLSearchParams(location.search);
let edge = options.get('edge');
const measure = options.has('measure') ? await import('./measure.js') : undefined;
addWords(WORDS);

const store = createStore(await openStorage());
keepProblems({ store, page: 'tom' });
const focus = createFocus({ store, saveClockEvery: MINUTE });
let settings = DEFAULT_SETTINGS;
let cat = await store.get('cat') ?? TOM;
let hidden = false; // from the menu

/* ---------- Tom ---------- */

const place = document.querySelector('.tom');
const area = document.querySelector('.scene');
const head = document.querySelector('.pet');
const tom = createTom({
  place,
  head,
  look: cat,
  restful: { hardEdge: () => edge === 'hard' },
  staysSitting: options.has('sits'),
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'),
  now: measure?.now,
  onMoment(id) {
    if (focus.state().session?.kind !== 'focus') store.add('earned', { id, at: Date.now() });
  },
});
setCat(cat);

// The program calls these. Tom rests completely while nobody can see him.
window.setEdge = (name) => { edge = name; };
window.setShown = (shown) => {
  tom.rest(!shown);
  if (!shown) notes.close();
};
// Whether he sits on the edge of a window. His paws only hang over that or over the notes.
let seated = true;
const showLedge = () => tom.setLedge(!notes.open && (seated || notes.ledge));
window.setSeated = (value) => {
  seated = value;
  showLedge();
};
// A key was pressed somewhere, or the mouse is nearby. Which key is not known, not even to the program.
window.typed = () => tom.typed();
window.mouseAt = (x, y) => tom.watch(x, y);

const notes = createNotesBox({
  place,
  store,
  async onSize({ shown, open }) {
    await invoke('notes', { shown, open });
    requestAnimationFrame(() => {
      showLedge();
      touched();
    });
  },
});

listen({ tom, area, head, typing: false });
carryAlong({ tom, area, handle: notes.strip, onCarry: (x, y, dropped) => invoke('carry', { x, y, dropped }) });
const touched = watchOutline({ tom, place, more: notes.rows, onChange: (rows) => invoke('touchable', { rows }) });

const browser = createBrowser({
  invoke,
  onReach: () => guard.look(),
  onAsk(what, { kind }) {
    const { session } = focus.state();
    if (what === 'start' && !session) window.chosen(kind === 'break' ? 'rest' : 'focus');
    else if (what === 'skip' && session?.kind === 'break') window.chosen('rest');
  },
});
const guard = createGuard({
  tom, place, invoke, store, session: () => focus.state().session, tabs: browser.open, onStepIn: () => focus.stepIn(), beforeReach: notes.close,
});

/* ---------- The menu in the panel ---------- */

let menu = '';
function fillMenu({ session, timeLeft }) {
  const { focusMinutes, breakMinutes } = settings;
  const focusing = session?.kind === 'focus';
  const minutes = Math.ceil(timeLeft / MINUTE);
  const items = {
    time: { text: session ? t(focusing ? 'menuFocusLeft' : 'menuBreakLeft', { minutes }) : 'Zaker', enabled: false },
    focus: { text: t('menuFocus', { minutes: focusMinutes }), enabled: !session },
    rest: { text: session?.kind === 'break' ? t('skipBreak') : t('menuBreak', { minutes: breakMinutes }), enabled: !focusing },
    emergency: { text: t('emergency'), enabled: focusing },
    home: { text: t('menuOpen') },
    pause: { text: t(hidden ? 'menuShow' : 'menuHide') },
    quit: { text: t(focusing ? 'noQuit' : 'menuQuit'), enabled: !focusing },
  };
  const next = JSON.stringify(items);
  if (next === menu) return;
  menu = next;
  invoke('menu', { items });
}

window.chosen = (name, on) => {
  if (name === 'windows') {
    guard.look();
    return;
  }
  if (name === 'pause') {
    hidden = on;
    fillMenu(focus.state());
  } else if (name === 'focus') focus.startRound();
  else if (name === 'rest' && focus.state().session) focus.skipBreak();
  else if (name === 'rest') focus.startBreak();
  keepTime();
};

/* ---------- Sessions ---------- */

let before = null;
let warned = null; // the break that was said to be almost over
focus.onChange((state) => {
  const { session, timeLeft } = state;
  tom.setTime(clock(session ? timeLeft : settings.focusMinutes * MINUTE));
  tom.setSession(session?.kind === 'focus');
  tom.setBreak(breakFor(session, Date.now()));
  fillMenu(state);
  browser.show({ session, cat, settings });
  if (before && before.id !== session?.id) ended(before);
  if (before?.id !== session?.id) {
    guard.look();
    if (session) setTimeout(keepTime, 1000);
  }
  if (Date.now() >= (warnsAt(session ?? {}) ?? Infinity) && warned !== session.id) {
    warned = session.id;
    invoke('notify', { text: t('breakEnding') });
  }
  before = session;
});

/** Say that the time is over, but not when someone chose to stop. */
async function ended(session) {
  if (Date.now() < session.endsAt) return;
  const { session: rest } = focus.state();
  let text = t(session.kind === 'break' ? 'breakOver' : session.demo ? 'demoFinished' : 'finished');
  if (session.kind === 'focus' && rest?.kind === 'break') text = t(isLong(rest) ? 'setDone' : 'roundDone', { round: rest.round, rounds: rest.rounds });
  invoke('notify', { text });
}

createReminding({
  store, onDue: (reminder) => invoke('notify', { text: reminderText(reminder) }), busy: () => focus.state().session?.kind === 'focus',
});

let beat = 0;
/** Every second while a session runs. Otherwise nothing has to happen. */
async function keepTime() {
  clearTimeout(beat);
  await focus.check().catch(() => {});
  clearTimeout(beat);
  if (focus.state().session) beat = setTimeout(keepTime, 1000);
}

async function load() {
  settings = await store.get('settings') ?? DEFAULT_SETTINGS;
  const next = await store.get('cat') ?? TOM;
  if (!sameCat(cat, next)) tom.setLook(next);
  cat = next;
  setCat(cat);
  setLanguage(settings.language ?? preferredLanguage(navigator.languages));
  tom.setCalm(settings.calmTom);
  await notes.load();
  await notes.show(settings.notesBox);
  await guard.load();
  await keepTime();
}
store.subscribe(load);
measure?.start({ tom, place, invoke, focus });
await load();

await document.fonts.load('700 17px Inter');
requestAnimationFrame(() => requestAnimationFrame(() => invoke('ready')));

// One Start on every device. Nothing of this is loaded without an account.
if (CLOUD) {
  const { createConnection, computer } = await import('./web/js/cloud/connection.js');
  createConnection({ config: CLOUD, store, platform: computer(), onChange: load }).start().catch(() => {});
}
