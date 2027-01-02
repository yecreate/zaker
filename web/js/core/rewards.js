// XP, levels, what they unlock, and achievements. Everything about XP is worked out from
// the history of sessions every time, like the streak, so two tabs or devices always agree.
import { bestStreak, mergeHistory } from './streak.js';

const MINUTE = 60_000;

/**
 * One finished minute of focus is 1 XP. After 4 hours in a day a minute is worth half, and after 8 hours
 * there is no more until tomorrow, so nobody overworks for it. Only XP slows down: streaks, achievements
 * and the daily goal never look at this.
 */
export const FULL_MINUTES = 240;
export const MOST_MINUTES = 480;
/** The XP for all the minutes of one day together. */
export const dayXp = (minutes) => Math.min(minutes, FULL_MINUTES)
  + Math.floor(Math.max(0, Math.min(minutes, MOST_MINUTES) - FULL_MINUTES) / 2);

const minutesOf = ({ startedAt, endedAt }) => Math.max(0, Math.floor((endedAt - startedAt) / MINUTE));
const finished = (history) => mergeHistory(history).filter(({ outcome }) => outcome === 'finished');

/**
 * All XP: { total, days: Map of day → XP, sessions: Map of session ID → { gained, pace } }.
 * The pace is how the day stood at the end of that session: 'full', 'slow' (half XP) or 'rest' (no more today).
 */
export function experience(history) {
  const minutes = new Map();
  const days = new Map();
  const sessions = new Map();
  let total = 0;
  for (const entry of finished(history)) {
    const before = minutes.get(entry.day) ?? 0;
    const after = before + minutesOf(entry);
    const gained = dayXp(after) - dayXp(before);
    minutes.set(entry.day, after);
    days.set(entry.day, dayXp(after));
    sessions.set(entry.id, { gained, pace: after >= MOST_MINUTES ? 'rest' : after > FULL_MINUTES ? 'slow' : 'full' });
    total += gained;
  }
  return { total, days, sessions };
}

/** The XP where a level starts: 0, 50, 150, 300, 500… Each level takes 50 more than the one before. */
export const levelStart = (level) => 25 * level * (level - 1);

/** { level, into, size }: how far into this level, and how much XP it takes in all. */
export function levelOf(total) {
  let level = 1;
  while (total >= levelStart(level + 1)) level += 1;
  return { level, into: total - levelStart(level), size: levelStart(level + 1) - levelStart(level) };
}

/* ---------- What levels unlock ---------- */

/** In order. Accessories that are not here were free before, and stay free. An outfit starts in its own colour. */
export const UNLOCKS = [
  { level: 2, kind: 'outfit', name: 'bowtie', colour: '#c2444c' },
  { level: 3, kind: 'prop', name: 'tea' },
  { level: 4, kind: 'outfit', name: 'glasses', colour: '#4a423c' },
  { level: 5, kind: 'room', name: 'study' },
  { level: 6, kind: 'outfit', name: 'tarboosh', colour: '#b0303a' },
  { level: 7, kind: 'prop', name: 'cactus' },
  { level: 8, kind: 'room', name: 'balcony' },
  { level: 9, kind: 'outfit', name: 'graduate', colour: '#3b4252' },
  { level: 10, kind: 'prop', name: 'books' },
  { level: 12, kind: 'room', name: 'cafe' },
  { level: 13, kind: 'prop', name: 'lamp' },
  { level: 15, kind: 'outfit', name: 'crown', colour: '#e0b04c' },
];
export const unlocksOf = (kind) => UNLOCKS.filter((unlock) => unlock.kind === kind);
/** The level something needs, which is 1 for everything that is free. */
export const levelFor = (kind, name) => UNLOCKS.find((unlock) => unlock.kind === kind && unlock.name === name)?.level ?? 1;
export const nextUnlock = (level) => UNLOCKS.find((unlock) => unlock.level > level);

/* ---------- Achievements ---------- */

const HOUR = 60;
const ROUND = 20; // minutes, so a day of 1-minute sessions is not a feat
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);

/** Whether 5 of some 7 days in a row had 2 hours of focus or more. */
function examWeek(perDay) {
  const good = [...perDay].filter(([, minutes]) => minutes >= 2 * HOUR).map(([day]) => day).sort();
  return good.some((day, i) => good[i + 4] && daysBetween(day, good[i + 4]) < 7);
}

/** In the order they are shown. Each gets the facts about all finished sessions. */
const EARNED_BY_FOCUS = {
  first: ({ sessions }) => sessions.length > 0,
  rounds: ({ rounds }) => Math.max(0, ...rounds.values()) >= 4,
  deep: ({ sessions }) => sessions.some((entry) => minutesOf(entry) >= 50),
  early: ({ sessions }) => sessions.some((entry) => {
    const hour = new Date(entry.startedAt).getHours();
    return hour >= 4 && hour < 7 && minutesOf(entry) >= ROUND;
  }),
  streak3: ({ best }) => best >= 3,
  streak7: ({ best }) => best >= 7,
  streak30: ({ best }) => best >= 30,
  exams: ({ perDay }) => examWeek(perDay),
  comeback: ({ sessions }) => sessions.some(({ day }, i) => i > 0 && daysBetween(sessions[i - 1].day, day) > 7),
  hours10: ({ total }) => total >= 10 * HOUR,
  hours50: ({ total }) => total >= 50 * HOUR,
  hours100: ({ total }) => total >= 100 * HOUR,
};
export const ACHIEVEMENTS = Object.keys(EARNED_BY_FOCUS);
/** For touching him, and kept as a surprise. What starts them is in core/reactions.js. */
export const SECRETS = ['boop', 'purr', 'gentle', 'belly', 'forgiven'];

/** The achievements that this history is enough for. */
export function achieved(history) {
  const sessions = finished(history);
  const perDay = new Map();
  const rounds = new Map();
  for (const entry of sessions) {
    perDay.set(entry.day, (perDay.get(entry.day) ?? 0) + minutesOf(entry));
    if (minutesOf(entry) >= ROUND) rounds.set(entry.day, (rounds.get(entry.day) ?? 0) + 1);
  }
  const total = sessions.reduce((sum, entry) => sum + minutesOf(entry), 0);
  const facts = { sessions, perDay, rounds, total, best: bestStreak(history) };
  return ACHIEVEMENTS.filter((id) => EARNED_BY_FOCUS[id](facts));
}

/* ---------- What is saved ---------- */

/**
 * An achievement, once earned, is kept: an early bird in Cairo is still one after moving
 * to another time zone. An ID that a newer version added is kept too.
 */
export function readEarned(data) {
  const { id, at } = data ?? {};
  return typeof id === 'string' && /^\w{1,40}$/.test(id) && Number.isFinite(at) ? { id, at } : undefined;
}

/** Around him: which prop and room are in use, and the last level that was celebrated. */
export const NO_REWARDS = { prop: 'none', room: 'none', seenLevel: 1 };
export function cleanRewards(data) {
  if (typeof data !== 'object' || data === null) return undefined;
  const known = (kind, name) => (unlocksOf(kind).some((unlock) => unlock.name === name) ? name : 'none');
  return {
    prop: known('prop', data.prop),
    room: known('room', data.room),
    seenLevel: Number.isInteger(data.seenLevel) && data.seenLevel > 0 ? data.seenLevel : NO_REWARDS.seenLevel,
  };
}
