// What the pages need from the app around them. It has the same names as in the desktop app.

const waiting = new Map();
let last = 0;

export const invoke = (name, about = {}) => new Promise((done, failed) => {
  last += 1;
  waiting.set(last, { done, failed });
  window.ZakerPhone.call(last, name, JSON.stringify(about));
});
window.answered = (id, worked, result) => {
  const { done, failed } = waiting.get(id);
  waiting.delete(id);
  if (worked) done(result);
  else failed(new Error(result));
};

/** The storage and events that createStore() expects. Everything is read once and then kept here. */
export async function openStorage() {
  const records = new Map();
  const changed = new Set(); // while everything was still being read
  const listeners = new Set();
  let ready = false;
  const put = (name, text) => (text === null ? records.delete(name) : records.set(name, text));
  window.storageChanged = (name, text) => {
    put(name, text);
    if (ready) for (const listener of listeners) listener();
    else changed.add(name);
  };
  for (const [name, text] of Object.entries(await invoke('saved'))) if (!changed.has(name)) records.set(name, text);
  ready = true;

  const save = (name, text) => {
    put(name, text);
    invoke('save', { name, text }).catch((error) => console.error(error));
  };
  return {
    storage: {
      getItem: (name) => records.get(name) ?? null,
      setItem: save,
      removeItem: (name) => save(name, null),
      key: (i) => [...records.keys()][i],
      get length() { return records.size; },
    },
    events: {
      addEventListener: (type, listener) => listeners.add(listener),
      removeEventListener: (type, listener) => listeners.delete(listener),
    },
  };
}
