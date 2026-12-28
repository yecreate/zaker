// What every touch reaction looks like. Each one only changes where he is
// heading, on top of the pose he is in, so he blends in and out of it by himself.
import { hugLine, otherTail } from './poses.js';
import { clamp, ramp } from './shapes.js';

const { sin } = Math;
const between = (age, from, to) => age >= from && age < to;
const SIDES = ['left', 'right'];
const FISH = [40, 690];

/** The same leg, lifted off the ground by bending it. */
function raised(leg, amount, sideways = 0) {
  const last = leg.line.length - 1;
  return {
    ...leg,
    stand: 0,
    inner: Math.max(leg.inner, 9),
    line: leg.line.map(([x, y], i) => [x + sideways * (i / last) ** 2, y - amount * (i / last) ** 1.6]),
  };
}

/**
 * Every act changes goal in place. It gets { look, doing (the pose he is in), age,
 * variant, side (0 is our left), hand ([x, y] of the cursor or finger), towards }.
 * Returns { speeds, marks }: parts that should be quicker or slower than usual,
 * and what floats around him.
 */
const ACTS = {
  nuzzle(goal, { variant, age, lean }) {
    goal.closed = age < 1.35 ? 1 : 0;
    goal.drop += variant === 1 ? -5 : 4;
    if (variant === 1) goal.nod -= 7;
    if (variant === 2) goal.tilt += 6 * lean;
    return { marks: { hearts: age < 0.15, sparkles: variant === 1 && age < 0.5 } };
  },

  melt(goal, { variant, age, lean }) {
    goal.closed = 1;
    goal.drop += 9;
    goal.tilt += (variant === 2 ? 7 : 4) * lean;
    if (variant === 1) goal.nod -= 6;
    return { speeds: { drop: 2 }, marks: { hearts: variant !== 1 || age > 1.2, sparkles: variant === 1, purr: variant === 2 || age > 1.5 } };
  },

  // Eyes slowly closed, a moment, and slowly half open again: how cats say they trust you.
  slowBlink(goal, { variant, age, lean }) {
    const blink = age % 3.6;
    goal.closed = blink < 1.7 ? 1 : 0.28;
    goal.gaze = [0, 0];
    goal.yaw = 0;
    goal.drop += 5;
    goal.tilt += (variant ? 5 : 2) * lean;
    return { speeds: { closed: 2.6 }, marks: { hearts: variant === 0, sparkles: variant === 1, purr: true } };
  },

  purr(goal, { variant, age, lean }) {
    goal.closed = 1;
    goal.head = [goal.head[0] + 9 * lean, goal.head[1]];
    goal.tilt += 7 * lean;
    if (variant === 1) goal.nod -= 9; // chin up
    if (variant === 2) goal.tilt += 3 * sin(age * 2.4);
    return { marks: { purr: true, hearts: variant === 0 && age > 1 } };
  },

  flick(goal, { variant, age, side }) {
    const flicks = between(age, 0.04, 0.17) || (variant === 1 && between(age, 0.34, 0.47));
    goal.ears = goal.ears.map((value, i) => (i === side ? value - (flicks ? 27 : 0) : value));
    const way = side ? 1 : -1;
    goal.gaze = [6.5 * way, -2];
    goal.closed = 0.2;
    goal.glare = 0.35;
    if (variant === 2) goal.tilt -= 5 * way;
    return { speeds: { ears: 26 } };
  },

  earsBack(goal, { variant, lean }) {
    goal.ears = [-25, -25];
    goal.glare = 0.8;
    goal.closed = 0.15;
    goal.drop += 5;
    if (variant === 1) goal.yaw -= 9 * lean;
    return { marks: { annoyed: true } };
  },

  paw(goal, { variant, age, side }) {
    const name = SIDES[side];
    const way = side ? 1 : -1;
    const up = age < 0.95;
    if (up) goal[name] = raised(goal[name], 74, variant === 2 && age > 0.3 ? 9 * sin(age * 24) : -7 * way);
    goal.glare = 0.4;
    goal.gaze = [4 * way, variant === 1 ? 5 : 2];
    if (variant === 1) goal.nod += 5;
    return { speeds: { [name]: up ? 12 : 2.6 } };
  },

  tail(goal, { look, doing, variant, age, side }) {
    if (doing !== 'sleeping') Object.assign(goal, otherTail(look, doing));
    const way = side ? 1 : -1;
    if (age > 0.25 && age < 2.4) {
      Object.assign(goal, { glare: 1, ears: variant === 2 ? [-20, -20] : [-13, -13], drop: goal.drop + 5, closed: 0 });
      goal.yaw = 9 * way;
      goal.gaze = [5 * way, 3];
    }
    const quick = age < 1.7 ? 4.6 : 3;
    return {
      speeds: { tailBase: quick, tailAngles: quick, tailSteps: quick, wrap: 7 },
      marks: { annoyed: variant === 1 && between(age, 0.5, 2.2) },
    };
  },

  belly(goal, { doing, variant, age, side, hand, towards, state }) {
    if (age < 1) {
      goal.closed = 1;
      goal.drop += 4;
      return { marks: { hearts: variant !== 1, sparkles: variant === 1 } };
    }
    if (age < 2.1) {
      const [x, y] = hand ?? [300, 500];
      const busy = doing === 'licking'; // one paw is in his mouth
      for (const [i, which] of SIDES.entries()) {
        if ((busy && i === 0) || (variant === 1 && i !== side && !busy)) continue;
        goal[which] = { line: hugLine([x, y - state.sink], which), stand: 0, inner: 9, over: 0 };
      }
      Object.assign(goal, towards([x, y]));
      goal.nod += 5;
      goal.closed = 0;
      if (variant === 2 && age > 1.4) goal.tongue = 0.8;
      return { speeds: { left: 9, right: 9, tongue: 8, closed: 9 } };
    }
    goal.closed = 0.25;
    return { speeds: { left: 3.4, right: 3.4 } };
  },

  nose(goal, { variant, age }) {
    const second = variant === 1 && between(age, 1.7, 1.95);
    if (age < 0.85) {
      Object.assign(goal, { cross: 1, gaze: [0, 0], yaw: 0, closed: 0, ears: [3, 3] });
    } else if (age < 1.15) {
      Object.assign(goal, { nod: goal.nod - 9, drop: goal.drop - 5, closed: 0.75 });
    } else if (age < 1.4 || second) {
      Object.assign(goal, { nod: goal.nod + 17, drop: goal.drop + 13, closed: 1, ears: [-9, -9] });
    } else if (variant === 2 && age < 2) {
      goal.yaw += 7 * sin((age - 1.4) * 14);
      goal.closed = 0.6;
    }
    const sneezing = between(age, 1.12, 1.6) || second;
    return {
      speeds: sneezing ? { nod: 22, drop: 20, closed: 24 } : { nod: 8, drop: 8, closed: 9 },
      marks: { sparkles: between(age, 1.18, 1.5) || second },
    };
  },

  annoyed(goal, { variant, lean }) {
    Object.assign(goal, { glare: 1, closed: 0, ears: [-18, -18], drop: goal.drop + 6, tongue: 0 });
    if (variant === 1) { // looks the other way
      goal.yaw = -13 * lean;
      goal.gaze = [-6 * lean, 0];
    }
    if (variant === 2) goal.tilt -= 5 * lean;
    return { speeds: { closed: 9 }, marks: { annoyed: true } };
  },

  wake(goal, { variant, age }) {
    goal.closed = age < 1.3 ? 0.8 : between(age, 2, 2.5) ? 1 : 0.35;
    goal.nod += 4 * (1 - ramp(age, 0.5, 2));
    if (variant) goal.tilt += 4;
    return { speeds: { curl: 2, head: 2.1, closed: 2.4, sink: 2 } };
  },

  startle(goal, { variant, age }) {
    if (age < 0.6) {
      Object.assign(goal, { closed: 0, glare: 0, ears: [6, 6], head: [goal.head[0], goal.head[1] - 13], gaze: [0, 0], breathing: 0 });
      return { speeds: { closed: 20, head: 13, ears: 20 } };
    }
    if (age < 2.3) Object.assign(goal, { closed: 0, glare: 1, ears: [-16, -16], tilt: goal.tilt + (variant ? 5 : 0) });
    return { speeds: { closed: age < 2.3 ? 9 : 2.4 }, marks: { annoyed: between(age, 0.6, 2.2) } };
  },

  // Turned away, but being won over: he looks back over his shoulder.
  shoulder(goal, { variant, age }) {
    Object.assign(goal, { headTurn: 0.33, gaze: [6, 0], closed: age > 1.6 && age % 3 < 0.9 ? 1 : 0.22 });
    if (variant) goal.tilt += 4;
    return { marks: { purr: age > 1.2 } };
  },

  ignore(goal, { look, variant, age, side }) {
    if (variant === 1) Object.assign(goal, otherTail(look, 'away'));
    else if (between(age, 0.04, 0.17) || (variant === 2 && between(age, 0.34, 0.47))) {
      goal.ears = goal.ears.map((value, i) => (variant === 2 || i === side ? value - 27 : value));
    }
    return { speeds: { ears: 24, tailBase: 5, tailAngles: 5, tailSteps: 5 }, marks: { annoyed: variant === 2 && age < 1.2 } };
  },

  // During focus: one small sign, a look at you, then a look at the timer.
  glance(goal, { variant, age, side, doing, towards }) {
    const asleep = doing === 'sleeping';
    if (age < 0.5) {
      if (variant === 1) goal.closed = age < 0.3 ? 1 : 0;
      else if (between(age, 0.04, 0.17)) goal.ears = goal.ears.map((value, i) => (i === side ? value - 20 : value));
      if (variant === 2) goal.tilt += 3;
      return { speeds: { ears: 24, closed: 11 } };
    }
    if (age < 2.2) {
      const way = age < 1.2 ? { gaze: [0, 0], yaw: 0, nod: 0, tilt: 0 } : towards(FISH);
      goal.gaze = way.gaze;
      if (!asleep) Object.assign(goal, way);
      Object.assign(goal, { closed: asleep ? 0.45 : 0, tongue: 0 });
    }
    return { speeds: { yaw: 6, nod: 6, closed: 7 } };
  },
};

const FACE = ['closed', 'glare', 'ears', 'gaze', 'tongue', 'cross', 'headTurn'];

/** Show a reaction. With still, only his face and the marks change. */
export function reactTo(goal, reaction, about) {
  const before = about.still ? { ...goal } : undefined;
  const lean = reaction.side ? 1 : -1;
  const { speeds = {}, marks = {} } = ACTS[reaction.name](goal, { ...about, ...reaction, lean });
  if (before) {
    for (const name of Object.keys(goal)) if (!FACE.includes(name)) goal[name] = before[name];
    if (reaction.name === 'flick') goal.ears = [0, 1].map((i) => (i === reaction.side ? -16 : 0));
  }
  return { speeds, marks };
}

/** His face while nothing special happens. */
export function feel(goal, feeling) {
  if (feeling === 'happy') goal.closed = Math.max(goal.closed, 0.16);
  if (feeling === 'annoyed') {
    goal.glare = Math.max(goal.glare, 0.45);
    goal.ears = goal.ears.map((value) => clamp(value - 7, -25, 25));
  }
}

export const REACTION_NAMES = Object.keys(ACTS);
