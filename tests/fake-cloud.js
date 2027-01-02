// A stand-in for the account on the server: documents, and devices that can be offline.
export const mark = {
  NOW: { mark: 'now' },
  GONE: { mark: 'gone' },
  plus: (value) => ({ mark: 'plus', value }),
  minus: (value) => ({ mark: 'minus', value }),
};
const copy = (value) => (value === undefined || value === null ? null : structuredClone(value));

export function createServer(clock) {
  const documents = new Map();
  const watchers = new Set();
  let ticks = 0;
  const server = { documents, writes: 0 };
  const fill = (value) => {
    if (value === undefined) throw new TypeError('undefined can not be saved');
    if (value?.mark === 'now') return clock() + (ticks += 1); // never the same time twice
    if (Array.isArray(value)) return value.map(fill);
    if (typeof value === 'object' && value !== null) return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v)]));
    return value;
  };
  function update(data, changes) {
    for (const [name, value] of Object.entries(changes)) {
      const parts = name.split('.');
      const last = parts.pop();
      const place = parts.reduce((inside, part) => (inside[part] ??= {}), data);
      if (value?.mark === 'gone') delete place[last];
      else if (value?.mark === 'plus') place[last] = [...new Set([...place[last], value.value])];
      else if (value?.mark === 'minus') place[last] = place[last].filter((one) => one !== value.value);
      else place[last] = fill(value);
    }
    return data;
  }
  const inside = (path) => new Map([...documents].filter(([name]) => name.startsWith(`${path}/`)
    && !name.slice(path.length + 1).includes('/')).map(([name, data]) => [name.slice(path.length + 1), copy(data)]));

  /** One device's connection. */
  server.connect = () => {
    const connection = { online: true };
    const add = (look) => {
      let before;
      const watcher = () => {
        if (!connection.online) return;
        const [text, tell] = look();
        if (text === before) return;
        before = text;
        queueMicrotask(tell);
      };
      watchers.add(watcher);
      watcher();
      return () => watchers.delete(watcher);
    };
    return Object.assign(connection, {
      setOnline(online) {
        connection.online = online;
        if (online) for (const watcher of watchers) watcher();
      },
      watch: (path, onData) => add(() => {
        const data = copy(documents.get(path));
        return [JSON.stringify(data), () => onData(data)];
      }),
      watchAll: (path, onData) => add(() => {
        const all = inside(path);
        return [JSON.stringify([...all]), () => onData(all)];
      }),
      watchWith: (path, field, value, onData) => add(() => {
        const all = new Map([...inside(path)].filter(([, data]) => data[field]?.includes(value)));
        return [JSON.stringify([...all]), () => onData(all)];
      }),
      readAll: async (path) => inside(path),
      async removeAll(paths) { await connection.transact([], () => paths.map((path) => ({ path, remove: true }))); },
      async transact(paths, change) {
        await null;
        if (!connection.online) throw new Error('offline');
        for (const { path, set, update: changes, remove } of change(...paths.map((path) => copy(documents.get(path)))) ?? []) {
          server.writes += 1;
          if (set) documents.set(path, fill(set));
          else if (remove) documents.delete(path);
          else if (documents.has(path)) documents.set(path, update(copy(documents.get(path)), changes));
          else throw new Error('refused');
        }
        for (const watcher of watchers) watcher();
      },
    });
  };
  return server;
}
