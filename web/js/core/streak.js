// The streak and the emergency rule are worked out from history every time.
// Nothing is kept as a counter, so tabs or devices cannot count a session twice.

export const PROTECTION_PERIOD = 7 * 24 * 60 * 60 * 1000;
const OUTCOMES = ['finished', 'quit', 'emergency'];
const pad = (value, size = 2) => String(value).padStart(size, '0');

/** The date on the user's own calendar, such as 2026-12-28. */
export function localDay(time) {
  const date = new Date(time);
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function dayBefore(day) {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, date - 1)).toISOString().slice(0, 10);
}

/** The day is saved with the entry, so later travel does not rewrite the past. */
export const historyEntry = (session, outcome, endedAt) => ({
  id: session.id, startedAt: session.startedAt, endedAt, outcome, day: localDay(endedAt),
});

export function readEntry(data) {
  const { id, startedAt, endedAt, outcome, day } = data ?? {};
  const fine = typeof id === 'string' && id !== '' && Number.isFinite(startedAt) && Number.isFinite(endedAt)
    && OUTCOMES.includes(outcome) && /^\d{4}-\d{2}-\d{2}$/.test(day);
  return fine ? { id, startedAt, endedAt, outcome, day } : undefined;
}

const byTime = (a, b) => a.endedAt - b.endedAt || (a.id < b.id ? -1 : 1);

/** Join histories from several places. The same session is only kept once. */
export function mergeHistory(...histories) {
  const entries = new Map();
  for (const entry of histories.flat().sort(byTime)) {
    if (!entries.has(entry.id)) entries.set(entry.id, entry);
  }
  return [...entries.values()];
}

/** A streak is alive if its last day was today or yesterday. */
const isAlive = ({ count, lastDay }, today) => count > 0 && lastDay >= dayBefore(today);

function replay(history) {
  const state = { count: 0, lastDay: '', protectedAt: -Infinity };
  for (const { outcome, day, endedAt } of mergeHistory(history)) {
    if (outcome === 'finished') {
      if (day > state.lastDay) {
        state.count = state.lastDay === dayBefore(day) ? state.count + 1 : 1;
        state.lastDay = day;
      }
    } else if (outcome === 'emergency' && !isAlive(state, day)) {
      // No streak to save, so the protection stays available.
    } else if (outcome === 'emergency' && endedAt - state.protectedAt >= PROTECTION_PERIOD) {
      state.protectedAt = endedAt;
    } else {
      state.count = 0;
      state.lastDay = '';
    }
  }
  return state;
}

/** Days in a row with a finished session. Today does not count against the user yet. */
export function streak(history, now) {
  const state = replay(history);
  return isAlive(state, localDay(now)) ? state.count : 0;
}

/** Whether an emergency exit right now would keep the streak. */
export function protection(history, now) {
  const { protectedAt } = replay(history);
  const nextAt = protectedAt + PROTECTION_PERIOD;
  return now >= nextAt ? { available: true, nextAt: null } : { available: false, nextAt };
}

const DAY = 24 * 60 * 60 * 1000;

/**
 * The same rules for demo sessions, where every finished session is one day.
 * Returns the streak, and how many sessions until an emergency exit keeps it again.
 */
export function demoProgress(sessions) {
  let days = 0;
  const history = mergeHistory(sessions).map((entry, i) => {
    if (entry.outcome === 'finished') days += 1;
    const day = days * DAY;
    return { ...entry, endedAt: day + i, day: new Date(day).toISOString().slice(0, 10) };
  });
  const { count, protectedAt } = replay(history);
  const usedOn = Math.floor(protectedAt / DAY);
  return { streak: count, sessionsLeft: Math.max(0, usedOn + PROTECTION_PERIOD / DAY - days) };
}
