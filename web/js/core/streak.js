// The streak and the emergency rule are worked out from history every time.
// Nothing is kept as a counter, so tabs or devices cannot count a session twice.

export const PROTECTION_PERIOD = 7 * 24 * 60 * 60 * 1000;
const OUTCOMES = ['finished', 'quit', 'emergency'];
/** A freeze is earned with every 7th day of a streak, and saves it on one missed day. */
export const FREEZE_EVERY = 7;
export const MOST_FREEZES = 2;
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

/** How many whole days lie between two dates. */
const missedBetween = (from, to) => Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / (24 * 60 * 60 * 1000)) - 1);

/** How often the cat had to step in. Never which app it was. Left out when he didn't have to. */
export const readStepIns = (value) => (Number.isInteger(value) && value > 0 ? { stepIns: Math.min(value, 9999) } : {});

export const MOST_ROUNDS = 24;
const LONGEST_REST = 60 * 60 * 1000;
const LONGEST_SUBJECT = 40;

/** What someone studies, as one tidy line. Empty when nothing is left of it. */
export const cleanSubject = (text) => (typeof text === 'string'
  ? [...text.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()].slice(0, LONGEST_SUBJECT).join('').trim() : '');

/**
 * The part of a round in a set: round 2 of 4 rounds, how long the rest after it is, and what
 * was studied. What isn't there is left out. See rounds.js.
 */
export function readRound({ round, rounds, rest, subject }) {
  const inSet = [round, rounds].every((value) => Number.isInteger(value) && value >= 1 && value <= MOST_ROUNDS);
  const about = cleanSubject(subject);
  return {
    ...(inSet ? { round, rounds } : {}),
    ...(inSet && Number.isFinite(rest) && rest > 0 && rest <= LONGEST_REST ? { rest } : {}),
    ...(about ? { subject: about } : {}),
  };
}
/** The same for the history, which doesn't need to know what came after. */
const readPart = ({ round, subject }) => {
  const { rounds, ...part } = readRound({ round, rounds: MOST_ROUNDS, subject });
  return part;
};

/** The day is saved with the entry, so later travel does not rewrite the past. */
export const historyEntry = (session, outcome, endedAt) => ({
  id: session.id, startedAt: session.startedAt, endedAt, outcome, day: localDay(endedAt), ...readStepIns(session.stepIns), ...readPart(session),
});

export function readEntry(data) {
  const { id, startedAt, endedAt, outcome, day, stepIns, round, subject } = data ?? {};
  const fine = typeof id === 'string' && id !== '' && Number.isFinite(startedAt) && Number.isFinite(endedAt)
    && OUTCOMES.includes(outcome) && /^\d{4}-\d{2}-\d{2}$/.test(day);
  return fine ? { id, startedAt, endedAt, outcome, day, ...readStepIns(stepIns), ...readPart({ round, subject }) } : undefined;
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

/**
 * A streak is alive if its last day was today or yesterday, or if there are enough
 * freezes for the days in between. They are used by themselves, because nobody who
 * is ill should have to open an app first.
 */
const isAlive = ({ count, lastDay, freezes }, today) => count > 0 && missedBetween(lastDay, today) <= freezes;

/**
 * A clock that was once set too far ahead leaves a session in the future. It doesn't count until then,
 * or no day before it would. One day is left for devices that differ and for other time zones.
 */
const untilNow = (history, now) => history.filter(({ day, endedAt }) => endedAt <= now + 24 * 60 * 60 * 1000 && day <= localDay(now + 24 * 60 * 60 * 1000));

function replay(history, now = Infinity) {
  const state = { count: 0, lastDay: '', protectedAt: -Infinity, freezes: 0, best: 0 };
  for (const { outcome, day, endedAt } of mergeHistory(now === Infinity ? history : untilNow(history, now))) {
    if (outcome === 'finished') {
      if (day > state.lastDay) {
        const alive = isAlive(state, day);
        if (alive) state.freezes -= missedBetween(state.lastDay, day);
        state.count = alive ? state.count + 1 : 1; // a frozen day saves the streak, but doesn't count
        state.lastDay = day;
        state.best = Math.max(state.best, state.count);
        if (state.count % FREEZE_EVERY === 0) state.freezes = Math.min(MOST_FREEZES, state.freezes + 1);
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
  const state = replay(history, now);
  return isAlive(state, localDay(now)) ? state.count : 0;
}

export const bestStreak = (history, now = Date.now()) => replay(history, now).best;

/** How many missed days the streak would still survive. Days missed up to now are already taken off. */
export function freezes(history, now) {
  const state = replay(history, now);
  const today = localDay(now);
  return isAlive(state, today) ? state.freezes - missedBetween(state.lastDay, today) : state.freezes;
}

/** Whether an emergency exit right now would keep the streak. */
export function protection(history, now) {
  const { protectedAt } = replay(history, now);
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
