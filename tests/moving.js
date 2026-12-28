// Shared by the tests that watch Tom move.
import { createAnimator } from '../web/js/cat/animate.js';
import { onCanvas } from '../web/js/cat/head.js';
import { tailOutline } from '../web/js/cat/parts.js';
import { POSE_NAMES } from '../web/js/cat/poses.js';
import { TOM } from '../web/js/core/cat-config.js';

export const FRAME = 1 / 60;
export const BUTTON = { at: [1300, 180], radius: 46 };

export const distance = ([ax, ay], [bx, by]) => Math.hypot(ax - bx, ay - by);
/** Places on Tom that anyone would see jumping. */
export function landmarks(state, look = TOM) {
  const low = ([x, y]) => [x, y + state.sink];
  const tail = tailOutline(look, state);
  return {
    head: low(onCanvas(state, [300, 250])),
    left: low(state.left.line.at(-1)),
    right: low(state.right.line.at(-1)),
    tailTip: low(tail[40]),
    tailMiddle: low(tail[18]),
  };
}
/** Everything he can be doing: every pose, turned away, and being petted. */
export const moods = POSE_NAMES;
const STROKED = { name: 'melt', variant: 0, side: 1, age: 1 };
export const sceneFor = (mood) => ({
  mood: { petted: 'sitting', away: 'sitting' }[mood] ?? mood,
  session: true,
  away: mood === 'away',
  button: mood === 'longPaw' ? BUTTON : undefined,
  reaction: mood === 'petted' ? STROKED : undefined,
});

/** A copy that later frames don't change. */
const snapshot = (state) => ({
  ...state,
  head: [...state.head], gaze: [...state.gaze], ears: [...state.ears], lift: [...state.lift],
  left: { ...state.left, line: state.left.line.map((point) => [...point]) },
  right: { ...state.right, line: state.right.line.map((point) => [...point]) },
  tailBase: [...state.tailBase], tailAngles: [...state.tailAngles], tailSteps: [...state.tailSteps],
});

/** Tom without a page: run(seconds, scene) plays frames and keeps what was drawn. */
export function createTom({ look = TOM, random = () => 0.5 } = {}) {
  const drawn = [];
  const animator = createAnimator({ look, random, draw: (state) => drawn.push(snapshot(state)) });
  return {
    animator,
    drawn,
    run(seconds, scene) {
      const from = drawn.length;
      for (let i = 0; i < Math.round(seconds / FRAME); i += 1) animator.step(FRAME, scene);
      return drawn.slice(from);
    },
  };
}

export const largestStep = (frames, look) => {
  const largest = {};
  for (let i = 1; i < frames.length; i += 1) {
    const [before, after] = [landmarks(frames[i - 1], look), landmarks(frames[i], look)];
    for (const name in after) largest[name] = Math.max(largest[name] ?? 0, distance(before[name], after[name]));
  }
  return largest;
};
