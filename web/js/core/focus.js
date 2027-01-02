// Runs sessions: starting, finishing, quitting and the emergency exit.
// Every tab has its own copy, and they agree through the saved session. A session
// is over as soon as its ID is in the history, whichever tab wrote it.
import { makeId } from './id.js';
import { advance, letGo, quitTimeLeft, startHold } from './quit.js';
import { breakAfter, planRound } from './rounds.js';
import { createSession, followClock, isOver, timeLeft } from './session.js';
import { DEFAULT_SETTINGS } from './settings.js';
import { demoProgress, freezes, historyEntry, protection, streak } from './streak.js';
import { currentSubject } from './tasks.js';

/** Demo sessions have a list of their own, so they can never count for real. */
export const listFor = (session) => (session.demo ? 'demo' : 'history');

/** now is the clock on the wall; tick only counts forward and cannot be set. */
export function createFocus({
  store, now = Date.now, tick = () => performance.now(), newId = makeId,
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
    // The break starts by itself, where the focus ended. It takes its place, so there is never nothing in between.
    const next = outcome === 'finished' ? breakAfter(over, now()) : null;
    show(next);
    const saving = [next ? store.set('session', next) : store.remove('session', over.id)];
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

  async function plan({ demo = false } = {}) {
    const [settings = DEFAULT_SETTINGS, history, tasks] = await Promise.all([
      store.get('settings'), store.list(demo ? 'demo' : 'history'), store.get('tasks'),
    ]);
    return planRound({ settings, history, subject: currentSubject(tasks), now: now(), demo });
  }
  async function begin(demo, about) {
    await update();
    if (session) return session;
    const { kind = 'focus', length, ...part } = await about();
    const next = { ...createSession({ id: newId(), kind, length, demo, now: now() }), ...part };
    await store.set('session', next);
    show(next);
    return next;
  }

  return {
    state,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    /** Call every second, when the page wakes up, and when another tab changes something. */
    check,

    /** Start a session, or join the one that is already running. */
    start: (kind, length, { demo = false } = {}) => inTurn(() => begin(demo, () => ({ kind, length }))),

    /** What the next round would be: { length, round, rounds, rest, subject }. */
    plan,
    /** Start the next round of focus. Its break follows by itself. */
    startRound: ({ demo = false } = {}) => inTurn(() => begin(demo, () => plan({ demo }))),
    /** A short break that someone wants now. */
    startBreak: ({ demo = false } = {}) => inTurn(() => begin(demo, async () => {
      const { breakMinutes } = await store.get('settings') ?? DEFAULT_SETTINGS;
      return { kind: 'break', length: breakMinutes * (demo ? 1000 : 60_000) };
    })),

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
