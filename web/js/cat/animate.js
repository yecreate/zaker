// Brings Tom to life. He moves like a calm, heavy, unimpressed tomcat: slow
// blinks, small ear flicks, a lazy tail, and nothing that bounces.
// There is no page code here: step() takes what is going on and calls draw().
import { onCanvas } from './head.js';
import { createHearts } from './hearts.js';
import { createReach } from './long-paw.js';
import { createMotion } from './motion.js';
import { swing as swingLimb } from './parts.js';
import { armLine, pose } from './poses.js';
import { clamp, mix, ramp } from './shapes.js';

const { PI, cos, hypot, sin } = Math;

// How quickly each part follows. Eyes are fast, his head is slower, his body is heavy.
const SPEEDS = {
  gaze: 13, yaw: 3.6, nod: 4, tilt: 3.4, drop: 5, head: 3,
  ears: 9, glare: 6, closed: 7, tongue: 12,
  left: 6.5, right: 6.5, lift: 26, thighs: 6, hind: 3.6, curl: 2.8, sink: 3.2,
  tailBase: 2.6, tailSteps: 2.6, wrap: 2.5,
  keyboard: 9, fish: 6, tap: 5, washing: 3.4, swinging: 1.6, breathing: 1.5,
};
const TAIL = [3.4, 2]; // at the base and at the tip, which follows later
const OPENING_EYES = 2.4; // slowly, unless something needs his attention
const REACHING = 17;

const NOTICING = 0.4; // eyes wide and ears up, before the glare
const PAW_SETTLES = 0.32; // seconds after the last key

// Poses he can stay in while he is petted, and poses where he watches the mouse.
const STAYS = ['sitting', 'hanging', 'sleeping', 'typing'];
const WATCHES = { sitting: 1, hanging: 1, typing: 0.5 };
const FISH_FITS = ['sitting', 'glare', 'hanging', 'typing'];

/** Which way he looks for a point on his canvas. */
function towards([x, y], [fromX, fromY]) {
  const [dx, dy] = [x - fromX, y - fromY];
  const near = hypot(dx, dy, 260);
  const far = hypot(dx, dy, 700);
  return {
    gaze: [(7 * dx) / near, (4.5 * dy) / near],
    yaw: (15 * dx) / far,
    nod: (9 * dy) / far,
    tilt: (3 * dx) / far,
  };
}

// Small things he does now and then: [shortest wait, longest wait, how long it takes].
const HABITS = { blink: [3.5, 8.5, 0.95], ear: [6, 17, 0.55], tail: [3, 8, 3.4] };

export function createAnimator({ look, draw, random = Math.random }) {
  const motion = createMotion(pose('sitting', look));
  const { state } = motion;
  const hearts = createHearts();
  const habits = {};
  const tailSpeeds = state.tailAngles.map((_, i, all) => mix(...TAIL, i / all.length));
  const lickingPaw = pose('licking', look).left.line;
  const standingPaw = pose('sitting', look).left.line;
  let time = 0;
  let body = 'sitting';
  let mood = 'sitting';
  let moodSince = 0;
  let reach = null;
  let strikes = 0;
  let struckAt = -9;
  let lift = [0, 0];

  const plan = (name, after = 0) => {
    const [least, most, length] = HABITS[name];
    const start = time + after + least + random() * (most - least);
    habits[name] = { start, end: start + length, side: random() < 0.5 ? 0 : 1 };
  };
  Object.keys(HABITS).forEach((name) => plan(name));

  /** How far a habit is, from 0 to 1, or undefined when it isn't happening. */
  function progress(name) {
    const { start, end } = habits[name];
    if (time >= end) plan(name);
    return time >= start && time < end ? (time - start) / (end - start) : undefined;
  }

  const eyesAt = () => {
    const [x, y] = onCanvas(state, [300, 250]);
    return [x, y + state.sink];
  };

  /** The pose he is heading for, before habits. */
  function target({ session, lookAt, pointerSide = 0, still = false }) {
    const shown = { petted: body, longPaw: 'glare' }[mood] ?? mood; // reachOut() draws the paw
    const goal = { ...pose(shown, look) };
    if (session && FISH_FITS.includes(shown)) goal.fish = 1;

    if (mood === 'petted') {
      Object.assign(goal, { closed: 1, tongue: 0, drop: goal.drop + 3, gaze: [0, 0], tilt: goal.tilt + 3 * pointerSide });
    } else if (mood === 'typing') {
      goal.lift = time - struckAt < PAW_SETTLES ? lift : [0, 0];
    } else if (mood === 'licking' && !still) {
      const lick = time % 7 < 5.6 ? 0.5 - 0.5 * cos((time % 7) * PI * 2 * 0.89) : 0;
      goal.tongue = lick;
      goal.nod += 5 * lick - 2;
    }

    // The paw he washes swings up to his mouth, and down again before anything else.
    if (state.washing > 0.02) goal.left = { ...goal.left, line: swingLimb(standingPaw, lickingPaw, state.washing), stand: 0, over: 1 };
    else if (mood === 'licking') goal.left = pose('sitting', look).left;

    if (lookAt) {
      const way = towards(lookAt, eyesAt());
      if (mood === 'glare') {
        Object.assign(goal, { gaze: way.gaze, yaw: way.yaw * 0.7 });
      } else if (WATCHES[mood]) {
        const much = WATCHES[mood];
        goal.gaze = goal.gaze.map((value, axis) => clamp(value * (1 - much) + way.gaze[axis] * much, -7, 7));
        if (!still) {
          goal.yaw += way.yaw * much;
          goal.nod += way.nod * much;
          goal.tilt += way.tilt * much;
        }
      }
    }
    if (mood === 'glare' && time - moodSince < NOTICING) {
      Object.assign(goal, { glare: 0, drop: 0, ears: [4, 4] });
    }
    return goal;
  }

  /** Replace one front leg with the long paw. */
  function reachOut(goal, dt, { button, onTap }) {
    const { side } = reach;
    const { paw, tap } = reach.step(dt, button, state[side].line.at(-1));
    const other = side === 'right' ? 'left' : 'right';
    const base = pose('longPaw', look);
    const way = button ? towards(button.at, eyesAt()) : { gaze: goal.gaze, yaw: goal.yaw };
    Object.assign(goal, base, {
      fish: goal.fish,
      [side]: { line: armLine(paw, side), stand: 0, inner: 0, over: 1 },
      [other]: pose('sitting', look)[other],
      yaw: way.yaw,
      gaze: way.gaze,
    });
    if (!reach.angry) Object.assign(goal, { glare: 0, ears: [0, 0], drop: 0 });
    if (tap) onTap?.();
    if (reach.stage === 'done') reach = null;
    return goal;
  }

  const speedOf = (reaching, opening) => (name) => {
    if (name === 'tailAngles') return tailSpeeds;
    if (name === reaching || (name === 'left' && state.washing > 0.02)) return REACHING;
    if (name === 'closed' && opening) return OPENING_EYES;
    if (mood === 'typing' && (name === 'left' || name === 'right')) return 13;
    return SPEEDS[name];
  };

  /** Add blinks, flicks, breathing and swinging to where he is right now. */
  function alive() {
    const now = { ...state };
    const blink = progress('blink');
    if (blink !== undefined && state.closed < 0.5) {
      // Slowly down, a moment closed, and even slower up again.
      now.closed = Math.max(state.closed, ramp(blink, 0, 0.3) * (1 - ramp(blink, 0.42, 1)));
    }
    const ear = progress('ear');
    if (ear !== undefined) {
      const flick = -11 * sin(PI * ear) ** 2 * sin(PI * 2 * ear) ** 2;
      now.ears = state.ears.map((value, side) => (side === habits.ear.side ? value + flick : value));
    }
    const tail = progress('tail');
    if (tail !== undefined) {
      const strength = sin(PI * tail) ** 2;
      const count = state.tailAngles.length;
      now.tailAngles = state.tailAngles.map((angle, i) => {
        const along = (i + 1) / count;
        const tip = 0.62 * ramp(along, 0.5, 1.15) * sin(PI * tail * 3) ** 2;
        const sway = 0.2 * along * sin(PI * 2 * tail - along * 1.6);
        return angle + strength * (tip * state.wrap + sway * (1 - state.wrap));
      });
    }
    if (state.breathing > 0.001) {
      now.rise = 0.03 * state.breathing * (0.5 - 0.5 * cos((time * PI * 2) / 4.4));
      now.head = [state.head[0], state.head[1] - now.rise * 90];
    }
    if (state.swinging > 0.001) {
      const swing = (leg, late) => {
        const by = 11 * state.swinging * sin((time * PI * 2) / 3.6 - late);
        const last = leg.line.length - 1;
        return { ...leg, line: leg.line.map(([x, y], i) => [x + by * (i / last) ** 2, y]) };
      };
      now.left = swing(state.left, 0);
      now.right = swing(state.right, 1.3);
    }
    if (state.tap > 0.001) {
      const drop = (time % 1.7) / 1.7;
      const fall = clamp((drop - 0.45) / 0.4);
      now.drip = { big: { fall: 226 * fall * fall, shown: fall === 1 ? 0 : ramp(drop, 0, 0.3) }, small: { shown: 0 } };
    }
    return now;
  }

  return {
    state,
    get reaching() { return reach?.stage; },
    /** A key was pressed. Which one is never known here. */
    strike() {
      strikes += 1;
      lift = strikes % 2 ? [1, 0] : [0, 1];
      struckAt = time;
    },

    /** Let time pass while nothing moves. */
    rest(seconds) { time += seconds; },

    /**
     * Move everything on by dt seconds. scene has: mood (a pose name), session
     * (whether one is running), lookAt ([x, y] on his canvas), button ({ at, radius }
     * of the window to close), onTap, stroking, pointerSide and still (reduced motion).
     * Returns the seconds until he needs another step; 0 means the next frame.
     */
    step(dt, scene) {
      time += dt;
      if (scene.mood !== mood) {
        mood = scene.mood;
        moodSince = time;
        if (mood !== 'petted') body = STAYS.includes(mood) ? mood : 'sitting';
        if (mood === 'glare') plan('tail', -HABITS.tail[0] - 1);
      }
      if (!reach && mood === 'longPaw' && scene.button) reach = createReach(scene.button, { still: scene.still });

      const reaching = reach?.side;
      const goal = reach ? reachOut(target({ ...scene, lookAt: undefined }), dt, scene) : target(scene);
      const beside = [state.head[0], state.head[1] + state.sink];

      if (scene.still) {
        motion.jump({ ...goal, lift: [0, 0], swinging: 0, breathing: 0 });
        hearts.clear();
        draw({ ...state, hearts: mood === 'petted' ? hearts.still(beside) : [] });
        return reach ? 0 : 1;
      }

      const opening = goal.closed < state.closed && mood !== 'glare' && !reach;
      const moving = motion.step(goal, speedOf(reaching, opening), dt);
      const floating = hearts.step(dt, mood === 'petted' && scene.stroking, beside);
      draw({ ...alive(), hearts: floating });

      const cycling = state.breathing + state.swinging + state.tap > 0.001 || mood === 'licking';
      if (moving || floating.length || reach || cycling || mood === 'typing') return 0;
      const soonest = Math.min(...Object.values(habits).map(({ start }) => start)) - time;
      return Math.max(0, soonest);
    },
  };
}
