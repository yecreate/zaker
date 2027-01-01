// Talks to the browser extension. It hears about the session, and asks for Tom's paw when a blocked
// website is in front. Which website that is, only the browser knows.
const ENDS = 3000; // how long a browser may take to close a tab

export function createBrowser({ invoke, onAsk, onReach }) {
  const tell = (id, message) => invoke('tell_browser', { id, message }).catch((error) => console.error(error));
  const tabs = new Map(); // what has to go: name → { window, button, … }, like a window in guard.js
  const here = new Set();
  let now;

  function forget(name) {
    tabs.get(name)?.gone();
    tabs.delete(name);
  }
  window.browserSays = (id, message) => {
    const { do: what, id: request, button } = message;
    const name = `${id} ${request}`;
    if (what === 'hello') {
      here.add(id);
      if (now) tell(id, { state: now });
    } else if (what === 'bye') {
      here.delete(id);
      for (const [other, tab] of tabs) if (tab.browser === id) forget(other);
    } else if (what === 'gone') forget(name);
    else if (what === 'reach') {
      if (typeof request !== 'string' || !Array.isArray(button) || button.length !== 2 || !button.every(Number.isInteger)) return;
      let gone;
      const closed = new Promise((done) => { gone = done; });
      tabs.set(name, {
        window: name,
        browser: id,
        button,
        gone,
        stays: async () => tabs.has(name),
        /** He tapped, so the browser closes it. Says whether it did. */
        async put() {
          tell(id, { tap: request });
          const answer = await Promise.race([closed.then(() => true), new Promise((done) => { setTimeout(done, ENDS, false); })]);
          forget(name);
          return answer;
        },
        /** He couldn't get there, so the browser finds another way. */
        giveUp() {
          tell(id, { late: request });
          forget(name);
        },
      });
      onReach();
    } else onAsk(what, message);
  };

  return {
    open: () => [...tabs.values()],
    /** Tell every browser what changed. */
    show({ session, cat, settings }) {
      const next = { session: session && { ...session, seenAt: session.startedAt }, cat, settings };
      if (JSON.stringify(next) === JSON.stringify(now)) return;
      now = next;
      tell(null, { state: now });
    },
  };
}
