// One focus session or break. Times are absolute, so a reload, a sleeping laptop
// or a new time zone never changes when it ends.
import { readRound, readStepIns } from './streak.js';

export const MAX_LENGTH = 12 * 60 * 60 * 1000;
const isTime = (value) => Number.isFinite(value) && value > 0;

/** demo sessions run fast to show how things work, and never count for real. */
export function createSession({ id, kind = 'focus', length, now, demo = false }) {
  if (!Number.isFinite(length) || length <= 0 || length > MAX_LENGTH) throw new RangeError('Bad session length');
  if (kind !== 'focus' && kind !== 'break') throw new TypeError('Unknown session kind');
  return { id, kind, demo, startedAt: now, endsAt: now + length, seenAt: now };
}

/** Return the saved session if it makes sense, otherwise undefined. */
export function readSession(data) {
  const { id, kind, demo, startedAt, endsAt, seenAt, stepIns, round, rounds, rest, subject } = data ?? {};
  const fine = typeof id === 'string' && id !== '' && (kind === 'focus' || kind === 'break')
    && [startedAt, endsAt, seenAt].every(isTime)
    && endsAt > startedAt && endsAt - startedAt <= MAX_LENGTH;
  return fine ? {
    id, kind, demo: demo === true, startedAt, endsAt, seenAt, ...readStepIns(stepIns), ...readRound({ round, rounds, rest, subject }),
  } : undefined;
}

export const timeLeft = (session, now) => Math.max(0, session.endsAt - now);
export const isOver = (session, now) => now >= session.endsAt;

/**
 * seenAt is the last time any tab looked at the clock. If it is now earlier than
 * that, the clock was set back, so the session moves with it and the time left
 * stays the same. A jump forward looks exactly like a laptop waking up, so it
 * counts as time that passed.
 */
export function followClock(session, now) {
  const moved = Math.min(0, now - session.seenAt);
  return {
    ...session, startedAt: session.startedAt + moved, endsAt: session.endsAt + moved, seenAt: now,
  };
}
