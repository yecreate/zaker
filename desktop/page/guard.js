// Watches for blocked apps during focus, and lets Tom deal with them one at a time:
// he notices, glares, and minimises the window with his long paw. Tabs that the browser
// extension reports are dealt with in the same way, and closed by the browser.
import { isBlocked } from './web/js/core/blocker.js';
import { startingRules } from './rules.js';

const SETTLE = 200; // windows open in several steps
const AGAIN = 4000; // a call can end while its window stays open
const TOO_LONG = 12_000; // he never keeps trying
const GOES = 700; // how long a window may take to go
const TRIES = 2; // a window that won't go is left alone
const HOLE = 28; // the size of the button his paw aims at

const wait = (time) => new Promise((done) => { setTimeout(done, time); });

/** tabs lists the browser tabs that have to go, see browser.js. */
export function createGuard({ tom, place, invoke, store, session, tabs, onStepIn, beforeReach }) {
  const button = document.createElement('i');
  Object.assign(button.style, { position: 'fixed', width: `${HOLE}px`, height: `${HOLE}px`, visibility: 'hidden' });
  document.body.append(button);
  let rules; // nothing is blocked before they are known
  let timer = 0;
  let dealing = false;
  const tried = new Map(); // window → how often it stayed

  const focusing = () => session()?.kind === 'focus';
  async function blocked() {
    if (!focusing() || !rules) return [];
    const open = await invoke('open_apps');
    const windows = open.filter(({ item, window }) => isBlocked(item, rules, session()) && (tried.get(window) ?? 0) < TRIES);
    return [...windows.map(asWindow), ...tabs()];
  }
  /** What he has to know about a window: whether it is still there, and how to put it away. */
  const asWindow = (app) => ({
    ...app,
    stays: async () => (await invoke('open_apps')).some(({ window, calling }) => window === app.window && !calling),
    put: () => invoke('minimise', { window: app.window, item: app.item }),
  });

  /** Put him, and the button, where they are in his window now. */
  function arrange({ tom: [left, top], button: [x, y] }) {
    Object.assign(place.style, { left: `${left + 40}px`, top: `${top + 16}px` }); // as in tom.css
    Object.assign(button.style, { left: `${x - HOLE / 2}px`, top: `${y - HOLE / 2}px` });
  }
  /** His window changes its size. When that moves him inside it, he is out of sight for a moment. */
  async function room(about) {
    const plan = about && await invoke('reach', { button: about, onlyLook: true });
    const moves = about ? plan && plan.tom.some((side) => side !== 0) : place.style.left !== '';
    if (moves) {
      place.style.opacity = 0;
      await wait(50);
    }
    const now = await invoke('reach', { button: about, onlyLook: false });
    if (now) arrange(now);
    else Object.assign(place.style, { left: '', top: '' });
    if (moves) await wait(70);
    place.style.opacity = '';
  }

  async function deal(app) {
    await beforeReach();
    await room(app.button);
    let check;
    let late;
    const end = await new Promise((done) => {
      tom.setDistraction({ button, onTap: () => done('tap') });
      // The session can end, or the window can go, before he gets there.
      check = setInterval(async () => {
        if (!focusing() || !await app.stays()) done('gone');
      }, 1000);
      late = setTimeout(() => done('late'), TOO_LONG);
    });
    clearInterval(check);
    clearTimeout(late);
    if (end === 'tap') await app.put();
    if (end === 'late') app.giveUp?.();
    // Some windows can't be minimised, and only time shows it.
    const stays = end === 'gone' ? false : wait(GOES).then(() => app.stays());
    tom.setDistraction(null);
    for (let i = 0; tom.reaching && i < 40; i += 1) await wait(100);
    await room(null);
    if (await stays) tried.set(app.window, (tried.get(app.window) ?? 0) + 1);
    else if (end === 'tap') onStepIn();
  }

  async function look() {
    if (dealing) return;
    dealing = true;
    try {
      for (let list = await blocked(); list.length; list = await blocked()) {
        const next = list.find(({ calling }) => !calling);
        if (!next) {
          soon(AGAIN); // on a call: look again later
          break;
        }
        await deal(next);
        await wait(SETTLE);
      }
    } finally {
      dealing = false;
    }
  }
  function soon(time = SETTLE) {
    clearTimeout(timer);
    if (focusing()) timer = setTimeout(look, time);
    else tried.clear();
  }

  return {
    /** Something changed on the desktop, or a session started. */
    look: () => soon(),
    async load() {
      rules = await store.get('rules');
      if (!rules) {
        rules = startingRules(await invoke('installed_apps', { pictures: false }));
        await store.set('rules', rules);
      }
      soon();
    },
  };
}
