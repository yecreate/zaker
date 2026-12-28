// Stand-ins for the browser: shared storage, clocks and tabs.
import { createFocus } from '../web/js/core/focus.js';
import { createStore } from '../web/js/core/store.js';

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Works like localStorage. Set full to refuse new data. */
export class FakeStorage {
  #items = new Map();

  full = false;

  get length() { return this.#items.size; }

  key(index) { return [...this.#items.keys()][index] ?? null; }

  getItem(name) { return this.#items.get(name) ?? null; }

  setItem(name, text) {
    if (this.full) throw new Error('QuotaExceededError');
    this.#items.set(name, String(text));
  }

  removeItem(name) { this.#items.delete(name); }

  names() { return [...this.#items.keys()]; }
}

/** One computer: a clock that can be changed, a steady counter, and any number of tabs. */
export function createComputer(start) {
  const computer = {
    wall: new Date(start).getTime(),
    steady: 0,
    storage: new FakeStorage(),
    pass(time) { computer.wall += time; computer.steady += time; },
    /** Asleep: the clock moves on, but the browser's counter stands still. */
    sleep(time) { computer.wall += time; },
    setClock(change) { computer.wall += change; },
    openTab() {
      const store = createStore({ storage: computer.storage, events: {}, now: () => computer.wall });
      const tab = createFocus({ store, now: () => computer.wall, tick: () => computer.steady });
      tab.history = () => store.list('history');
      return tab;
    },
    /** Let time pass with the given tabs checking every second, as the page does. */
    async run(time, ...tabs) {
      for (let done = 0; done < time; done += SECOND) {
        computer.pass(SECOND);
        await Promise.all(tabs.map((tab) => tab.check()));
      }
    },
  };
  return computer;
}

/** Run something as if the computer were in another time zone. */
export async function inZone(zone, action) {
  const before = process.env.TZ;
  process.env.TZ = zone;
  try {
    return await action();
  } finally {
    if (before === undefined) delete process.env.TZ;
    else process.env.TZ = before;
  }
}
