// Brings Tom to life. He moves like a calm, heavy, unimpressed tomcat: slow
// blinks, small ear flicks, a lazy tail, and nothing that bounces.
// There is no page code here: step() takes what is going on and calls draw().
import { createHabits, createWork } from './habits.js';
import { onCanvas } from './head.js';
import { createReach } from './long-paw.js';
import { createMarks } from './marks.js';
import { createMotion } from './motion.js';
import { swing as swingLimb } from './parts.js';
import { armLine, pose } from './poses.js';
import { feel, pet, reactTo } from './react.js';
import { clamp, mix, ramp } from './shapes.js';

const { PI, cos, hypot, sin } = Math;

// How quickly each part follows. Eyes are fast, his head is slower, his body is heavy.
const SPEEDS = {
  gaze: 13, yaw: 3.6, nod: 4, tilt: 3.4, drop: 5, head: 3,
  ears: 9, glare: 6, closed: 7, tongue: 12,
  left: 6.5, right: 6.5, lift: 26, thighs: 6, hind: 3.6, curl: 2.8, sink: 3.2,
  tailBase: 2.6, tailSteps: 2.6, wrap: 2.5,
  headTurn: 2.4, bodyTurn: 2.2, tailTurn: 2.4, cross: 12, whiskers: 14, feet: 3, lean: 2.8,
  keyboard: 9, fish: 6, tap: 5, washing: 3.4, stretch: 2.4, swinging: 1.6, breathing: 1.5,
};
const TAIL = [3.4, 2]; // at the base and at the tip, which follows later
const OPENING_EYES = 2.4; // slowly, unless something needs his attention
const REACHING = 17;
const TURNS_FOR_WORK = 6; // turning back is quicker when there is something to do

const NOTICING = 0.4; // eyes wide and ears up, before the glare
const PAW_SETTLES = 0.32; // seconds after the last key

// Poses where he can turn his back on you, and poses where he watches the mouse.
const CALM = ['sitting', 'hanging', 'licking', 'sleeping', 'working'];
const WATCHES = { sitting: 1, hanging: 1, typing: 0.5, working: 0.5 };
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

/**
 * With restful he does less by himself, and rests completely in between. It is true, or
 * { hardEdge }, a function that says if his window is cut out. See habits.js.
 */
export function createAnimator({ look, draw, random = Math.random, restful = false }) {
  const motion = createMotion(pose('sitting', look));
  const { state } = motion;
  const marks = createMarks();
  const habits = createHabits({ restful, random });
  let settling = false;
  let tailSpeeds;
  let lickingPaw;
  let standingPaws;
  let stretchedPaws;
  const prepare = () => {
    tailSpeeds = state.tailAngles.map((_, i, all) => mix(...TAIL, i / all.length));
    lickingPaw = pose('licking', look).left.line;
    const pawsIn = (name) => ['left', 'right'].map((side) => pose(name, look)[side].line);
    standingPaws = pawsIn('sitting');
    stretchedPaws = pawsIn('stretching');
  };
  prepare();
  let doing = 'sitting';
  let time = 0;
  let mood = 'sitting';
  let moodSince = 0;
  let reach = null;
  let strikes = 0;
  let struckAt = -9;
  let lift = [0, 0];
  const work = createWork({ restful, random });
  let distracted = 0; // from 0 to 1, no blinking by habit while he reacts
  let quicker = {}; // speeds that being touched asks for
  let markedAt; // where he was touched last
  let wanted = {}; // marks that being touched asks for

  const atKeys = () => mood === 'typing' || mood === 'working';
  function strike() {
    strikes += 1;
    lift = strikes % 2 ? [1, 0] : [0, 1];
    struckAt = time;
  }

  /** How far a habit is, at from 0 to 1, or undefined when it isn't happening. */
  const progress = (name) => habits.progress(name, time, state.closed > 0.5);

  const eyesAt = () => {
    const [x, y] = onCanvas(state, [300, 250]);
    return [x, y + state.sink];
  };

  /** He only turns around while he sits, and faces forward for everything he has to do. */
  function facing({ away }, name) {
    const upright = state.curl < 0.05 && state.sink < 8 && state.hind < 0.05 && state.washing < 0.05 && state.stretch < 0.05;
    if (away && CALM.includes(mood === 'working' ? mood : name)) return upright ? 'away' : 'sitting';
    if (state.bodyTurn > 0.1 && name !== 'glare') return 'sitting';
    return name;
  }

  /** A real turn: his head goes first, his body follows, and his tail comes last. */
  function turnInOrder(goal, still) {
    if (still) return;
    const { headTurn, bodyTurn } = state;
    if (goal.bodyTurn === 1) goal.bodyTurn = headTurn > 0.38 || bodyTurn > 0.5 ? 1 : 0;
    else goal.bodyTurn = headTurn < 0.62 || bodyTurn < 0.5 ? 0 : 1;
    const from = goal.tailTurn ? 'sitting' : 'away';
    const waits = goal.tailTurn ? bodyTurn < 0.5 : bodyTurn > 0.5;
    if (!waits) return;
    const { tailBase, tailAngles, tailSteps, tailTurn, wrap } = pose(from, look);
    Object.assign(goal, { tailBase, tailAngles, tailSteps, tailTurn, wrap });
  }

  /**
   * His tail swings clear of the edge before he slides down behind it, and he comes
   * up before it goes around his paws again. Otherwise the edge would cut through it.
   */
  function slideInOrder(goal, still) {
    if (still) return;
    const hangs = pose('hanging', look);
    if (goal.sink > 0 && state.sink < 8) {
      const clear = state.wrap < 0.3 && state.hind < 0.06 && state.curl < 0.06
        && state.tailAngles.every((angle, i) => Math.abs(angle - hangs.tailAngles[i]) < 0.8);
      if (clear) return;
      const { left, right, thighs } = pose('sitting', look);
      Object.assign(goal, { sink: 0, swinging: 0, left, right, thighs });
    } else if (goal.sink === 0 && state.sink > 10) {
      // First straight up, exactly as he hung there, and only then into the next pose.
      const { tailBase, tailAngles, tailSteps, tailTurn, wrap } = hangs;
      const { left, right, head, tilt, curl, hind, breathing, washing, stretch, thighs } = pose('sitting', look);
      Object.assign(goal, { tailBase, tailAngles, tailSteps, tailTurn, wrap, left, right, head, tilt, curl, hind, breathing, washing, stretch, thighs });
    }
  }

  /** The pose he is heading for, before habits. */
  function target(scene) {
    const { session, lookAt, reaction, petting, still = false } = scene;
    const shown = facing(scene, { longPaw: 'glare', working: 'typing' }[mood] ?? mood); // reachOut() draws the paw
    doing = shown;
    const goal = { ...pose(shown, look) };
    turnInOrder(goal, still);
    slideInOrder(goal, still);
    if (session && FISH_FITS.includes(shown)) goal.fish = 1;

    if (shown === 'typing') {
      goal.lift = time - struckAt < PAW_SETTLES ? lift : [0, 0];
    } else if (shown === 'licking' && !still && !reaction && !petting) {
      const lick = time % 7 < 5.6 ? 0.5 - 0.5 * cos((time % 7) * PI * 2 * 0.89) : 0;
      goal.tongue = lick;
      goal.nod += 5 * lick - 2;
    }

    // The paw he washes swings up to his mouth, and down again before anything else.
    if (state.washing > 0.02) goal.left = { ...goal.left, line: swingLimb(standingPaws[0], lickingPaw, state.washing), stand: 0, over: 1 };
    else if (shown === 'licking') goal.left = pose('sitting', look).left;
    // So do both paws for a stretch.
    ['left', 'right'].forEach((side, i) => {
      if (state.stretch > 0.02) goal[side] = { ...goal[side], line: swingLimb(standingPaws[i], stretchedPaws[i], state.stretch), stand: 0, over: 1 };
      else if (shown === 'stretching') goal[side] = pose('sitting', look)[side];
    });

    if (lookAt && shown !== 'away' && state.headTurn < 0.3) {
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
    touched(goal, scene, shown);
    return goal;
  }

  /** Petting first, then a reaction on top of it. Both can be there while one fades into the other. */
  function touched(goal, { reaction, petting, mark, hand, still = false, room, feeling }, doing) {
    const about = { look, doing, state, hand, still, towards: (at) => towards(at, eyesAt()) };
    if (!reaction && !petting && (doing === 'sitting' || doing === 'hanging')) feel(goal, feeling);
    const petted = petting ? pet(goal, petting, about) : {};
    const reacted = reaction ? reactTo(goal, reaction, about) : {};
    quicker = { ...petted.speeds, ...reacted.speeds };
    if (mark) markedAt = mark.at;
    const strongest = petting?.areas.reduce((best, area) => (area.strength > best.strength ? area : best));
    const at = strongest?.at ?? reaction?.at ?? markedAt;
    wanted = {
      ...petted.marks, ...reacted.marks,
      purr: Math.max(petted.marks?.purr ?? 0, reacted.marks?.purr ?? 0),
      at: mark?.at ?? at,
      annoyedAt: reaction?.at ?? at,
      mark, room, middle: eyesAt()[0], face: ['cheek', 'chin', 'whiskers'].includes(strongest?.area),
    };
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
    if (quicker[name]) return quicker[name];
    if (name === 'tailAngles') return tailSpeeds;
    if (!CALM.includes(mood) && (name === 'headTurn' || name === 'bodyTurn')) return TURNS_FOR_WORK;
    const swings = (name === 'left' && state.washing > 0.02) || ((name === 'left' || name === 'right') && state.stretch > 0.02);
    if (name === reaching || swings) return REACHING;
    if (name === 'closed' && opening) return OPENING_EYES;
    if (atKeys() && (name === 'left' || name === 'right')) return 13;
    return SPEEDS[name];
  };

  /** Add blinks, flicks, breathing and swinging to where he is right now. */
  function alive(dt, reacting) {
    const now = { ...state };
    distracted = clamp(distracted + (reacting ? dt : -dt) * 7);
    const blink = progress('blink');
    if (blink !== undefined && state.closed < 0.5) {
      // Slowly down, a moment closed, and even slower up again.
      now.closed = Math.max(state.closed, (1 - distracted) * ramp(blink.at, 0, 0.3) * (1 - ramp(blink.at, 0.42, 1)));
    }
    const ear = progress('ear');
    if (ear !== undefined) {
      const flick = -11 * sin(PI * ear.at) ** 2 * sin(PI * 2 * ear.at) ** 2;
      now.ears = state.ears.map((value, side) => (side === ear.side ? value + flick : value));
    }
    const tail = progress('tail');
    if (tail !== undefined) {
      const strength = sin(PI * tail.at) ** 2;
      const count = state.tailAngles.length;
      now.tailAngles = state.tailAngles.map((angle, i) => {
        const along = (i + 1) / count;
        const tip = 0.62 * ramp(along, 0.5, 1.15) * sin(PI * tail.at * 3) ** 2;
        const sway = 0.2 * along * sin(PI * 2 * tail.at - along * 1.6);
        return angle + strength * (tip * state.wrap + sway * (1 - state.wrap));
      });
    }
    const breath = habits.breath(state.breathing, time);
    if (breath) {
      now.rise = 0.03 * state.breathing * (0.5 - 0.5 * cos(breath.turn * PI * 2));
      now.head = [state.head[0], state.head[1] - now.rise * 90];
    }
    const swinging = habits.swing(state.swinging, time);
    if (swinging) {
      const swing = (leg, late) => {
        const by = 11 * swinging.much * state.swinging * sin(swinging.turn * PI * 2 - late);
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

  /** Another design, in the middle of whatever he is doing. */
  function setLook(next) {
    const [before, after] = [look, next].map((design) => pose(doing, design));
    look = next;
    const { tailBase, tailAngles, tailSteps } = pose(state.tailTurn > 0.5 ? 'away' : doing === 'away' ? 'sitting' : doing, look);
    const legs = Object.fromEntries(['left', 'right'].map((side) => [side, {
      ...state[side],
      line: state[side].line.map(([x, y], i) => [0, 1].map((axis) => (
        [x, y][axis] + after[side].line[i][axis] - before[side].line[i][axis]))),
    }]));
    motion.jump({ tailBase, tailAngles, tailSteps, ...legs });
    prepare();
  }

  return {
    state,
    setLook,
    get reaching() { return reach?.stage; },
    /** How strongly he purrs right now, from 0 to 1. */
    get purring() { return wanted.purr ?? 0; },
    /** Whether he is on his way to another pose. */
    get settling() { return settling; },
    /** A key was pressed. Which one is never known here. */
    strike,

    /** Let time pass while nothing moves. */
    rest(seconds) { time += seconds; },

    /**
     * Move everything on by dt seconds. scene has: mood (a pose name), session
     * (whether one is running), lookAt ([x, y] on his canvas), button ({ at, radius }
     * of the window to close), onTap, reaction, petting, mark, feeling and away (how he
     * takes being touched, see core/reactions.js), hand (where the cursor or finger is),
     * room (how far marks stay from a finger) and still (reduced motion).
     * Returns the seconds until he needs another step; 0 means the next frame.
     */
    step(dt, scene) {
      time += dt;
      if (scene.mood !== mood) {
        mood = scene.mood;
        moodSince = time;
        if (mood === 'glare') habits.annoyed(time);
      }
      if (!reach && mood === 'longPaw' && scene.button && (scene.still || state.bodyTurn < 0.1)) reach = createReach(scene.button, { still: scene.still });

      if (mood === 'working' && !scene.still && !scene.reaction && !scene.petting && work.strikes(time)) strike();
      const reaching = reach?.side;
      const goal = reach ? reachOut(target({ ...scene, lookAt: undefined }), dt, scene) : target(scene);

      if (scene.still) {
        motion.jump({ ...goal, lift: [0, 0], swinging: 0, breathing: 0 });
        draw({ ...state, ...marks.still(wanted) });
        return reach ? 0 : scene.reaction || scene.petting ? 0.1 : 1;
      }

      const opening = goal.closed < state.closed && mood !== 'glare' && !reach;
      const moving = motion.step(goal, speedOf(reaching, opening), dt);
      const floating = marks.step(dt, wanted);
      draw({ ...alive(dt, Boolean(scene.reaction || scene.petting)), ...floating });

      settling = moving;
      const busy = state.tap > 0.001 || state.washing > 0.001 || mood === 'typing' || (mood === 'working' && time - struckAt < 2 * PAW_SETTLES);
      if (moving || marks.any || scene.reaction || scene.petting || reach || busy) return 0;
      const resting = habits.wait(time, state);
      return mood === 'working' ? Math.min(resting, work.wait(time)) : resting;
    },
  };
}
