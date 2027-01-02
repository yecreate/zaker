// What the extension remembers, in the browser's own storage for extensions. It looks like
// localStorage to createStore(), which the website and the desktop app use too.
import { createStore } from '../../web/js/core/store.js';

export const api = globalThis.browser ?? globalThis.chrome;

const PREFIX = 'zaker:';

/** Everything is read once and then kept here. What another page changes arrives by itself. */
export async function openStore() {
  const area = api.storage.local;
  const records = new Map();
  const listeners = new Set();
  const ours = ([name, text]) => name.startsWith(PREFIX) && typeof text === 'string';
  // Listening first, so nothing that changes in between is missed.
  api.storage.onChanged.addListener((changes, where) => {
    if (where !== 'local') return;
    let news = false;
    for (const [name, { newValue }] of Object.entries(changes)) {
      if (!name.startsWith(PREFIX) || records.get(name) === newValue) continue;
      news = true;
      if (newValue === undefined) records.delete(name);
      else records.set(name, newValue);
    }
    if (news) for (const listener of listeners) listener();
  });
  for (const [name, text] of Object.entries(await area.get(null)).filter(ours)) if (!records.has(name)) records.set(name, text);

  const report = (error) => console.error(error);
  return createStore({
    storage: {
      getItem: (name) => records.get(name) ?? null,
      setItem(name, text) {
        records.set(name, text);
        area.set({ [name]: text }).catch(report);
      },
      removeItem(name) {
        records.delete(name);
        area.remove(name).catch(report);
      },
      key: (i) => [...records.keys()][i],
      get length() { return records.size; },
    },
    events: {
      addEventListener: (type, listener) => listeners.add(listener),
      removeEventListener: (type, listener) => listeners.delete(listener),
    },
  });
}

/** Ask the background for something. It can be asleep, and then the browser wakes it up. */
export const ask = (message) => api.runtime.sendMessage(message);
