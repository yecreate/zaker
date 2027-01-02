// Reminders to study: my own, and the ones of my groups. Each is a time of day, once, every day
// or every week. Who shows them when they are due is up to the page or the phone.
import { isSessionId } from './account.js';
import { cleanName } from './cat-config.js';
import { cleanLine } from './chat.js';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
export const EVERY = ['once', 'day', 'week'];
export const MOST_OWN = 10;
export const MOST_PLANS = 3; // of one person in one group
const TEXT = 60;
/** A laptop that was asleep doesn't come with yesterday's reminders. */
const LATE = 10 * MINUTE;

/** { id, text, at, every }: at is the first time, in milliseconds. */
export function readReminder(data) {
  const { id, text, at, every } = data ?? {};
  const clean = cleanLine(text, TEXT);
  if (!isSessionId(id) || !clean || !Number.isInteger(at) || at <= 0 || at > 8e12 || !EVERY.includes(every)) return undefined;
  return { id, text: clean, at, every };
}
export const readReminders = (list, most) => (Array.isArray(list) ? list : []).slice(0, most).map(readReminder).filter(Boolean);

/** The next time after a moment, or undefined. At the same time of day, also when the clocks change. */
export function nextTime({ at, every }, after) {
  if (at > after) return at;
  if (every === 'once') return undefined;
  const step = every === 'day' ? 1 : 7;
  const next = new Date(at);
  const start = next.getDate();
  const skipped = Math.max(0, Math.floor((after - at) / (step * DAY)) - 1);
  for (let n = skipped; n < skipped + 4; n += 1) {
    const time = new Date(at);
    time.setDate(start + n * step);
    if (time.getTime() > after) return time.getTime();
  }
  return undefined;
}

/**
 * From what someone chose to a time. day: 'today', 'tomorrow', 'daily' or a weekday from 0 (Sunday).
 * Returns { at, every }, or undefined if today's time is over.
 */
export function timeFrom({ day, hour, minute }, now) {
  const time = new Date(now);
  time.setHours(hour, minute, 0, 0);
  const move = (days) => time.setDate(time.getDate() + days);
  if (day === 'today') return time.getTime() > now ? { at: time.getTime(), every: 'once' } : undefined;
  if (day === 'tomorrow') {
    move(1);
    return { at: time.getTime(), every: 'once' };
  }
  if (day === 'daily') {
    if (time.getTime() <= now) move(1);
    return { at: time.getTime(), every: 'day' };
  }
  move((Number(day) - time.getDay() + 7) % 7);
  if (time.getTime() <= now) move(7);
  return { at: time.getTime(), every: 'week' };
}

/** My own, as they are saved and synced. What is over goes. */
export function cleanReminders(data) {
  return Array.isArray(data?.list) ? { list: readReminders(data.list, MOST_OWN) } : undefined;
}
/** The groups of this device's account with their reminders, kept here so they also come without internet. */
export function cleanPlanned(data) {
  if (!Array.isArray(data?.groups)) return undefined;
  return { groups: data.groups.slice(0, 50).filter((group) => isSessionId(group?.id))
    .map(({ id, name, list }) => ({ id, name: cleanName(name), list: readReminders(list, 8 * MOST_PLANS) })) };
}

/** A group's reminders, the next one first. Everyone keeps theirs under their own ID. */
export function readPlans(plans, { who, uid, now }) {
  return who.flatMap((by) => readReminders(plans?.[by], MOST_PLANS).map((one) => ({ ...one, by, mine: by === uid })))
    .map((one) => ({ ...one, next: nextTime(one, now) })).filter(({ next }) => next).sort((a, b) => a.next - b.next);
}

/** What came due between two looks at the clock: [{ id, text, group }]. group is a name, or '' for my own. */
export function dueBetween({ own, planned }, from, to) {
  const all = [
    ...(own?.list ?? []).map((one) => ({ ...one, group: '' })),
    ...(planned?.groups ?? []).flatMap(({ name, list }) => list.map((one) => ({ ...one, group: name }))),
  ];
  const start = Math.max(from, to - LATE);
  return all.filter((one) => (nextTime(one, start) ?? Infinity) <= to).map(({ id, text, group }) => ({ id, text, group }));
}

/** Looks at the clock now and then, and tells about each reminder once. onDue({ id, text, group }) */
export function createReminding({ store, onDue, busy = () => false, now = Date.now, every = 15_000 }) {
  let before = now();
  const look = async () => {
    const time = now();
    const from = before;
    before = time;
    if (time <= from) return; // the clock was set back
    const [own, planned] = await Promise.all([store.get('reminders'), store.get('planned')]);
    // Who is already focusing doesn't need to be told.
    if (!busy()) for (const one of dueBetween({ own, planned }, from, time)) onDue(one);
  };
  const clock = every && setInterval(() => look().catch(() => {}), every);
  return { look, stop: () => clearInterval(clock) };
}
