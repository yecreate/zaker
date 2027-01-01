// Runs sessions: starting, finishing, quitting and the emergency exit.
// Every tab has its own copy, and they agree through the saved session. A session
// is over as soon as its ID is in the history, whichever tab wrote it.
import { advance, letGo, quitTimeLeft, startHold } from './quit.js';
import { createSession, followClock, isOver, timeLeft } from './session.js';
import { demoProgress, freezes, historyEntry, protection, streak } from './streak.js';

/** Demo sessions have a list of their own, so they can never count for real. */
export const listFor = (session) => (session.demo ? 'demo' : 'history');

/** now is the clock on the wall; tick only counts forward and cannot be set. */
export function createFocus({
  store, now = Date.now, tick = () => performance.now(), newId = () => crypto.randomUUID(),
  saveClockEvery = 5000,
}) {
  let session = null;
  let quit = null;
  let queue = Promise.resolve();
  const ended = new Set();
  const listeners = new Set();

  const state = () => ({
    session,
    timeLeft: session ? timeLeft(session, now()) : 0,
    quit: quit && { stage: quit.stage, timeLeft: quitTimeLeft(quit, tick()) },
  });
  const tell = () => listeners.forEach((listener) => listener(state()));

  function show(next) {
    if (next?.id !== session?.id) quit = null;
    session = next;
    tell();
  }

  /** One thing at a time, so a check never overwrites a session that just started. */
  function inTurn(action) {
    const result = queue.then(action);
    queue = result.catch(() => {});
    return result;
  }

  /** The screen changes first and nothing here waits, so nothing can hold it up. */
  async function end(over, outcome, endedAt) {
    ended.add(over.id);
    show(null);
    const saving = [store.remove('session', over.id)];
    if (over.kind === 'focus') saving.push(store.add(listFor(over), historyEntry(over, outcome, endedAt)));
    await Promise.allSettled(saving);
  }

  async function findRunning() {
    const saved = await store.get('session');
    if (!saved || await store.has(listFor(saved), saved.id) || ended.has(saved.id)) return null;
    return saved;
  }

  async function update() {
    const saved = await findRunning();
    if (!saved || ended.has(saved.id)) return show(null);
    const time = now();
    const current = followClock(saved, time);
    if (isOver(current, time)) return end(current, 'finished', current.endsAt);
    if (saved.id === session?.id) quit = advance(quit, tick());
    else quit = null;
    if (quit?.stage === 'done') return end(current, 'quit', time);
    if (time < saved.seenAt || time - saved.seenAt >= saveClockEvery) store.set('session', current).catch(() => {});
    return show(current);
  }

  const check = () => inTurn(update);

  return {
    state,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Call every second, when the page wakes up, and when another tab changes something. */
    check,

    /** Start a session, or join the one that is already running. */
    start: (kind, length, { demo = false } = {}) => inTurn(async () => {
      await update();
      if (session) return session;
      const next = createSession({ id: newId(), kind, length, demo, now: now() });
      await store.set('session', next);
      show(next);
      return next;
    }),

    holdQuit() {
      if (session?.kind !== 'focus' || quit) return;
      quit = startHold(tick());
      tell();
    },
    releaseQuit() {
      quit = letGo(quit);
      tell();
    },
    cancelQuit() {
      quit = null;
      tell();
    },

    /** Always works, straight away. Only the streak depends on the 7 day rule. */
    async emergencyExit() {
      const leave = (running) => {
        const time = now();
        return isOver(running, time) ? end(running, 'finished', running.endsAt) : end(running, 'emergency', time);
      };
      if (session) await leave(session);
      // This tab may have been out of date, so also leave whatever another tab started.
      const other = await findRunning().catch(() => null);
      if (other) await leave(other);
    },

    /** Breaks can be skipped freely. */
    async skipBreak() {
      if (session?.kind === 'break') await end(session);
    },

    /** The cat closed or put away something. Only how often is kept, for the weekly summary. */
    stepIn: () => inTurn(async () => {
      await update();
      if (session?.kind !== 'focus') return;
      session = { ...session, stepIns: (session.stepIns ?? 0) + 1 };
      await store.set('session', session);
    }),

    async progress() {
      const [history, demo] = await Promise.all([store.list('history'), store.list('demo')]);
      return {
        streak: streak(history, now()), freezes: freezes(history, now()), protection: protection(history, now()), demo: demoProgress(demo),
      };
    },
  };
}
