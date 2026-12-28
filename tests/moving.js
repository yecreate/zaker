// Shared by the tests that watch Tom move.
import assert from 'node:assert/strict';
import { createAnimator } from '../web/js/cat/animate.js';
import { onCanvas } from '../web/js/cat/head.js';
import { tailOutline } from '../web/js/cat/parts.js';
import { POSE_NAMES } from '../web/js/cat/poses.js';
import { catFrame } from '../web/js/cat/rig.js';
import { TOM } from '../web/js/core/cat-config.js';
import { REACTIONS } from '../web/js/core/reactions.js';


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
/** Being petted, the way core/reactions.js describes it. */
export const petted = (area, { side = 1, at = [340, 190], strength = 1, ...more } = {}) => ({
  areas: [{ area, side, at, strength }], variant: 0, age: 1, grain: 0, ...more,
});
export const sceneFor = (mood) => ({
  mood: { petted: 'sitting', away: 'sitting' }[mood] ?? mood,
  session: true,
  away: mood === 'away',
  button: mood === 'longPaw' ? BUTTON : undefined,
  petting: mood === 'petted' ? petted('crown') : undefined,
});

/** A copy that later frames don't change. */
const snapshot = (state) => ({
  ...state,
  whiskers: [...state.whiskers], feet: [...state.feet],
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


/** Play one reaction, the way the page does. */
export function play(tom, name, variant, scene, { side = 1, at = [side ? 380 : 220, 450], seconds = REACTIONS[name].length / 1000 } = {}) {
  const frames = [];
  for (let age = 0; age < seconds; age += FRAME) {
    frames.push(...tom.run(FRAME, { ...scene, hand: [330, 500], reaction: { name, variant, side, age, at } }));
  }
  return frames;
}
/** Pet him for a while, with the age going on the way it does on the page. */
export function stroke(tom, area, scene, { seconds = 2, from = 0, ...more } = {}) {
  const frames = [];
  for (let age = from; age < from + seconds; age += FRAME) {
    const petting = petted(area, { ...more, age });
    const mark = { at: petting.areas[0].at, way: [6, 0], moving: true, against: more.grain < 0 };
    frames.push(...tom.run(FRAME, { ...scene, petting, mark }));
  }
  return frames;
}
/** Every attribute has a value that can be drawn. */
export const clean = (state) => catFrame(TOM, state, (name, attribute, value) => (
  assert.doesNotMatch(String(value), /NaN|undefined|Infinity/, `${name} ${attribute}`)));

export const largestStep = (frames, look) => {
  const largest = {};
  let after = landmarks(frames[0], look);
  for (let i = 1; i < frames.length; i += 1) {
    const before = after;
    after = landmarks(frames[i], look);
    for (const name in after) largest[name] = Math.max(largest[name] ?? 0, distance(before[name], after[name]));
  }
  return largest;
};
