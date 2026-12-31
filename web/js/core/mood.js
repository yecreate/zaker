// Picks the one thing Tom does right now. Reactions to touch come on top, see reactions.js. Times are in milliseconds, and
// "since" and "at" values are undefined when that thing is not happening.

export const NOTICE_TIME = 400;
export const GLARE_TIME = 1500;
const TYPING_TIME = 4000; // his paws settle long before he puts the keyboard away
const WATER_TIME = 20_000;

// What he does while nothing happens: [from this idle time, pose].
const IDLE = [[120_000, 'sleeping'], [70_000, 'hanging'], [45_000, 'licking'], [20_000, 'hanging'], [0, 'sitting']];

const within = (time, length, now) => time !== undefined && now - time < length;

export function mood({ distractionSince, typedAt, breakSince, activeAt = 0 }, now) {
  if (distractionSince !== undefined) {
    return within(distractionSince, NOTICE_TIME + GLARE_TIME, now) ? 'glare' : 'longPaw';
  }
  if (within(typedAt, TYPING_TIME, now)) return 'typing';
  if (within(breakSince, WATER_TIME, now)) return 'tapStare';
  const idle = Math.max(0, now - Math.max(activeAt, typedAt ?? 0, breakSince ?? 0));
  return IDLE.find(([from]) => idle >= from)[1];
}

/** Milliseconds until time alone changes his mood. */
export function untilNextMood({ distractionSince, typedAt, breakSince, activeAt = 0 }, now) {
  const active = Math.max(activeAt, typedAt ?? 0, breakSince ?? 0);
  const moments = [
    distractionSince + NOTICE_TIME, distractionSince + NOTICE_TIME + GLARE_TIME,
    typedAt + TYPING_TIME, breakSince + WATER_TIME, ...IDLE.map(([from]) => active + from),
  ];
  return Math.min(...moments.filter((at) => at > now)) - now; // what isn't happening is never later than now
}
