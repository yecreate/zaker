// Talks to Zaker on this computer. The browser starts a small program that comes with Zaker, and only
// that program hears what is said here. It never hears an address.
import { readSession } from '../../web/js/core/session.js';
import { cleanSettings } from '../../web/js/core/settings.js';
import { cleanCat } from '../../web/js/core/cat-config.js';
import { api } from './records.js';

const NAME = 'io.github.yecreate.zaker';
const PAW = 20_000; // longer than he ever needs

/** onChange hears about every change, with the new state or null while Zaker is closed. */
export function createApp({ onChange }) {
  let port = null;
  let state = null;
  let count = 0;
  const waiting = new Map(); // id → how it ended

  const end = (id, how) => {
    waiting.get(id)?.(how);
    waiting.delete(id);
  };
  function closed() {
    for (const id of [...waiting.keys()]) end(id, 'late');
    if (!state) return;
    state = null;
    onChange(null);
  }
  function heard(message) {
    if (message?.closed) closed();
    else if (message?.tap) end(message.tap, 'tap');
    else if (message?.late) end(message.late, 'late');
    else if (message?.state) {
      const { session, cat, settings } = message.state;
      state = { session: readSession(session) ?? null, cat: cleanCat(cat), settings: cleanSettings(settings) };
      onChange(state);
    }
  }
  const say = (message) => port?.postMessage(message);

  return {
    /** Nothing while Zaker is closed. */
    get state() { return state; },
    connect() {
      if (port) return;
      try {
        port = api.runtime.connectNative(NAME);
      } catch {
        return; // this browser can't
      }
      port.onMessage.addListener(heard);
      port.onDisconnect.addListener(() => {
        void api.runtime.lastError; // most often: Zaker isn't installed here
        port = null;
        closed();
      });
    },
    /** Ask for something: start, skip, emergency or open. */
    say: (name, more) => say({ do: name, ...more }),

    /**
     * Let his paw reach for this place on the screen. Ends with "tap" when he gets there, "late" when
     * he can't, or "gone" when it is called off. After a tap he waits for done().
     */
    reach(button) {
      count += 1;
      const id = `${Date.now()}-${count}`;
      const how = new Promise((done) => {
        waiting.set(id, done);
        setTimeout(() => end(id, 'late'), PAW);
      });
      say({ do: 'reach', id, button });
      return { how, stop: () => { say({ do: 'gone', id }); end(id, 'gone'); }, done: () => say({ do: 'gone', id }) };
    },
  };
}
