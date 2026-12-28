// How the reactions and the turn look, frame by frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pose } from '../web/js/cat/poses.js';
import { REACTION_NAMES } from '../web/js/cat/react.js';
import { catFrame } from '../web/js/cat/rig.js';
import { TOM } from '../web/js/core/cat-config.js';
import { REACTIONS } from '../web/js/core/reactions.js';
import { createTom, FRAME, largestStep } from './moving.js';

const POSES = ['sitting', 'hanging', 'licking', 'sleeping', 'tapStare', 'typing'];

/** Play one reaction, the way the page does. */
function play(tom, name, variant, scene, { side = 1, seconds = REACTIONS[name].length / 1000 } = {}) {
  const frames = [];
  for (let age = 0; age < seconds; age += FRAME) {
    frames.push(...tom.run(FRAME, { ...scene, hand: [330, 500], reaction: { name, variant, side, age } }));
  }
  return frames;
}
const clean = (state) => catFrame(TOM, state, (name, attribute, value) => (
  assert.doesNotMatch(String(value), /NaN|undefined|Infinity/, `${name} ${attribute}`)));

test('every reaction the rules can choose can be drawn', () => {
  assert.deepEqual([...REACTION_NAMES].sort(), Object.keys(REACTIONS).sort());
});

for (const mood of POSES) {
  test(`${mood}: every reaction blends in, and out again to the same pose`, () => {
    for (const [name, { variants }] of Object.entries(REACTIONS)) {
      for (let variant = 0; variant < variants; variant += 1) {
        const tom = createTom();
        tom.run(3.5, { mood });
        const what = `${name} ${variant} while ${mood}`;
        const frames = [tom.drawn.at(-1), ...play(tom, name, variant, { mood }), ...tom.run(6, { mood })];
        const largest = largestStep(frames);
        // Canvas units per frame. A startled head or a whipped tail is quick, but never jumps.
        assert.ok(largest.head < 12, `${what}: head ${largest.head}`);
        assert.ok(Math.max(largest.left, largest.right) < 36, `${what}: paws ${largest.left} ${largest.right}`);
        assert.ok(largest.tailTip < 62, `${what}: tail ${largest.tailTip}`);
        frames.filter((_, i) => i % 11 === 0).forEach(clean);
        const goal = pose(mood, TOM);
        for (const key of ['curl', 'sink', 'wrap', 'headTurn', 'bodyTurn', 'cross', 'keyboard']) {
          assert.ok(Math.abs(frames.at(-1)[key] - goal[key]) < 0.02, `${what}: ${key} returns`);
        }
      }
    }
  });
}

test('only the paw that is touched moves, up quickly and down slowly', () => {
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  const height = (state, side) => 646 - state[side].line.at(-1)[1];
  const frames = [...play(tom, 'paw', 0, { mood: 'sitting' }, { side: 0 }), ...tom.run(3, { mood: 'sitting' })];
  assert.ok(Math.max(...frames.map((state) => height(state, 'left'))) > 50);
  assert.ok(Math.max(...frames.map((state) => Math.abs(height(state, 'right')))) < 1);
  const top = frames.findIndex((state) => height(state, 'left') > 50);
  const down = frames.findLastIndex((state) => height(state, 'left') > 5);
  assert.ok(down - frames.findLastIndex((state) => height(state, 'left') > 50) > top, 'slower down than up');
});

test('only the touched ear flicks', () => {
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  const frames = play(tom, 'flick', 0, { mood: 'sitting' }, { side: 1 });
  assert.ok(Math.min(...frames.map((state) => state.ears[1])) < -14);
  assert.ok(Math.min(...frames.map((state) => state.ears[0])) > -1);
});

test('a touched tail goes to the other side', () => {
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  assert.ok(play(tom, 'tail', 0, { mood: 'sitting' }).at(-1).tailBase[0] < 240);
  const away = createTom();
  away.run(6, { mood: 'sitting', away: true });
  assert.ok(play(away, 'ignore', 1, { mood: 'sitting', away: true }).at(-1).tailBase[0] === 300);
});

test('a real turn: head first, then his body, his tail last, both ways', () => {
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  const halfway = (frames, name, back) => frames.findIndex((state) => (back ? state[name] < 0.5 : state[name] > 0.5));
  for (const away of [true, false]) {
    const frames = tom.run(6, { mood: 'sitting', away });
    const [head, body, tail] = ['headTurn', 'bodyTurn', 'tailTurn'].map((name) => halfway(frames, name, !away));
    assert.ok(head > 5 && body > head + 12 && tail > body + 12, `${head} ${body} ${tail}`);
    for (const name of ['headTurn', 'bodyTurn', 'tailTurn']) {
      const values = frames.map((state) => state[name]);
      assert.ok(Math.max(...values.slice(1).map((value, i) => Math.abs(value - values[i]))) < 0.05, `${name} never jumps`);
      assert.equal(values.at(-1), away ? 1 : 0);
    }
  }
});

test('turned away he still works: he faces the front before the glare ends', () => {
  const tom = createTom();
  tom.run(6, { mood: 'sitting', away: true });
  const frames = tom.run(1.9, { mood: 'glare', away: true, lookAt: [1300, 180] });
  assert.ok(frames.at(-1).headTurn < 0.05 && frames.at(-1).bodyTurn < 0.1, `${frames.at(-1).bodyTurn}`);
  assert.ok(frames.at(-1).glare > 0.9);
  let taps = 0;
  const button = { at: [1300, 180], radius: 46 };
  tom.run(4, { mood: 'longPaw', away: true, button, onTap: () => { taps += 1; } });
  assert.equal(taps, 1);
  assert.ok(tom.run(8, { mood: 'sitting', away: true }).at(-1).bodyTurn === 1, 'then he turns away again');
});

test('reduced motion: only his face and the marks change', () => {
  for (const [name, { variants }] of Object.entries(REACTIONS)) {
    for (let variant = 0; variant < variants; variant += 1) {
      const tom = createTom();
      const scene = { mood: 'sitting', still: true };
      const [before] = tom.run(FRAME, scene);
      for (const state of play(tom, name, variant, scene)) {
        assert.deepEqual([state.head, state.left.line, state.right.line, state.tailAngles, state.nod, state.tilt],
          [before.head, before.left.line, before.right.line, before.tailAngles, before.nod, before.tilt], name);
        assert.ok(!state.purr || Math.abs(state.purr[0].y - state.purr[1].y) < 0.01);
      }
    }
  }
});
