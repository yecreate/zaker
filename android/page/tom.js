// The page in Tom's window over the other apps. The app around it keeps the time and decides
// what is blocked. This draws him, and his paw sends the blocked app away.
import { CLOUD } from './web/js/cloud/config.js';
import { TOM } from './web/js/core/cat-config.js';
import { sameCat } from './web/js/core/draft.js';
import { createFocus } from './web/js/core/focus.js';
import { keepProblems } from './web/js/core/problems.js';
import { breakFor } from './web/js/core/rounds.js';
import { DEFAULT_SETTINGS } from './web/js/core/settings.js';
import { createStore } from './web/js/core/store.js';
import { addWords, preferredLanguage, setCat, setLanguage, t } from './web/js/ui/i18n.js';
import { listen } from './web/js/ui/input.js';
import { createNotesBox } from './web/js/ui/notes-box.js';
import { clock } from './web/js/ui/timer.js';
import { createTom } from './web/js/ui/tom.js';
import { invoke, openStorage } from './program.js';
import { WORDS } from './words.js';

const MINUTE = 60_000;
const ROOM = { left: 0.115, top: 0.02 }; // around him, as part of his height. The window's size is in FloatingTom.kt
const size = Number(new URLSearchParams(location.search).get('size')) || 150;
const wait = (time) => new Promise((done) => { setTimeout(done, time); });
addWords(WORDS);

const store = createStore(await openStorage());
keepProblems({ store, page: 'tom' });
const focus = createFocus({ store, saveClockEvery: MINUTE });
let settings = DEFAULT_SETTINGS;
let cat = await store.get('cat') ?? TOM;

const find = (selector) => document.querySelector(selector);
const place = find('.tom');
const area = find('.scene');
const head = find('.pet');
const sit = (x = 0, y = 0) => Object.assign(place.style, { left: `${x + size * ROOM.left}px`, top: `${y + size * ROOM.top}px` });
document.documentElement.style.setProperty('--tom', `${size}px`);
sit();
/** Something he only does when he is touched in the right way. */
const onMoment = (id) => { if (focus.state().session?.kind !== 'focus') store.add('earned', { id, at: Date.now() }); };
const tom = createTom({ place, head, look: cat, restful: {}, reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'), onMoment });
setCat(cat);
listen({ tom, area, head, typing: false });

/* ---------- The notes under him ---------- */

const notes = createNotesBox({
  place,
  store,
  async onSize({ shown, open }) {
    await invoke('notes', { shown, open });
    tom.setLedge(shown && !open); // without the strip his paws would hang over nothing, and over an open note they are in the way
  },
  onWrite: tom.typed,
});
tom.setLedge(false);
window.closeNotes = () => notes.close();
// His window got the keyboard, which can take a moment.
window.writeNotes = () => notes.write();

/* ---------- Blocked apps ---------- */

const blocked = find('.blocked');
const note = blocked.querySelector('p');
let covering = null; // what the app wants covered
let large = false; // whether his window is
let busy = false;

/** His window changes its size. He is out of sight while he moves inside it. */
async function room(whole) {
  place.style.opacity = 0;
  await wait(40);
  // Without an answer the window still gets there. If this stopped here, it would cover the screen unseen.
  const was = await invoke('room', { whole }).catch(() => null);
  large = whole;
  sit(whole && was ? was.x : 0, whole && was ? was.y : 0);
  await wait(60);
  place.style.opacity = '';
}

/** One thing at a time, until what is shown is what the app wants. */
async function follow() {
  if (busy) return;
  busy = true;
  try {
    while (Boolean(covering) !== large) {
      if (covering) {
        await notes.close();
        if (!covering) continue;
        const { name, icon } = covering;
        blocked.querySelector('strong').textContent = name;
        blocked.querySelector('img').src = icon;
        note.hidden = true;
        await room(true);
        if (!covering) continue;
        document.body.classList.add('covered');
        blocked.hidden = false;
        tom.setDistraction({ button: blocked.querySelector('.away'), onTap });
      } else {
        tom.setDistraction(null);
        document.body.classList.remove('covered');
        blocked.hidden = true;
        for (let i = 0; tom.reaching && i < 30; i += 1) await wait(100);
        await wait(250);
        if (!covering) await room(false);
        else large = false; // another one already: start again
      }
    }
  } finally {
    busy = false;
  }
}
function onTap() {
  invoke('tap');
  focus.stepIn(); // only how often, never which app
}
window.cover = (about) => { covering = about; follow(); };
window.uncover = () => { covering = null; follow(); };
window.stuck = () => {
  note.textContent = t('goHome');
  note.hidden = false;
};

/* ---------- Sessions ---------- */

let shown = true;
let beat = 0;
/** Every second while a session runs and someone can see him. The app around him keeps the time anyway. */
async function keepTime() {
  clearTimeout(beat);
  await focus.check().catch(() => {});
  clearTimeout(beat);
  if (shown && focus.state().session) beat = setTimeout(keepTime, 1000);
}
window.setShown = (value) => {
  shown = value;
  tom.rest(!shown);
  if (!shown) notes.close();
  keepTime();
};

focus.onChange(({ session, timeLeft }) => {
  tom.setTime(clock(session ? timeLeft : settings.focusMinutes * MINUTE));
  tom.setSession(session?.kind === 'focus');
  tom.setBreak(breakFor(session, Date.now()));
});

async function load() {
  settings = await store.get('settings') ?? DEFAULT_SETTINGS;
  const next = await store.get('cat') ?? TOM;
  if (!sameCat(cat, next)) tom.setLook(next);
  cat = next;
  setCat(cat);
  setLanguage(settings.language ?? preferredLanguage(navigator.languages));
  document.documentElement.dataset.theme = settings.theme; // for what covers a blocked app
  tom.setCalm(settings.calmTom);
  await notes.load();
  await notes.show(settings.notesBox);
  await keepTime();
}
store.subscribe(load);
await load();

await document.fonts.load('700 17px Inter');
invoke('ready');

// One Start on every device. Nothing of this is loaded without an account.
if (CLOUD) {
  const { createConnection } = await import('./web/js/cloud/connection.js');
  createConnection({ config: CLOUD, store, platform: 'android', onChange: load, push: () => invoke('push') }).start().catch(() => {});
}
