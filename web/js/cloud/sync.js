// Keeps this device and the account the same. It compares both sides and repeats until
// nothing is different, so it doesn't matter what was missed while a device was offline.
//
//   users/{uid}                  says that the account exists
//   users/{uid}/devices/{id}     name, platform, joins (sessions), seen, push (where a closed phone can be woken)
//   users/{uid}/records/{name}   session, cat, settings, tasks, reminders, and block lists for each platform
//   users/{uid}/history/{month}  the sessions of one month in one document, so few are read
//
// Nothing here knows about Firebase: cloud is the API in cloud/firebase.js.
import { makeId } from '../core/id.js';
import { isSessionId } from '../core/account.js';
import { canChangeRules } from '../core/blocker.js';
import { createSession, MAX_LENGTH } from '../core/session.js';
import { RECORDS } from '../core/store.js';
import { breakId } from '../core/rounds.js';
import { readEntry, readRound } from '../core/streak.js';
import { mergeTasks } from '../core/tasks.js';

const HOUR = 60 * 60 * 1000;
const RETRY = [5000, 15_000, 60_000, 5 * 60_000];
const PAUSE = 10 * 60_000;
/** Records that the first published rules didn't know. */
const LATER = ['tasks', 'reminders'];
/** Clocks that are almost right are left alone. */
const CLOCK_SLACK = 2000;

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** If a session ended twice, such as quit here and finished there, the earliest counts. */
const counts = (a, b) => !b || a.endedAt < b.endedAt || (a.endedAt === b.endedAt && (a.stepIns ?? 0) > (b.stepIns ?? 0));
const monthOf = ({ day }) => day.slice(0, 7);
const cleanEntry = (entry) => (isSessionId(entry?.id) ? readEntry(entry) : undefined);

/** The winner of two versions. A level that was already celebrated stays so, and no task gets lost. */
function together(name, winner, other) {
  if (!other) return winner;
  if (name === 'rewards') return { ...winner, seenLevel: Math.max(winner.seenLevel, other.seenLevel) };
  return name === 'tasks' ? mergeTasks(winner, other) : winner;
}

/**
 * Of two sessions that started apart, every device keeps the same one: focus first, then the
 * earliest. Only the break after a focus comes before that focus, because then it was finished.
 */
export function keepsFirst(a, b) {
  if (a.kind === 'break' && a.id === breakId(b.id)) return true;
  if (b.kind === 'break' && b.id === breakId(a.id)) return false;
  if (a.kind !== b.kind) return a.kind === 'focus';
  return a.startedAt !== b.startedAt ? a.startedAt < b.startedAt : a.id < b.id;
}

/**
 * Connect this device to the account, after someone signed in. What is saved here comes
 * along. Returns 'other' if it belongs to another account, unless replace is true.
 */
export async function link({ store, cloud, uid, name, platform, now: NOW, replace = false, newId = makeId }) {
  const before = await store.get('account');
  const other = before && before.uid !== uid;
  if (other && !replace) return 'other';
  const device = newId();
  const home = `users/${uid}`;
  await cloud.transact([home], (account) => [
    ...(account ? [] : [{ path: home, set: { version: 1, created: NOW } }]),
    { path: `${home}/devices/${device}`, set: { name, platform, joins: true, added: NOW, seen: NOW } },
  ]);
  // The note was never part of an account, so it stays with the device.
  if (other) for (const record of Object.keys(RECORDS)) if (!['account', 'login', 'note'].includes(record)) await store.clear(record);
  await store.set('account', { uid, device, agreed: {} });
  return 'linked';
}

/** Leave the account on this device. Progress stays here, and still belongs to it. The code for notes and files doesn't. */
export async function unlink({ store, forget = true }) {
  if (forget) for (const name of ['lock', 'synced', 'planned', 'chats', 'invited']) await store.clear(name);
  const account = await store.get('account');
  if (account) await store.set('account', { ...account, device: null, agreed: {} });
}

/**
 * onChange: something here changed, so show it. onGone: 'removed' or 'deleted'.
 * onReplaced: the account already had a cat, so this device's own one made room.
 * push: where this device can be woken, if it can. onSession: a session started or ended here, and a device may be asleep.
 */
export function createSync({
  store, cloud, account, platform, serverTime, now = Date.now, later = setTimeout, onChange = () => {}, onGone = () => {}, onReplaced = () => {},
  push = async () => undefined, onSession = () => {},
}) {
  const { uid, device } = account;
  const home = `users/${uid}`;
  const path = (collection, id) => `${home}/${collection}/${id}`;
  const rulesName = `rules-${platform}`;
  // Some versions of Zaker have more records than others.
  const SYNCED = Object.fromEntries(Object.entries({ cat: 'cat', settings: 'settings', rewards: 'rewards', rules: rulesName, tasks: 'tasks', reminders: 'reminders' })
    .filter(([name]) => RECORDS[name]));

  const agreed = { ...account.agreed };
  let devices;
  let records;
  let months;
  let offset = account.offset ?? 0; // the account's clock minus this one
  let measured = false;
  let stopped = false;
  let failures = 0;
  let retry;
  let refusedPush;
  const watching = [];
  const watchers = new Set(); // extra steps, such as groups
  const serverNow = () => now() + offset;

  const remember = () => store.set('account', { uid, device, agreed, offset });
  const agree = async (name, text) => {
    if (agreed[name] === text) return;
    agreed[name] = text;
    await remember();
  };

  /* ---------- History ---------- */

  function cloudHistory() {
    const entries = new Map();
    for (const { entries: list = {} } of months.values()) {
      for (const entry of Object.values(list).map(cleanEntry)) {
        if (entry && counts(entry, entries.get(entry.id))) entries.set(entry.id, entry);
      }
    }
    return entries;
  }

  async function syncHistory() {
    const there = cloudHistory();
    const here = new Map((await store.list('history')).map((entry) => [entry.id, entry]));
    let changed = false;
    for (const entry of there.values()) {
      const mine = here.get(entry.id);
      if (mine && (same(mine, entry) || counts(mine, entry))) continue;
      await store.put('history', entry);
      changed = true;
    }
    const missing = new Map();
    for (const entry of here.values()) {
      if (!isSessionId(entry.id) || !counts(entry, there.get(entry.id))) continue;
      missing.set(monthOf(entry), [...missing.get(monthOf(entry)) ?? [], entry]);
    }
    for (const [month, entries] of missing) {
      await cloud.transact([path('history', month)], (found) => {
        const all = { ...found?.entries };
        for (const entry of entries) if (counts(entry, all[entry.id])) all[entry.id] = entry;
        months.set(month, { entries: all });
        return [{ path: path('history', month), set: { entries: all } }];
      });
    }
    return changed;
  }

  /* ---------- The running session ---------- */

  function readCloudSession(data) {
    const { id, kind, startedAt, endsAt, over } = data ?? {};
    const fine = isSessionId(id) && ['focus', 'break'].includes(kind) && [startedAt, endsAt].every(Number.isFinite)
      && endsAt > startedAt && endsAt - startedAt <= MAX_LENGTH;
    return fine ? { id, kind, startedAt, endsAt, over: over ?? null, ...readRound(data) } : null;
  }
  const isLive = (session) => session !== null && !session.over && session.endsAt > serverNow();
  /** Times are kept in the account's clock, so a laptop with a wrong clock still ends on time. */
  const toCloud = ({ id, kind, startedAt, endsAt, ...part }) => ({
    id, kind, startedAt: Math.round(startedAt + offset), endsAt: Math.round(endsAt + offset), over: null, ...readRound(part),
  });
  function fromCloud({ id, kind, startedAt, endsAt, ...part }) {
    const session = createSession({ id, kind, length: endsAt - startedAt, now: startedAt - offset });
    return { ...session, seenAt: now(), ...readRound(part) };
  }

  const wakeOthers = () => { if ([...devices ?? []].some(([id, one]) => id !== device && one.push && one.joins)) onSession(); };

  async function pushSession(session) {
    const mine = toCloud(session);
    let written = false;
    await cloud.transact([path('records', 'session')], (data) => {
      const found = readCloudSession(data);
      written = !isLive(found) || found.id === mine.id || !keepsFirst(found, mine);
      if (!written) return [];
      records.set('session', mine);
      return [{ path: path('records', 'session'), set: mine }];
    });
    if (written && !(mine.kind === 'break' && mine.round)) wakeOthers(); // the break after a round starts everywhere by itself
    if (records.get('session')?.id === mine.id) await agree('session', mine.id);
  }

  /** Ended here before its time, so it ends everywhere. */
  async function pushEnd(session, entry) {
    const { id, startedAt, ...over } = entry ?? {};
    let written = false;
    await cloud.transact([path('records', 'session')], (data) => {
      const found = readCloudSession(data);
      written = found?.id === session.id && !found.over;
      if (!written) return [];
      const next = { ...found, over };
      records.set('session', next);
      return [{ path: path('records', 'session'), set: next }];
    });
    if (written) wakeOthers();
  }

  async function syncSession() {
    const there = readCloudSession(records.get('session'));
    const saved = await store.get('session');
    const ended = async (id) => (await store.list('history')).find((entry) => entry.id === id);
    const left = saved && !saved.demo && await ended(saved.id);
    if (left) await store.remove('session', saved.id); // the apps would go on blocking
    const mine = saved && !saved.demo && saved.endsAt > now() && !left ? saved : undefined;
    const following = there && agreed.session === there.id;

    if (there?.over) {
      if (mine?.id !== there.id) {
        if (mine && devices.get(device)?.joins) await pushSession(mine);
        return false;
      }
      const entry = mine.kind === 'focus' && cleanEntry({ id: mine.id, startedAt: mine.startedAt, ...there.over });
      if (mine.kind === 'focus' && !entry) return false; // makes no sense, so leave the session alone
      if (entry) await store.add('history', entry); // first, so the page can say how it ended
      await store.remove('session', mine.id);
      return true;
    }
    if (!devices.get(device)?.joins && !(following && mine?.id === there.id)) return false;
    if (!isLive(there)) {
      if (mine) await pushSession(mine);
      return false;
    }
    if (mine?.id === there.id) {
      await agree('session', there.id);
      return false;
    }
    const entry = await ended(there.id);
    if (entry) {
      if (entry.outcome !== 'finished') await pushEnd(there, entry);
    } else if (following && !mine && there.kind === 'break') {
      await pushEnd(there); // the break was skipped here
      return false;
    } else if (!mine || keepsFirst(there, toCloud(mine))) {
      if (saved?.demo && saved.endsAt > now()) return false; // the next look comes when it ends
      await store.set('session', fromCloud(there));
      await agree('session', there.id);
      return true;
    }
    if (mine) await pushSession(mine);
    return false;
  }

  /* ---------- The cat, settings and block lists ---------- */

  async function syncRecord(name) {
    const { version, read } = RECORDS[name];
    const there = records.get(SYNCED[name]);
    if (there?.version > version) return false; // written by a newer Zaker
    const mine = await store.get(name);
    const theirs = there ? read(there.data) : undefined;
    if (mine === undefined && theirs === undefined) return false;
    const [here, cloudText] = [mine, theirs].map((data) => (data === undefined ? undefined : JSON.stringify(data)));
    if (here === cloudText) {
      await agree(name, here);
      return false;
    }
    const before = agreed[name];
    const mineWins = theirs === undefined || (mine !== undefined && before !== undefined && before !== here
      && (before === cloudText || await store.savedAt(name) > there.updatedAt));
    const next = together(name, mineWins ? mine : theirs, mineWins ? theirs : mine);
    const text = JSON.stringify(next);
    // During focus a list can only get stricter, also from another device.
    if (name === 'rules' && mine && text !== here && !canChangeRules(mine, next, await store.get('session'))) return false;
    if (text !== cloudText) {
      const data = { version, updatedAt: await store.savedAt(name) || now(), data: next };
      let done = false;
      await cloud.transact([path('records', SYNCED[name])], (found) => {
        done = found?.updatedAt === there?.updatedAt;
        if (!done) return []; // another device was faster, and its change is on its way
        return [{ path: path('records', SYNCED[name]), set: data }];
      });
      if (!done) return false;
      records.set(SYNCED[name], data);
    }
    const arrived = text !== here;
    if (arrived) {
      if (name === 'cat' && mine && before === undefined) onReplaced(mine);
      await store.set(name, next);
    }
    await agree(name, text);
    return arrived;
  }

  /** What was earned stays earned, since the first time. */
  async function syncEarned() {
    if (!RECORDS.earned) return false;
    const { read } = RECORDS.earned;
    const there = records.get('earned')?.entries ?? {};
    const here = new Map((await store.list('earned')).map((one) => [one.id, one]));
    let changed = false;
    for (const one of Object.values(there).map(read)) {
      if (!one || here.get(one.id)?.at <= one.at) continue;
      await store.put('earned', one);
      changed = true;
    }
    const missing = [...here.values()].filter(({ id, at }) => !(there[id]?.at <= at));
    if (missing.length) {
      await cloud.transact([path('records', 'earned')], (found) => {
        const entries = { ...found?.entries };
        for (const one of missing) if (!(entries[one.id]?.at <= one.at)) entries[one.id] = one;
        records.set('earned', { entries });
        return [{ path: path('records', 'earned'), set: { entries } }];
      });
    }
    return changed;
  }

  /** Tell the account where this phone can be woken. Rules that are older than this refuse it, and everything else goes on. */
  async function syncPush() {
    const mine = await push();
    if (!mine || refusedPush === mine || devices?.get(device)?.push === mine) return;
    try {
      await cloud.transact([path('devices', device)], (found) => found && [{ path: path('devices', device), update: { push: mine } }]);
    } catch (error) {
      if (error?.problem !== 'refused') throw error;
      refusedPush = mine;
    }
  }

  /* ---------- All of it ---------- */

  async function measureClock() {
    const started = now();
    const seenBefore = devices.get(device)?.seen;
    await cloud.transact([path('devices', device)], (found) => found && [
      { path: path('devices', device), update: { seen: serverTime } },
    ]);
    measured = { at: (started + now()) / 2, doubt: (now() - started) / 2, seenBefore };
    setOffset();
  }
  function setOffset() {
    const seen = devices?.get(device)?.seen;
    if (!measured.at || !Number.isFinite(seen) || seen === measured.seenBefore) return;
    const difference = seen - measured.at;
    if (Math.abs(difference) > 24 * 365 * HOUR) return;
    offset = Math.abs(difference) > CLOCK_SLACK + measured.doubt ? Math.round(difference) : 0;
    remember();
    measured = true;
  }

  async function look() {
    if (stopped || !devices || !records || !months) return;
    if (!measured) await measureClock(); // once after starting
    if (measured !== true) return; // the time arrives with the list of devices
    let changed = await syncHistory();
    if (stopped) return;
    changed = await syncSession() || changed;
    for (const name of Object.keys(SYNCED).filter((one) => !LATER.includes(one))) {
      if (stopped) return;
      changed = await syncRecord(name) || changed;
    }
    changed = await syncEarned() || changed;
    for (const name of LATER.filter((one) => SYNCED[one])) {
      try {
        changed = await syncRecord(name) || changed;
      } catch (error) {
        if (error?.problem !== 'refused') throw error; // an account whose rules are older goes on without them
      }
    }
    if (changed) onChange();
    await syncPush();
    for (const watcher of watchers) await watcher();
  }

  let running = false;
  let again = false;
  /** Look at both sides. If something changes meanwhile, look once more. */
  async function kick() {
    again = true;
    if (running) return;
    running = true;
    while (again && !stopped) {
      again = false;
      try {
        await look();
        failures = 0;
      } catch {
        clearTimeout(retry);
        retry = later(kick, RETRY[Math.min(failures, RETRY.length - 1)]);
        failures += 1;
        again = false;
      }
    }
    running = false;
  }

  function leaveAll() {
    clearTimeout(retry);
    for (const leave of watching.splice(0)) leave();
    devices = undefined;
    records = undefined;
    months = undefined;
  }
  function stop() {
    stopped = true;
    leaveAll();
  }
  function gone(why) {
    if (stopped) return;
    stop();
    onGone(why);
  }

  /** When a connection ends, such as at the free limit, this device works alone and tries again later. */
  function problem() {
    if (stopped || !watching.length) return;
    leaveAll();
    retry = later(watch, PAUSE);
  }
  function watch() {
    if (stopped) return;
    watching.push(
      store.onSave((name) => { if (!['account', 'login', 'demo'].includes(name)) kick(); }),
      store.subscribe(kick),
      cloud.watch(home, (data) => { if (!data) gone('deleted'); }, problem),
      cloud.watchAll(`${home}/devices`, (all) => {
        devices = all;
        if (!all.has(device)) return gone('removed');
        setOffset();
        return kick();
      }, problem),
      cloud.watchAll(`${home}/records`, (all) => { records = all; kick(); }, problem),
      cloud.watchAll(`${home}/history`, (all) => { months = all; kick(); }, problem),
    );
  }

  return {
    kick,
    stop,
    start: watch,
    serverNow,
    offset: () => offset,
    also(watcher) { watchers.add(watcher); },
  };
}
