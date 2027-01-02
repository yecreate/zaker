// The Pomodoro: rounds of focus with breaks that start by themselves, and a long break after
// the last one. Which round comes next is worked out from the history, like the streak, so
// two tabs or devices always agree. A running session carries everything that comes after it,
// so the apps can go on without a page.
import { createSession } from './session.js';
import { mergeHistory, localDay, readRound } from './streak.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** After this long without a round, a new set begins. */
export const AWAY = 2 * 60 * MINUTE;

const finished = (history) => mergeHistory(history).filter(({ outcome }) => outcome === 'finished');

/** Only a finished round moves on. One that was left early has to be done again. */
export function nextRound(history, rounds, now) {
  const last = finished(history).filter(({ round, endedAt }) => round && endedAt <= now + AWAY).at(-1);
  return !last || now - last.endedAt > AWAY || last.round >= rounds ? 1 : last.round + 1;
}

/** What a focus that starts now needs: { length, round, rounds, rest, subject }. In a demo, minutes are seconds. */
export function planRound({ settings, history, subject, now, demo = false }) {
  const unit = demo ? 1000 : MINUTE;
  const { focusMinutes, breakMinutes, longMinutes, rounds } = settings;
  const round = nextRound(history, rounds, now);
  return {
    length: focusMinutes * unit, ...readRound({ round, rounds, rest: (round >= rounds ? longMinutes : breakMinutes) * unit, subject }),
  };
}

/** The ID of the break after a focus. Every tab and device comes to the same one, so they share one break. */
export const breakId = (id) => `${(parseInt(id[0], 16) ^ 8).toString(16)}${id.slice(1)}`;

/** The break that follows a finished focus, or nothing if that is over too, such as after a laptop slept. */
export function breakAfter({ id, kind, demo, endsAt, rest, round, rounds }, now) {
  if (kind !== 'focus' || !rest || now >= endsAt + rest) return null;
  const next = createSession({ id: breakId(id), kind: 'break', length: rest, now: endsAt, demo });
  return { ...next, seenAt: now, ...readRound({ round, rounds }) };
}

/** The break after the last round of a set. */
export const isLong = ({ kind, round, rounds }) => kind === 'break' && round !== undefined && round >= rounds;

/** When to say that a break is almost over: a minute before, unless it is too short for that. */
export function warnsAt({ kind, demo, startedAt, endsAt }) {
  const before = demo ? 1000 : MINUTE;
  return kind === 'break' && endsAt - startedAt >= 2 * before ? endsAt - before : undefined;
}

/** What Tom has to know about a break, or nothing: { ago, long, warnsIn }. */
export function breakFor(session, now) {
  if (session?.kind !== 'break') return undefined;
  const warning = warnsAt(session);
  return { ago: now - session.startedAt, long: isLong(session), warnsIn: warning === undefined ? undefined : warning - now };
}

export const roundsToday = (history, now) => finished(history).filter(({ day }) => day === localDay(now)).length;

/** Finished focus for each subject, the most this week first: { subject, week, total }. Without a subject, it is ''. */
export function subjectTimes(history, now) {
  const from = localDay(now - 6 * DAY);
  const all = new Map();
  for (const { subject = '', day, startedAt, endedAt } of finished(history)) {
    const one = all.get(subject) ?? { subject, week: 0, total: 0 };
    const time = Math.max(0, endedAt - startedAt);
    one.total += time;
    if (day >= from) one.week += time;
    all.set(subject, one);
  }
  return [...all.values()].sort((a, b) => b.week - a.week || b.total - a.total || (a.subject < b.subject ? -1 : 1));
}
