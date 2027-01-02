// The small things he does by himself: blinking, flicking an ear, moving his tail,
// breathing in his sleep and swinging his paws over an edge.
//
// On a web page he is lively. On a desktop he stays all day, so there he is restful:
// one small habit at a time with long rests between them, when nothing is drawn.
import { clamp } from './shapes.js';

const { PI, acos, ceil, cos, floor, sin } = Math;

const LENGTHS = { blink: 0.95, ear: 0.55, tail: 3.4 }; // seconds each takes
const BREATH = 4.4;
const SWING = 3.6;

/** Each habit has its own clock, and he never stops breathing. */
function livelyHabits(random) {
  const waits = { blink: [3.5, 8.5], ear: [6, 17], tail: [3, 8] };
  const habits = {};
  const plan = (name, from) => {
    const [least, most] = waits[name];
    const start = from + least + random() * (most - least);
    habits[name] = { start, end: start + LENGTHS[name], side: random() < 0.5 ? 0 : 1 };
  };
  Object.keys(LENGTHS).forEach((name) => plan(name, 0));
  const repeat = (strength, time, length) => (strength > 0.001 ? { turn: time / length, much: 1 } : undefined);
  return {
    progress(name, time) {
      const { start, end } = habits[name];
      if (time >= end) plan(name, time);
      return time >= start && time < end ? { at: (time - start) / (end - start), side: habits[name].side } : undefined;
    },
    /** Move his tail soon, because something annoys him. */
    annoyed: (time) => plan('tail', time - waits.tail[0] - 1),
    breath: (strength, time) => repeat(strength, time, BREATH),
    swing: (strength, time) => repeat(strength, time, SWING),
    /** Seconds until the next drawing. */
    wait(time, { breathing, swinging }) {
      const cycling = breathing + swinging > 0.001;
      return cycling ? 0 : Math.max(0, Math.min(...Object.values(habits).map(({ start }) => start)) - time);
    },
  };
}

/**
 * One thing at a time, completely still in between. A window with a hard edge has to be cut
 * out again for every drawing, so there he breathes in fewer of them.
 */
function restfulHabits(random, hardEdge) {
  const RESTS = { awake: [15, 26], asleep: [40, 80], breath: [10, 13], swing: [12, 20] };
  const AWAKE = ['blink', 'ear', 'blink', 'tail', 'blink'];
  const ASLEEP = ['ear', 'tail'];
  const SWINGS = 2; // there and back, growing and fading
  const breathSteps = () => (hardEdge() ? 3 : 5); // drawings on the way up, and again on the way down: he moves only a pixel or two
  const between = ([least, most]) => least + random() * (most - least);
  const cycles = {}; // when the current or next breath and swing begin
  let habit;
  const begin = (name, start) => { habit = { name, start, end: start + LENGTHS[name], side: random() < 0.5 ? 0 : 1 }; };
  function planNext(time, asleep) {
    const names = asleep ? ASLEEP : AWAKE;
    begin(names[Math.min(names.length - 1, floor(random() * names.length))], time + between(asleep ? RESTS.asleep : RESTS.awake));
  }
  planNext(0, false);

  /** Seconds into one slow movement, or undefined while he rests from it. */
  function cycle(name, strength, time, length) {
    if (strength < 0.001) {
      delete cycles[name];
      return undefined;
    }
    cycles[name] ??= time + 1;
    if (time >= cycles[name] + length) cycles[name] = time + between(RESTS[name]);
    return time >= cycles[name] ? time - cycles[name] : undefined;
  }
  /** While he only breathes, wait until the next drawing would look different. */
  function nextBreathDrawing(time) {
    const at = (time - cycles.breath) / BREATH; // 0 to 1
    const high = 0.5 - 0.5 * cos(at * PI * 2);
    const up = at < 0.5;
    const steps = breathSteps();
    const next = clamp((up ? floor(high * steps + 1.001) : ceil(high * steps - 1.001)) / steps);
    const when = acos(1 - 2 * next) / (PI * 2);
    return Math.max(0.05, ((up ? when : 1 - when) - at) * BREATH);
  }
  return {
    progress(name, time, asleep) {
      if (time >= habit.end) planNext(time, asleep);
      const { start, end, side } = habit;
      return habit.name === name && time >= start ? { at: (time - start) / (end - start), side } : undefined;
    },
    annoyed: (time) => begin('tail', time - 1),
    breath(strength, time) {
      const at = cycle('breath', strength, time, BREATH);
      return at === undefined ? undefined : { turn: at / BREATH, much: 1 };
    },
    swing(strength, time) {
      const at = cycle('swing', strength, time, SWING * SWINGS);
      return at === undefined ? undefined : { turn: at / SWING, much: sin((PI * at) / (SWING * SWINGS)) ** 2 };
    },
    wait(time) {
      const { breath = Infinity, swing = Infinity } = cycles;
      if (time >= habit.start || time >= swing) return 0;
      const soonest = Math.min(habit.start, swing) - time;
      return Math.min(soonest, time >= breath ? nextBreathDrawing(time) : breath - time);
    },
  };
}

/**
 * How he works beside you during focus: he types a little, thinks, and types again. In between
 * nothing has to be drawn, and a restful Tom thinks longer.
 */
export function createWork({ restful = false, random = Math.random } = {}) {
  const THINKS = restful ? [14, 30] : [3, 8];
  const TYPES = [2, 5];
  const KEY = [0.2, 0.5];
  const between = ([least, most]) => least + random() * (most - least);
  let next; // the next key
  let until; // the end of typing
  return {
    /** Whether he presses a key now. */
    strikes(time) {
      if (next === undefined || time - next > THINKS[1]) { // he only just sat down to it
        next = time + 1.2;
        until = next + between(TYPES);
      }
      if (time < next) return false;
      next = time + between(KEY);
      if (next > until) {
        next = time + between(THINKS);
        until = next + between(TYPES);
      }
      return true;
    },
    /** Seconds until the next key. */
    wait: (time) => Math.max(0, next - time),
  };
}

export const createHabits = ({ restful = false, random = Math.random } = {}) => (
  restful ? restfulHabits(random, restful.hardEdge ?? (() => false)) : livelyHabits(random));
