// Watches the tab in front during a focus session, and has it closed when its website is blocked. The
// browser can stop this at any moment and start it again, so everything that matters is saved.
import { isBlocked } from '../../web/js/core/blocker.js';
import { createFocus } from '../../web/js/core/focus.js';
import { isLong, warnsAt } from '../../web/js/core/rounds.js';
import { DEFAULT_SETTINGS } from '../../web/js/core/settings.js';
import ar from '../../web/js/lang/ar.js';
import en from '../../web/js/lang/en.js';
import { nameOf, siteItem, STARTING_RULES, wholeSite } from './addresses.js';
import { createApp } from './app.js';
import { cover, inspect } from './in-page.js';
import { api, openStore } from './records.js';
import { tabButton } from './tab-button.js';
import { WORDS } from './words.js';

const MINUTE = 60_000;
const ALLOWED_FOR = 2 * MINUTE;
const ALLOWED_TIMES = 3; // in one session
const ANSWERS_IN = 1500; // a page that is busy may take longer, so then it is asked once more
const GIVES_UP = 6000;
const BLOCKED = api.runtime.getURL('extension/page/blocked.html');
const firefox = BLOCKED.startsWith('moz-');
const wait = (time) => new Promise((done) => { setTimeout(done, time); });

/* ---------- What is known ---------- */

// Only kept in memory, and gone when the browser closes: which tabs were put away, and what is allowed for a moment.
let memory = { session: '', used: 0, until: {}, tabs: {} };
const remember = () => api.storage.session.set({ memory });

let changed = () => {}; // until everything is read
const app = createApp({ onChange: () => changed() });

const ready = (async () => {
  const [store, kept] = await Promise.all([openStore(), api.storage.session.get('memory')]);
  memory = kept.memory ?? memory;
  return { store, focus: createFocus({ store, saveClockEvery: MINUTE }) };
})();

/** The session that counts now: Zaker's on this computer, or the extension's own. */
async function running() {
  const { store } = await ready;
  const now = Date.now();
  const theirs = app.state?.session;
  if (theirs && now < theirs.endsAt) return { ...theirs, app: true };
  const own = await store.get('session');
  return own && now < own.endsAt ? own : null;
}
const rules = async () => await (await ready).store.get('rules') ?? STARTING_RULES;
const settings = async () => app.state?.settings ?? await (await ready).store.get('settings') ?? DEFAULT_SETTINGS;

/** What has to go, as a rule, or nothing. */
async function unwanted(tab) {
  const session = await running();
  if (session?.kind !== 'focus' || !tab?.url) return undefined;
  const item = siteItem(tab.url);
  if (!item || !isBlocked(item, await rules(), session)) return undefined;
  return (memory.until[wholeSite(item)] ?? 0) > Date.now() ? undefined : item;
}

/* ---------- Tabs ---------- */

const tabOf = (id) => api.tabs.get(id).catch(() => undefined);
const inside = (tabId, func, args = [], allFrames = false) => api.scripting.executeScript({
  target: { tabId, allFrames }, func, args, injectImmediately: true,
});

/** Look inside a page. Without an answer in time it could hold something, and nobody knows. */
async function lookInside(tab, time = ANSWERS_IN) {
  const look = inside(tab.id, inspect, [], true).then(
    (frames) => ({
      unsent: frames.some(({ result }) => result?.unsent),
      calling: frames.some(({ result }) => result?.calling),
      covered: frames.some(({ result }) => result?.covered),
      place: frames.find(({ frameId }) => frameId === 0)?.result,
    }),
    () => ({ unsent: false, calling: false }), // a page that no extension may touch, such as an error
  );
  return Promise.race([look, wait(time).then(() => ({ unknown: true }))]);
}

async function closeTab(tab) {
  const others = await api.tabs.query({ windowId: tab.windowId });
  if (others.length === 1) await api.tabs.create({ windowId: tab.windowId }); // the window stays
  // The page can ask whether to leave. Then the tab is still there afterwards.
  await Promise.race([api.tabs.remove(tab.id).catch(() => {}), wait(1000)]);
}

async function putAway(tab, item) {
  memory.tabs[tab.id] = { item };
  await remember();
  // The browser keeps the way back, so the address doesn't have to be kept here.
  await api.tabs.update(tab.id, { url: BLOCKED }).catch(() => {});
}

async function putCoverOver(tab, item) {
  const { store } = await ready;
  const { language } = await settings();
  const lang = language ?? (/^ar\b/.test(api.i18n.getUILanguage()) ? 'ar' : 'en');
  const cat = app.state?.cat ?? await store.get('cat');
  const words = { ...{ en, ar }[lang], ...WORDS[lang] };
  const name = cat?.name ? `\u2068${cat.name}\u2069` : words.tom;
  const text = words.coverText[cat?.gender ?? 'he'] ?? words.coverText;
  const left = ALLOWED_TIMES - memory.used;
  const { picture } = await api.storage.local.get('picture');
  memory.tabs[tab.id] = { item, covered: true };
  await remember();
  await inside(tab.id, cover, [{
    lang, dir: lang === 'ar' ? 'rtl' : 'ltr', picture: picture ?? '', title: words.blockedTitle, text: text.replace('{cat}', name),
    back: words.backToWork, allow: left > 0 ? words.allow.replace('{count}', left) : '',
  }]).catch(() => {});
}
async function uncover(id) {
  if (!memory.tabs[id]?.covered) return;
  delete memory.tabs[id];
  await remember();
  await inside(id, cover, [null]).catch(() => {});
}

const reaching = new Map(); // tab → the paw on its way to it
const dealing = new Set();

let scale = 1; // how many pixels of the screen make one of the browser, as the last page said

/** Tom's paw, when Zaker is open on this computer. Says whether the tab is his to close now. */
async function byPaw(tab, place) {
  if (!(await running())?.app) return false;
  const [window, tabs, zoom, { os }] = await Promise.all([
    api.windows.get(tab.windowId), api.tabs.query({ windowId: tab.windowId }),
    api.tabs.getZoom(tab.id).catch(() => 1), api.runtime.getPlatformInfo(),
  ]);
  const mirrored = api.i18n.getMessage('@@bidi_dir') === 'rtl';
  const now = tabs.find(({ id }) => id === tab.id) ?? tab;
  // The page counts in its own pixels, which zooming makes larger.
  if (place) scale = place.ratio / zoom;
  const origin = place?.origin?.map((value) => value * zoom);
  const paw = app.reach(tabButton(window, tabs, now, { system: os, firefox, mirrored, ratio: scale, origin }));
  reaching.set(tab.id, paw);
  const how = await paw.how;
  reaching.delete(tab.id);
  return { how, done: paw.done };
}

async function deal(tab, item) {
  const before = await lookInside(tab);
  if (before.covered) return; // typing is over under the cover, so it can't be judged again
  if (before.calling) {
    api.alarms.create('look', { delayInMinutes: 0.5 }); // the call can end while the tab stays open
    return;
  }
  if (before.unsent) {
    await putCoverOver(tab, item);
    return;
  }
  const paw = !tab.pinned && await byPaw(tab, before.place);
  if (paw?.how === 'gone') return;
  // Both took a moment, so everything has to be true still.
  const after = paw || before.unknown ? await lookInside(tab, GIVES_UP) : before;
  const now = await tabOf(tab.id);
  const still = now?.active && await unwanted(now);
  if (!still) {
    if (paw) paw.done();
    return;
  }
  if (after.calling) api.alarms.create('look', { delayInMinutes: 0.5 });
  else if (after.unsent || after.unknown) await putCoverOver(now, still);
  else if (paw?.how === 'tap' || now.incognito) { // pages of an extension don't open in private windows
    await closeTab(now);
    const stayed = await tabOf(now.id);
    if (stayed && await unwanted(stayed)) await putCoverOver(stayed, still);
  } else await putAway(now, still);
  if (paw) paw.done();
}

async function look(id) {
  await ready;
  const tab = await tabOf(id);
  if (!tab?.active) {
    reaching.get(id)?.stop();
    return;
  }
  const item = await unwanted(tab);
  if (!item) {
    reaching.get(id)?.stop();
    await uncover(id);
    return;
  }
  if (dealing.has(id)) return;
  dealing.add(id);
  try {
    await deal(tab, item);
  } finally {
    dealing.delete(id);
  }
}

/** The tab in front of every window that can be seen. */
async function lookEverywhere() {
  const windows = await api.windows.getAll({ populate: true });
  await Promise.all(windows.filter(({ state }) => state !== 'minimized')
    .flatMap(({ tabs }) => tabs.filter(({ active }) => active)).map(({ id }) => look(id)));
}

/* ---------- Sessions ---------- */

const tell = () => api.runtime.sendMessage({ news: true }).catch(() => {}); // nobody may be listening

let last; // the session before
changed = async () => {
  const { store } = await ready;
  if (app.state?.cat) {
    const known = JSON.stringify(await store.get('cat'));
    if (known !== JSON.stringify(app.state.cat)) store.set('cat', app.state.cat);
  }
  const session = await running();
  const focusing = session?.kind === 'focus';
  if (focusing && memory.session !== session.id) {
    memory = { ...memory, session: session.id, used: 0, until: {} };
    await remember();
  }
  await showTime(session);
  tell();
  const key = session ? `${session.id} ${session.endsAt}` : '';
  if (key !== last) {
    last = key;
    if (session) {
      const left = session.endsAt - Date.now() + 200;
      api.alarms.create('end', { when: Date.now() + left });
      if (left < MINUTE) setTimeout(passed, left); // an alarm can't be that exact
      api.alarms.create('minute', { periodInMinutes: 1 });
      const warning = session.app ? undefined : warnsAt(session); // Zaker says it itself
      if (warning > Date.now()) api.alarms.create('warning', { when: warning });
      else api.alarms.clear('warning');
    } else {
      api.alarms.clear('end');
      api.alarms.clear('minute');
      api.alarms.clear('warning');
    }
  }
  if (focusing) await lookEverywhere();
  else await Promise.all(Object.keys(memory.tabs).map((id) => uncover(Number(id))));
};

async function showTime(session) {
  const text = session ? String(Math.ceil((session.endsAt - Date.now()) / MINUTE)) : '';
  await api.action.setBadgeBackgroundColor({ color: session?.kind === 'break' ? '#3f8790' : '#55621f' });
  await api.action.setBadgeText({ text });
}

/** Time passed: end a session of our own that is over, and say so. */
async function passed() {
  const { store, focus } = await ready;
  const before = await store.get('session');
  await focus.check();
  if (before && Date.now() >= before.endsAt) {
    const rest = before.kind === 'focus' && await store.get('session');
    if (rest?.kind === 'break') await notify(isLong(rest) ? 'setDone' : 'roundDone', rest);
    else await notify(before.kind === 'break' ? 'breakOver' : before.demo ? 'demoFinished' : 'finished');
  }
  await changed();
}

async function warn() {
  const session = await running();
  if (session && !session.app && Date.now() >= (warnsAt(session) ?? Infinity)) await notify('breakEnding');
}

/** Say something, unless the window of the extension is open and says it already. */
async function notify(key, values = {}) {
  if (await api.runtime.getContexts?.({ contextTypes: ['POPUP'] }).then(({ length }) => length, () => 0)) return;
  const { language } = await settings();
  const words = { en, ar }[language ?? (/^ar\b/.test(api.i18n.getUILanguage()) ? 'ar' : 'en')];
  const message = words[key].replace(/\{(\w+)\}/g, (_, name) => values[name]);
  api.notifications.create('over', { type: 'basic', iconUrl: api.runtime.getURL('icons/128.png'), title: 'Zaker', message });
}

/* ---------- The pages of the extension ---------- */

/** Go back to work: another tab when this one holds something, and otherwise this one is closed. */
async function goBack(tab) {
  if (!memory.tabs[tab.id]?.covered && !tab.pinned) return closeTab(tab);
  const others = (await api.tabs.query({ windowId: tab.windowId })).filter(({ id, hidden }) => id !== tab.id && !hidden);
  others.sort((a, b) => (b.lastAccessed ?? 0) - (a.lastAccessed ?? 0));
  for (const other of others) if (!await unwanted(other)) return api.tabs.update(other.id, { active: true });
  return api.tabs.create({ windowId: tab.windowId });
}

async function allow(tab) {
  const about = memory.tabs[tab.id];
  if (!about || memory.used >= ALLOWED_TIMES) return false;
  const site = wholeSite(about.item);
  memory.used += 1;
  memory.until[site] = Date.now() + ALLOWED_FOR;
  await remember();
  api.alarms.create(`over ${site}`, { when: memory.until[site] + 200 });
  await uncover(tab.id);
  return true;
}

/** What a page shows. */
async function situation(tab) {
  const session = await running();
  const about = tab && memory.tabs[tab.id];
  return {
    session,
    app: app.state !== null,
    cat: app.state?.cat ?? null,
    settings: app.state?.settings ?? null,
    site: about ? nameOf(wholeSite(about.item)) : '',
    allowsLeft: ALLOWED_TIMES - memory.used,
  };
}

async function answer(message, sender) {
  const { store, focus } = await ready;
  const { tab } = sender;
  // A cover is part of a website, so from there only its two buttons are heard.
  if (message.do === 'back') return tab && goBack(tab);
  if (message.do === 'allow') return tab && allow(tab);
  if (!sender.url?.startsWith(api.runtime.getURL(''))) return undefined;
  switch (message.do) {
    case 'situation':
      app.connect();
      return situation(tab);
    case 'start':
    case 'skip':
    case 'open':
      return app.say(message.do, { kind: message.kind });
    case 'emergency': // always works, whoever keeps the time
      app.say('emergency');
      await focus.emergencyExit();
      return store.get('session').then(() => true);
    default:
      return undefined;
  }
}

/* ---------- What the browser says ---------- */

// All of this has to be here from the start, or the browser doesn't wake the extension up for it.
api.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.id !== api.runtime.id || typeof message?.do !== 'string') return false;
  answer(message, sender).then((result) => reply(result ?? null), (error) => { console.error(error); reply(null); });
  return true;
});
api.tabs.onUpdated.addListener((id, { url, status }) => { if (url || status) look(id); });
api.tabs.onActivated.addListener(({ tabId, previousTabId }) => {
  look(tabId);
  for (const id of reaching.keys()) if (id !== tabId || id === previousTabId) look(id);
});
api.tabs.onRemoved.addListener(async (id) => {
  await ready;
  reaching.get(id)?.stop();
  if (!memory.tabs[id]) return;
  delete memory.tabs[id];
  await remember();
});
api.windows.onFocusChanged.addListener(async () => { if ((await running())?.kind === 'focus') lookEverywhere(); });
api.storage.onChanged.addListener((changes, where) => {
  if (where === 'local' && ['zaker:session', 'zaker:rules'].some((name) => name in changes)) changed();
});
api.alarms.onAlarm.addListener(({ name }) => {
  app.connect();
  if (name === 'end') passed();
  else if (name === 'warning') warn();
  else if (name !== 'connect') changed();
});
api.runtime.onStartup.addListener(() => {}); // only to be started together with the browser
api.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') api.tabs.create({ url: api.runtime.getURL('extension/page/sites.html') });
});

// Zaker may be opened later, so try again now and then. Trying costs nothing while it isn't installed.
api.alarms.create('connect', { periodInMinutes: 1 });
app.connect();
passed();
