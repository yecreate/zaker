// Every pose is a set of numbers, so Tom can move from any pose to any other.
// His scale is not one of them: his head and body are the same size in all poses.
import { apart, standingLine, tailChain } from './parts.js';
import { clamp, curve } from './shapes.js';

export const VIEW_BOX = '-60 72 720 673';

const TAILS = {
  typing: [[380, 634], [462, 660], [556, 654], [592, 566], [566, 486], [594, 420]],
  longPaw: [[380, 634], [462, 660], [562, 658], [608, 572], [588, 490], [622, 424]],
  hanging: [[440, 610], [508, 566], [544, 490], [534, 418], [520, 352], [546, 282]],
  lifted: [[380, 634], [468, 658], [556, 634], [588, 548], [580, 458], [588, 366]],
  licking: [[220, 610], [138, 634], [44, 640], [8, 566], [34, 486], [6, 420]],
  tapStare: [[380, 634], [458, 660], [546, 654], [578, 566], [550, 486], [574, 420]],
  away: [[300, 618], [308, 672], [372, 700], [462, 698], [536, 668], [562, 598]],
};
/** The window he sits on starts here; what sinks below it is hidden behind it. */
export const WINDOW_EDGE = 690;

const mirrored = (points) => points.map(([x, y]) => [600 - x, y]);
const tail = (look, name) => ({ ...tailChain(look, TAILS[name]), wrap: 0 });
TAILS.hangingLeft = mirrored(TAILS.hanging);
TAILS.awayLeft = mirrored(TAILS.away);
const OTHER_SIDE = { licking: 'typing', hanging: 'hangingLeft', away: 'awayLeft' };
/** Where his tail goes when he whips it away from the side it has in a pose. */
export const otherTail = (look, name) => tail(look, OTHER_SIDE[name] ?? 'licking');
/** His tail up in the air, for when he likes being scratched at its base. */
export const liftedTail = (look) => tail(look, 'lifted');
/** A front leg: its line, whether he stands on it, and how much inner line is left out. */
const leg = (points, { inner = 0, over = 0 } = {}) => ({ line: curve(points), stand: 0, inner, over });
/** The same, with room for thicker legs. */
const fitting = (look, points, options) => leg(apart(look, points), options);
const standing = (look, side) => ({ line: standingLine(look, side), stand: 1, inner: 0, over: 0 });

const resting = (look) => ({
  head: [0, 0],
  drop: 0, // lowers the head without changing the neck
  tilt: 0,
  yaw: 0, // turns it sideways, minus is left
  nod: 0, // slides the face down
  gaze: [0, 0],
  ears: [0, 0],
  glare: 0,
  closed: 0, // eyelids
  cross: 0, // cross-eyed
  whiskers: [0, 0], // how far each side twitches
  tongue: 0,
  // Turning around, from facing us (0) to showing his back (1).
  headTurn: 0,
  bodyTurn: 0,
  tailTurn: 0,
  left: standing(look, 'left'),
  right: standing(look, 'right'),
  lift: [0, 0], // paws, while typing
  thighs: 1,
  hind: 0, // hind legs stretched out
  feet: [0, 0], // each hind foot pulled in
  lean: 0, // how far his shoulders go sideways, minus is left
  curl: 0, // lying curled up
  sink: 0, // how far he has slid down behind the window
  ...tailChain(look),
  wrap: 1, // tail around his paws
  keyboard: 0,
  fish: 0,
  tap: 0,
  // How strongly each repeated movement is going.
  washing: 0,
  stretch: 0, // both paws up
  swinging: 0,
  breathing: 0,
});

/** Paw position for a leg that reaches out to the side, on the right of the canvas. */
const SHOULDER = [346, 462];
export const TOUCHING = [676, 150];
const STRETCHED = [[92, 176], [520, 190]];

/**
 * His long paw: from the shoulder to any place, with the approved gentle sag.
 * It gets longer, never thicker.
 */
export function armLine([x, y], side = 'right') {
  const goal = side === 'right' ? [x, y] : [600 - x, y];
  const [dx, dy] = [goal[0] - SHOULDER[0], goal[1] - SHOULDER[1]];
  const length = Math.hypot(dx, dy) || 1;
  const sag = Math.min(length, 700);
  // Sideways from the arm, on the side where gravity pulls.
  const [nx, ny] = [-dy / length, dx / length];
  const at = (along, down) => [
    SHOULDER[0] + dx * along + nx * sag * down, SHOULDER[1] + dy * along + ny * sag * down,
  ];
  const points = [SHOULDER, at(0.212, 0.109), at(0.591, 0.08), goal];
  return curve(side === 'right' ? points : mirrored(points));
}

/** A paw that holds something in front of his belly from below, without going far for it. */
export function hugLine([x, y], side) {
  const px = clamp(side === 'right' ? x : 600 - x, 235, 365);
  const py = clamp(y + 42, 520, 630);
  const points = [[346, 440], [390, 446 + (py - 440) * 0.55], [px + 33, py]];
  return curve(side === 'right' ? points : mirrored(points));
}

const POSES = {
  sitting: () => ({}),

  typing: (look) => ({
    ...tail(look, 'typing'),
    nod: 10,
    gaze: [0, 4],
    left: fitting(look, [[258, 440], [256, 560], [250, 676]], { inner: 9 }),
    right: fitting(look, [[342, 440], [350, 558], [350, 676]], { inner: 9 }),
    lift: [0, 1],
    keyboard: 1,
    fish: 1,
  }),

  glare: () => ({ drop: 6, glare: 1, ears: [-13, -13] }),

  longPaw: (look) => ({
    ...tail(look, 'longPaw'),
    drop: 6,
    yaw: 12,
    glare: 1,
    gaze: [5, -2],
    ears: [-13, -13],
    right: { line: armLine(TOUCHING), stand: 0, inner: 0, over: 1 },
  }),

  petted: () => ({ drop: 3, closed: 1 }),

  hanging: (look) => ({
    ...tail(look, 'hanging'),
    nod: 8,
    gaze: [0, 4],
    thighs: 0,
    left: fitting(look, [[258, 440], [254, 540], [250, 648]], { inner: 9 }),
    right: fitting(look, [[342, 440], [350, 540], [352, 684]], { inner: 9 }),
    sink: 170,
    swinging: 1,
  }),

  // His own way of washing: he sits back like a person, hind legs out.
  licking: (look) => ({
    ...tail(look, 'licking'),
    drop: 6,
    nod: 16,
    tilt: -5,
    closed: 1,
    tongue: 1,
    thighs: 0,
    hind: 1,
    left: leg([[214, 540], [160, 456], [200, 376], [268, 334]], { over: 1 }),
    washing: 1,
  }),

  sleeping: (look) => {
    const { tailBase: [x, y], ...curled } = tailChain(look);
    return {
      ...curled,
      tailBase: [x + 92, y],
      head: [-110, 388],
      tilt: -7,
      nod: 8,
      closed: 1,
      curl: 1,
      thighs: 0,
      left: leg([[262, 560], [264, 612], [266, 650]]),
      right: leg([[338, 560], [336, 612], [334, 650]]),
      breathing: 1,
    };
  },

  tapStare: (look) => ({
    ...tail(look, 'tapStare'), yaw: -21, tilt: -4, gaze: [-5, 1], tap: 1,
  }),

  // A good stretch after working: both paws up high, eyes shut.
  stretching: (look) => ({
    ...tail(look, 'tapStare'),
    head: [0, 8],
    tilt: -6,
    nod: -9,
    closed: 1,
    ears: [-10, -10],
    lean: -6,
    stretch: 1,
    left: { line: armLine(STRETCHED[0], 'left'), stand: 0, inner: 0, over: 1 },
    right: { line: armLine(STRETCHED[1]), stand: 0, inner: 0, over: 1 },
  }),

  away: (look) => ({ ...tail(look, 'away'), headTurn: 1, bodyTurn: 1, tailTurn: 1 }),
};

export const POSE_NAMES = Object.keys(POSES);

const saved = new WeakMap();
/** All the numbers for one pose. The result is shared, so copy it before changing it. */
export function pose(name, look) {
  if (!saved.has(look)) saved.set(look, {});
  const made = saved.get(look);
  made[name] ??= { ...resting(look), ...POSES[name](look) };
  return made[name];
}
