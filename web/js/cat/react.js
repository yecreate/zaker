// What touching him looks like. Everything here only changes where he is heading,
// on top of the pose he is in, so he blends in and out of it by himself.
import { onCanvas } from './head.js';
import { tailShape } from './parts.js';
import { hugLine, liftedTail, otherTail } from './poses.js';
import { clamp, mix, ramp } from './shapes.js';

const { cos, hypot, sin } = Math;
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

/** How far a point is from the middle of his head and of his body, from -1 to 1. */
function offsets(state, [x, y]) {
  const [hx, hy] = onCanvas(state, [300, 280]);
  return {
    headX: clamp((x - hx) / 119, -1, 1),
    headY: clamp((y - hy - state.sink) / 97, -1, 1),
    bodyX: clamp((x - 300) / 150, -1, 1),
  };
}
/** His eyes on a point that may be on his own nose or tail. */
function eyesOn(state, [x, y]) {
  const [ex, ey] = onCanvas(state, [300, 250]);
  const [dx, dy] = [x - ex, y - ey - state.sink];
  const far = hypot(dx, dy, 70);
  return { gaze: [(7 * dx) / far, (4.8 * dy) / far], yaw: (11 * dx) / hypot(dx, dy, 150), nod: (8 * dy) / hypot(dx, dy, 220) };
}

/* ---------- Petting: areas that blend ---------- */

/**
 * What each area does at full strength. likes goes from 1, enjoying it, to -1 when
 * he is stroked the wrong way, so leaning towards your hand becomes leaning away.
 * out is the way the touched side points, and headX, headY and bodyX say how far
 * the exact point is from his middle.
 */
const PETTED = {
  forehead: ({ headX, likes }) => ({ x: 7 * headX * likes, y: -6 * likes, tilt: 5 * headX * likes, nod: -4 * likes, closed: 1 }),
  crown: ({ headX, likes }) => ({ x: 6 * headX * likes, drop: 9 * likes, tilt: 6 * headX * likes, ears: [-11, -11], closed: 1 }),
  cheek: ({ headX, headY, out, likes }) => ({
    x: (3 * out + 7 * headX) * likes, y: 4 * headY * likes, tilt: (2 * out + 7 * headX) * likes, closed: 1, purr: 1,
  }),
  chin: ({ headX, likes }) => ({ x: 5 * headX * likes, y: -5 * likes, tilt: 5 * headX * likes, nod: -9 * likes, closed: 1, purr: 1 }),
  earBase: ({ headX, side, out, likes }) => ({
    x: 5 * headX * likes, y: -3 * likes, tilt: (4 * out + 5 * headX) * likes, ears: side ? [0, -9] : [-9, 0], closed: 1, purr: 0.6,
  }),
  chest: ({ bodyX, likes }) => ({ y: -5 * likes, nod: -5 * likes, lean: 9 * bodyX * likes, closed: 1, blinks: true }),
  belly: ({ bodyX, likes }) => ({ drop: 4, lean: 9 * bodyX * likes, closed: 0.85 }),
  flank: ({ bodyX, out, likes }) => ({ lean: (5 * out + 9 * bodyX) * likes, tilt: 4 * out * likes, closed: 0.75, purr: 0.5 }),
  back: ({ bodyX, likes }) => ({ drop: 9 * likes, lean: 9 * bodyX * likes, closed: 0.9, purr: 1 }),
  tailBase: ({ bodyX, likes }) => ({ lean: 5 * bodyX * likes, tailUp: 1, closed: 0.5, purr: 0.4 }),
  // What he only puts up with, or doesn't like: he moves away from it.
  leg: ({ side, out }) => ({ lean: -9 * out, raise: side ? [0, 9] : [9, 0], closed: 0.12 }),
  whiskers: ({ out }) => ({ x: -4 * out, yaw: -8 * out, closed: 0.25 }),
  earTip: ({ out, side }) => ({ x: -3 * out, tilt: -3 * out, ears: side ? [0, -7] : [-7, 0], closed: 0.12 }),
  nose: () => ({}),
  paw: ({ out }) => ({ lean: -5 * out }),
  foot: ({ out }) => ({ lean: -4 * out }),
  tailMiddle: ({ out }) => ({ lean: -4 * out, glare: 0.3 }),
  tailTip: ({ out }) => ({ lean: -3 * out, glare: 0.2 }),
};
const LIKED = ['forehead', 'crown', 'cheek', 'chin', 'earBase', 'chest', 'belly', 'flank', 'back', 'tailBase'];
const ADDED = ['x', 'y', 'tilt', 'nod', 'yaw', 'drop', 'lean', 'purr', 'tailUp', 'glare'];

/** Blend everything he feels right now into goal. Returns { speeds, marks } like reactTo(). */
function petHim(goal, { areas: all, age, variant, grain }, { look, doing, state, still }) {
  // Without motion there is no blending either: his face changes once, and back once.
  const strongest = all.reduce((best, area) => (area.strength > best.strength ? area : best));
  if (still && strongest.strength < 0.5) return {};
  const areas = still ? [{ ...strongest, strength: 1 }] : all;
  const total = areas.reduce((sum, { strength }) => sum + strength, 0);
  const share = 1 / Math.max(1, total);
  const much = Math.min(1, total);
  const wrong = ramp(-grain, 0.15, 0.7);
  const likes = 1 - 2 * wrong;
  const sum = { ears: [0, 0], raise: [0, 0], closed: 0, blinks: 0, liked: 0, gaze: [0, 0], lookX: 0, lookY: 0 };
  for (const name of ADDED) sum[name] = 0;

  for (const { area, side, at, strength } of areas) {
    const by = strength * share;
    const felt = PETTED[area]({ ...offsets(state, at), side, out: side ? 1 : -1, likes });
    for (const name of ADDED) sum[name] += by * (felt[name] ?? 0);
    for (const i of [0, 1]) {
      sum.ears[i] += by * (felt.ears?.[i] ?? 0);
      sum.raise[i] += by * (felt.raise?.[i] ?? 0);
    }
    sum.closed += by * (felt.closed ?? 0);
    if (felt.blinks) sum.blinks += by;
    if (LIKED.includes(area)) sum.liked += by;
    const { gaze, yaw, nod } = eyesOn(state, at);
    sum.gaze = sum.gaze.map((value, axis) => value + by * gaze[axis]);
    sum.lookX += by * yaw;
    sum.lookY += by * nod;
  }

  // First he looks at the spot, then he leans and closes his eyes.
  const leans = still ? 1 : ramp(age, 0.15, 0.6);
  const enjoys = still ? 1 : ramp(age, 0.3, 0.65);
  const looks = 1 - (sum.liked / (much || 1)) * enjoys;
  // After a while his eyes slowly open halfway and close again, which is how cats say they trust you.
  const trusting = (age > 3 || sum.blinks > 0.5 * much) && !still && age % 3.6 > 2;
  const closed = (trusting ? 0.3 : 1) * (1 - 0.9 * wrong) * enjoys;

  goal.gaze = goal.gaze.map((value, axis) => mix(value, sum.gaze[axis], much));
  goal.yaw = mix(goal.yaw, sum.lookX * looks, much) + sum.yaw * leans;
  goal.nod += sum.lookY * looks + sum.nod * leans;
  goal.head = [goal.head[0] + sum.x * leans, goal.head[1] + sum.y * leans];
  goal.tilt += sum.tilt * leans * (variant === 1 ? 1.25 : 1) + (variant === 2 && !still ? 1.6 * sum.liked * leans * sin(age * 1.7) : 0);
  goal.drop += sum.drop * leans;
  goal.lean += sum.lean * leans;
  goal.closed = Math.max(goal.closed * (1 - much), sum.closed * closed);
  goal.glare = Math.max(goal.glare, sum.glare, 0.8 * wrong * much);
  goal.ears = goal.ears.map((value, i) => clamp(value + sum.ears[i] - 13 * wrong * much, -25, 25));
  for (const [i, side] of SIDES.entries()) {
    if (sum.raise[i] > 0.05 && !(i === 0 && state.washing > 0.02)) goal[side] = raised(goal[side], sum.raise[i] * leans);
  }
  const speeds = { closed: trusting ? 2.6 : 4.5 };
  if (sum.tailUp > 0.3 && !still && doing !== 'sleeping' && doing !== 'away') {
    const up = goal.wrap > 0.5 ? liftedTail(look) : goal;
    const count = up.tailAngles.length;
    // Every step turns a little towards straight up, most at the tip.
    const upwards = (angle) => clamp(Math.atan2(-cos(angle), -sin(angle)), -0.5, 0.5);
    Object.assign(goal, {
      tailBase: up.tailBase, tailSteps: up.tailSteps, wrap: up.wrap,
      tailAngles: up.tailAngles.map((angle, i) => angle + 0.4 * upwards(angle) * ((i + 1) / count) ** 2),
    });
    Object.assign(speeds, { tailBase: 2, tailAngles: 2, tailSteps: 2 });
  }

  const happy = sum.liked * (1 - 2 * wrong);
  return {
    speeds,
    marks: {
      hearts: happy > 0.5 && (still || age > 0.45),
      purr: still || age > 0.5 ? clamp(sum.purr * (1 - 2 * wrong)) : 0,
      annoyed: wrong > 0.75 && much > 0.5,
    },
  };
}

/* ---------- Reactions with a beginning and an end ---------- */

/**
 * Every act changes goal in place. It gets { look, doing (the pose he is in), age,
 * variant, side (0 is our left), out (-1 or 1, the same side), at (the touched
 * point), hand ([x, y] of the cursor or finger), towards }.
 * Returns { speeds, marks }: parts that should be quicker or slower than usual,
 * and what appears at the touched point.
 */
const ACTS = {
  flick(goal, { variant, age, side, out }) {
    const flicks = between(age, 0.04, 0.17) || (variant === 1 && between(age, 0.34, 0.47));
    goal.ears = goal.ears.map((value, i) => (i === side ? value - (flicks ? 27 : 0) : value));
    goal.gaze = [6.5 * out, -2];
    goal.closed = 0.2;
    goal.glare = 0.35;
    if (age > 0.2) goal.head = [goal.head[0] - 5 * out, goal.head[1]];
    if (variant === 2) goal.tilt -= 5 * out;
    return { speeds: { ears: 26 } };
  },

  earsBack(goal, { variant, out }) {
    goal.ears = [-25, -25];
    goal.glare = 0.8;
    goal.closed = 0.15;
    goal.drop += 5;
    goal.head = [goal.head[0] - 5 * out, goal.head[1]];
    if (variant === 1) goal.yaw -= 9 * out;
    return { marks: { annoyed: true } };
  },

  // That side twitches, and he turns his face away from it.
  whiskers(goal, { variant, age, side, out }) {
    const twitches = between(age, 0.03, 0.15) || between(age, 0.27, 0.39) || (variant === 1 && between(age, 0.8, 0.92));
    goal.whiskers = goal.whiskers.map((value, i) => (i === side && twitches ? 15 : value));
    goal.gaze = [5 * out, 2];
    goal.closed = age < 0.3 ? 0.1 : 0.35;
    goal.glare = 0.3;
    if (age > 0.25) {
      goal.yaw = -12 * out;
      goal.head = [goal.head[0] - 5 * out, goal.head[1]];
    }
    return { speeds: { whiskers: 26, yaw: 5 } };
  },

  paw(goal, { variant, age, side, out }) {
    const name = SIDES[side];
    const up = age < 0.95;
    if (up) {
      goal[name] = raised(goal[name], 74, variant === 2 && age > 0.3 ? 9 * sin(age * 24) : -7 * out);
      goal.lean -= 6 * out;
    }
    goal.glare = 0.4;
    goal.gaze = [4 * out, variant === 1 ? 5 : 2];
    if (variant === 1) goal.nod += 5;
    return { speeds: { [name]: up ? 12 : 2.6 } };
  },

  // Curls one hind foot and pulls it back, then slowly stretches it out again.
  foot(goal, { variant, age, side, out }) {
    const away = age < 1.15;
    if (away) {
      const wiggle = variant === 1 && age > 0.4 ? 0.12 * sin(age * 16) : 0;
      goal.feet = goal.feet.map((value, i) => (i === side ? 1 + wiggle : value));
      goal.lean -= 5 * out;
    }
    Object.assign(goal, { closed: 0.1, glare: 0.45, gaze: [5 * out, 4.5], tongue: 0, nod: goal.nod - 4 });
    return { speeds: { feet: away ? 10 : 2.6, tongue: 14 } };
  },

  tail(goal, { look, doing, variant, age, out }) {
    if (doing !== 'sleeping') Object.assign(goal, otherTail(look, doing));
    if (age > 0.25 && age < 2.4) {
      Object.assign(goal, { glare: 1, ears: variant === 2 ? [-20, -20] : [-13, -13], drop: goal.drop + 5, closed: 0 });
      goal.yaw = 9 * out;
      goal.gaze = [5 * out, 3];
    }
    const quick = age < 1.7 ? 4.6 : 3;
    return {
      speeds: { tailBase: quick, tailAngles: quick, tailSteps: quick, wrap: 7 },
      marks: { annoyed: variant === 1 && between(age, 0.5, 2.2) },
    };
  },

  // Only the last third moves, to the side that is further from the touch.
  tailTip(goal, { look, state, variant, age, out, at }) {
    const count = goal.tailAngles.length;
    const twitches = between(age, 0.04, 0.42) || (variant === 1 && between(age, 0.75, 1));
    if (twitches) {
      const { line } = tailShape(look, state);
      const [fx, fy] = line[Math.round(count * 0.66)];
      const [tx, ty] = line.at(-1);
      const [ax, ay] = [tx - (at?.[0] ?? tx), ty + state.sink - (at?.[1] ?? ty)];
      const way = goal.wrap > 0.5 || (fy - ty) * ax + (tx - fx) * ay >= 0 ? 1 : -1;
      goal.tailAngles = goal.tailAngles.map((angle, i) => angle + 0.95 * way * ramp((i + 1) / count, 0.62, 1.1));
    }
    goal.gaze = [5 * out, 4.5];
    goal.glare = 0.35;
    goal.closed = 0.15;
    if (age > 0.2) goal.yaw += 6 * out;
    const quick = twitches ? 11 : 3.4;
    return { speeds: { tailAngles: goal.tailAngles.map((_, i) => ((i + 1) / count > 0.6 ? quick : 3)) } };
  },

  belly(goal, { doing, variant, age, side, hand, at, towards, state, bodyX }) {
    if (age < 1) {
      goal.closed = age < 0.25 ? 0.3 : 1;
      goal.drop += 4;
      goal.lean += 9 * bodyX;
      return { marks: { hearts: age > 0.3 } };
    }
    if (age < 2.1) {
      const [x, y] = hand ?? at ?? [300, 500];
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

  annoyed(goal, { variant, out, headX, bodyX, onHead }) {
    Object.assign(goal, { glare: 1, closed: 0, ears: [-18, -18], drop: goal.drop + 6, tongue: 0 });
    // Away from your hand, more when it is further from his middle.
    if (onHead) goal.head = [goal.head[0] - 9 * headX, goal.head[1]];
    else goal.lean -= 9 * bodyX;
    if (variant === 1) { // looks the other way
      goal.yaw = -13 * out;
      goal.gaze = [-6 * out, 0];
    }
    if (variant === 2) goal.tilt -= 5 * out;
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
    return { marks: { purr: age > 1.2 ? 1 : 0 } };
  },

  ignore(goal, { look, variant, age, side }) {
    if (variant === 1) Object.assign(goal, otherTail(look, 'away'));
    else if (between(age, 0.04, 0.17) || (variant === 2 && between(age, 0.34, 0.47))) {
      goal.ears = goal.ears.map((value, i) => (variant === 2 || i === side ? value - 27 : value));
    }
    return { speeds: { ears: 24, tailBase: 5, tailAngles: 5, tailSteps: 5 }, marks: { annoyed: variant === 2 && age < 1.2 } };
  },

  // During focus, for those who want him calm: one small sign, a look at you, then at the timer.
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

/** Run change() on goal. With still, only his face may differ afterwards. */
function facial(goal, still, change) {
  const before = still ? { ...goal } : undefined;
  const result = change();
  if (before) for (const name of Object.keys(goal)) if (!FACE.includes(name)) goal[name] = before[name];
  return result;
}

/** Show a reaction. With still, only his face and the marks change. */
export function reactTo(goal, reaction, about) {
  const { state, still } = about;
  const out = reaction.side ? 1 : -1;
  const point = reaction.at ?? [300 + 110 * out, 250];
  const where = { ...offsets(state, point), onHead: point[1] < onCanvas(state, [300, 412])[1] + state.sink };
  const { speeds = {}, marks = {} } = facial(goal, still, () => ACTS[reaction.name](goal, { ...about, ...reaction, ...where, out }));
  if (still && reaction.name === 'flick') goal.ears = [0, 1].map((i) => (i === reaction.side ? -16 : 0));
  return { speeds, marks };
}

/** The same for petting. */
export const pet = (goal, petting, about) => facial(goal, about.still, () => petHim(goal, petting, about));

/** His face while nothing special happens. */
export function feel(goal, feeling) {
  if (feeling === 'happy') goal.closed = Math.max(goal.closed, 0.16);
  if (feeling === 'annoyed') {
    goal.glare = Math.max(goal.glare, 0.45);
    goal.ears = goal.ears.map((value) => clamp(value - 7, -25, 25));
  }
}

export const REACTION_NAMES = Object.keys(ACTS);
export const PETTED_AREAS = Object.keys(PETTED);
