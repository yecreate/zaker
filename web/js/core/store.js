// The only file that touches browser storage. Everything else uses this small
// async API, so a synced version can replace it later without other changes.
import { readAccount, readLogin } from './account.js';
import { cleanRules } from './blocker.js';
import { cleanCat } from './cat-config.js';
import { cleanChats } from './chat.js';
import { readLock, readSynced } from './lock.js';
import { cleanNote } from './note.js';
import { readProblems } from './problems.js';
import { cleanPlanned, cleanReminders } from './reminders.js';
import { cleanRewards, readEarned } from './rewards.js';
import { readSession } from './session.js';
import { cleanSettings } from './settings.js';
import { readEntry } from './streak.js';
import { cleanTasks } from './tasks.js';
import { readInvited } from './together.js';

/**
 * Each record has a format version, upgrades[n] to turn version n into n + 1,
 * and read() to check it, which returns undefined for damaged data.
 */
export const RECORDS = {
  account: { version: 1, upgrades: {}, read: readAccount }, // which account this device belongs to
  login: { version: 1, upgrades: {}, read: readLogin }, // secret: never export or show it
  lock: { version: 1, upgrades: {}, read: readLock }, // the code for synced notes and files. Also secret
  synced: { version: 1, upgrades: {}, read: readSynced }, // the note that this device and the account last agreed on
  session: { version: 1, upgrades: {}, read: readSession },
  history: { version: 1, upgrades: {}, read: readEntry },
  demo: { version: 1, upgrades: {}, read: readEntry }, // demo sessions, kept out of the history
  cat: { version: 1, upgrades: {}, read: cleanCat },
  settings: { version: 1, upgrades: {}, read: cleanSettings },
  rules: { version: 1, upgrades: {}, read: cleanRules },
  earned: { version: 1, upgrades: {}, read: readEarned }, // achievements
  rewards: { version: 1, upgrades: {}, read: cleanRewards },
  problems: { version: 1, upgrades: {}, read: readProblems }, // errors, for a report that someone sends
  tasks: { version: 1, upgrades: {}, read: cleanTasks }, // what is studied
  reminders: { version: 1, upgrades: {}, read: cleanReminders }, // my own
  planned: { version: 1, upgrades: {}, read: cleanPlanned }, // my groups and their reminders. The phone app reads this too
  chats: { version: 1, upgrades: {}, read: cleanChats }, // how far I read each chat, on this device
  invited: { version: 1, upgrades: {}, read: readInvited }, // from a link, while someone signs in first
  note: { version: 1, upgrades: {}, read: cleanNote }, // in the place for notes, and under the cat in the apps
};

const PREFIX = 'zaker:';

function browserStorage() {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined; // Blocked by the browser's privacy settings.
  }
}

/** Storage that never fails: what cannot be saved is remembered until the tab closes. */
function reliable(storage) {
  const unsaved = new Map();
  const attempt = (action, fallback) => {
    try {
      return storage ? action() : fallback;
    } catch {
      return fallback;
    }
  };
  const saved = (name) => attempt(() => storage.getItem(name), null);
  return {
    read(name) {
      const kept = unsaved.get(name);
      const beneath = saved(name);
      if (!kept) return beneath;
      if (kept.beneath === beneath) return kept.text;
      unsaved.delete(name); // Another tab has changed it since.
      return beneath;
    },
    write(name, text) {
      unsaved.delete(name);
      const worked = attempt(() => { storage.setItem(name, text); return true; }, false);
      if (!worked) unsaved.set(name, { text, beneath: saved(name) });
      return worked;
    },
    remove(name) {
      unsaved.delete(name);
      attempt(() => storage.removeItem(name));
    },
    names: () => [...new Set([
      ...attempt(() => Array.from({ length: storage.length }, (_, i) => storage.key(i)), []),
      ...unsaved.keys(),
    ])],
  };
}

export function createStore({ storage = browserStorage(), events = globalThis, now = Date.now, records = RECORDS } = {}) {
  const area = reliable(storage);
  const savers = new Set();

  function unpack(name, text) {
    const { version, upgrades, read } = records[name];
    try {
      const saved = JSON.parse(text);
      if (!Number.isInteger(saved.version) || saved.version > version) return undefined;
      let { data } = saved;
      for (let v = saved.version; v < version; v += 1) data = upgrades[v](data);
      return read(data);
    } catch {
      return undefined;
    }
  }

  function load(name, path) {
    const text = area.read(path);
    return text === null ? undefined : unpack(name, text);
  }

  function save(name, path, data) {
    // Data that is damaged or from a newer version is moved aside, never lost.
    const old = area.read(path);
    if (old !== null && unpack(name, old) === undefined) area.write(`${PREFIX}aside:${name}:${now()}`, old);
    const worked = area.write(path, JSON.stringify({ version: records[name].version, updatedAt: now(), data }));
    for (const saver of savers) saver(name);
    return worked;
  }
  function erase(name, path) {
    area.remove(path);
    for (const saver of savers) saver(name);
  }

  const single = (name) => `${PREFIX}${name}`;
  const item = (name, id) => `${PREFIX}${name}:${id}`;

  // Saving happens straight away, before the promise is returned, so it is done
  // even if the page closes on the next line.
  return {
    get: async (name) => load(name, single(name)),
    set: async (name, data) => save(name, single(name), data),
    /** Remove a record, but only if it is still the one with this ID. */
    remove: async (name, id) => {
      if (load(name, single(name))?.id === id) erase(name, single(name));
    },

    /** Add to a list that only grows. The first entry with an ID wins. */
    add: async (name, entry) => {
      const path = item(name, entry.id);
      return load(name, path) === undefined ? save(name, path, entry) : false;
    },
    has: async (name, id) => load(name, item(name, id)) !== undefined,
    list: async (name) => area.names().filter((path) => path.startsWith(item(name, '')))
      .map((path) => load(name, path)).filter((entry) => entry !== undefined),

    /** Put an entry in a list, over the one with the same ID. Only for syncing, which knows which one is right. */
    put: async (name, entry) => save(name, item(name, entry.id), entry),
    /** When a record was last saved here, or 0. */
    async savedAt(name) {
      try {
        return Number(JSON.parse(area.read(single(name))).updatedAt) || 0;
      } catch {
        return 0;
      }
    },
    /** Forget a record, or a whole list. */
    clear: async (name) => {
      for (const path of area.names()) if (path === single(name) || path.startsWith(item(name, ''))) erase(name, path);
    },

    /** Hear about changes made by this tab. */
    onSave(saver) {
      savers.add(saver);
      return () => savers.delete(saver);
    },

    /** Hear about changes made by other tabs. */
    subscribe(listener) {
      const heard = () => listener();
      events.addEventListener?.('storage', heard);
      return () => events.removeEventListener?.('storage', heard);
    },
  };
}
