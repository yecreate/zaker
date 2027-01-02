// Picks the one thing Tom does right now. Reactions to touch come on top, see reactions.js. Times are in milliseconds, and
// "since" and "at" values are undefined when that thing is not happening.

export const NOTICE_TIME = 400;
export const GLARE_TIME = 1500;
const TYPING_TIME = 4000; // his paws settle long before he puts the keyboard away
const WATER_TIME = 20_000;
const NAP_AFTER = 8000; // in a long break he lies down as soon as nobody needs him

// What he does over and over in a short break, after the water: [from this time, pose].
const SHORT_BREAK = [[30_000, 'sitting'], [20_000, 'licking'], [6000, 'sitting'], [0, 'stretching']];
const AGAIN = 40_000;

// What he does while nothing happens: [from this idle time, pose].
const IDLE = [[120_000, 'sleeping'], [70_000, 'hanging'], [45_000, 'licking'], [20_000, 'hanging'], [0, 'sitting']];

const within = (time, length, now) => time !== undefined && now - time < length;

const startOf = ([from]) => from;
const latest = ({ typedAt, breakSince, activeAt = 0 }) => Math.max(activeAt, typedAt ?? 0, breakSince ?? 0);

/**
 * working is whether a focus session runs. breakKind is 'short' or 'long' for the breaks between
 * rounds, and warnAt is when such a break is almost over.
 */
export function mood(signals, now) {
  const { distractionSince, typedAt, breakSince, breakKind, warnAt, working } = signals;
  if (distractionSince !== undefined) {
    return within(distractionSince, NOTICE_TIME + GLARE_TIME, now) ? 'glare' : 'longPaw';
  }
  if (within(typedAt, TYPING_TIME, now)) return 'typing';
  if (within(breakSince, WATER_TIME, now)) return 'tapStare';
  if (working) return 'working';
  const idle = Math.max(0, now - latest(signals));
  if (breakSince !== undefined && breakKind) {
    if (now >= warnAt) return 'sitting'; // wide awake, because it is nearly time
    if (breakKind === 'long') return idle >= NAP_AFTER ? 'sleeping' : 'sitting';
    const at = (now - breakSince - WATER_TIME) % AGAIN;
    return SHORT_BREAK.find(([from]) => at >= from)[1];
  }
  return IDLE.find(([from]) => idle >= from)[1];
}

/** Milliseconds until time alone changes his mood. */
export function untilNextMood(signals, now) {
  const { distractionSince, typedAt, breakSince, breakKind, warnAt } = signals;
  const active = latest(signals);
  const round = breakSince + WATER_TIME + AGAIN * Math.max(0, Math.floor((now - breakSince - WATER_TIME) / AGAIN));
  const resting = { long: [warnAt, active + NAP_AFTER], short: [warnAt, ...[...SHORT_BREAK.map(startOf), AGAIN].map((from) => round + from)] };
  const moments = [
    distractionSince + NOTICE_TIME, distractionSince + NOTICE_TIME + GLARE_TIME,
    typedAt + TYPING_TIME, breakSince + WATER_TIME, ...resting[breakKind] ?? [], ...IDLE.map(([from]) => active + from),
  ];
  return Math.min(...moments.filter((at) => at > now)) - now; // what isn't happening is never later than now
}
