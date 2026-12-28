// How being petted looks, frame by frame: exact points, fur, blending and marks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { pose } from '../web/js/cat/poses.js';
import { MOST_FUR, MOST_HEARTS } from '../web/js/cat/props.js';
import { PETTED_AREAS } from '../web/js/cat/react.js';
import { TOM } from '../web/js/core/cat-config.js';
import { REACTIONS } from '../web/js/core/reactions.js';
import {
  clean, createTom, FRAME, landmarks, largestStep, petted, play, stroke,
} from './moving.js';

/** Where each area is while he sits, on both sides. */
const SPOTS = {
  forehead: [340, 180], crown: [340, 146], cheek: [390, 250], chin: [330, 305], earBase: [402, 160], chest: [350, 400], flank: [420, 450],
  back: [350, 450], tailBase: [430, 640], leg: [370, 520],
};
const mirrored = ([x, y]) => [600 - x, y];

for (const mood of ['sitting', 'hanging', 'licking', 'sleeping', 'tapStare', 'typing', 'away']) {
  test(`${mood}: petting any area blends in and out without a jump`, () => {
    const scene = mood === 'away' ? { mood: 'sitting', away: true } : { mood };
    const tom = createTom();
    tom.run(mood === 'away' ? 6 : 3.5, scene);
    for (const area of PETTED_AREAS) {
      for (const grain of [0.8, -0.9]) {
        const what = `${area} ${grain} while ${mood}`;
        const frames = [tom.drawn.at(-1), ...stroke(tom, area, scene, { at: SPOTS[area] ?? [380, 500], grain, seconds: 1 }), ...tom.run(0.7, scene)];
        const largest = largestStep(frames);
        assert.ok(largest.head < 5, `${what}: head ${largest.head}`);
        assert.ok(Math.max(largest.left, largest.right) < 24, `${what}: paws ${largest.left} ${largest.right}`);
        assert.ok(largest.tailTip < 24, `${what}: tail ${largest.tailTip}`);
        frames.filter((_, i) => i % 25 === 0).forEach(clean);
      }
    }
    const last = tom.run(5, scene).at(-1);
    assert.ok(Math.abs(last.lean) < 0.02 && Math.abs(last.tilt - pose(mood, TOM).tilt) < 0.1, 'and he returns');
  });
}

test('he looks at the spot first, then leans towards it and closes his eyes', () => {
  for (const mirror of [false, true]) {
    const way = mirror ? -1 : 1;
    for (const area of ['cheek', 'forehead', 'earBase', 'flank', 'chest', 'back']) {
      const tom = createTom();
      const [start] = tom.run(1, { mood: 'sitting' }).slice(-1);
      const at = mirror ? mirrored(SPOTS[area]) : SPOTS[area];
      const frames = stroke(tom, area, { mood: 'sitting' }, { side: mirror ? 0 : 1, at });
      const early = frames[Math.round(0.25 / FRAME)];
      assert.ok(early.gaze[0] * way > 1 && early.closed < 0.5, `${area}: looks ${early.gaze[0]}`);
      const moved = landmarks(frames.at(-1)).head[0] - landmarks(start).head[0];
      assert.ok(moved * way > 1.5, `${area}: leans ${moved}`);
      assert.ok(frames.at(-1).closed > 0.25, area);
    }
  }
});

test('the further from his middle, the more he leans', () => {
  for (const [area, y] of [['forehead', 185], ['chest', 400], ['flank', 450]]) {
    const [near, far] = [320, 400].map((x) => {
      const tom = createTom();
      tom.run(1, { mood: 'sitting' });
      return landmarks(stroke(tom, area, { mood: 'sitting' }, { at: [x, y] }).at(-1)).head[0] - 300;
    });
    assert.ok(far > near + 2, `${area}: ${near} ${far}`);
  }
});

test('against the fur he leans away and glares, and from what he dislikes too', () => {
  for (const area of ['cheek', 'flank', 'chest']) {
    const tom = createTom();
    tom.run(1, { mood: 'sitting' });
    const last = stroke(tom, area, { mood: 'sitting' }, { at: SPOTS[area], grain: -0.9 }).at(-1);
    assert.ok(landmarks(last).head[0] < landmarks(tom.drawn[0]).head[0] - 1.5, `${area} ${landmarks(last).head[0]}`);
    assert.ok(last.glare > 0.6 && last.closed < 0.2 && last.ears[0] < -8, area);
  }
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  const last = stroke(tom, 'leg', { mood: 'sitting' }, { at: SPOTS.leg }).at(-1);
  assert.ok(last.lean < -5, 'off the leg that is touched');
  assert.ok(last.right.line.at(-1)[1] < 642 && last.left.line.at(-1)[1] > 645, 'which he lifts a little');
});

test('from cheek to chin: both show at once, and his head moves on without going back', () => {
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  stroke(tom, 'cheek', { mood: 'sitting' }, { at: SPOTS.cheek });
  const frames = [];
  for (let i = 0; i < 90; i += 1) {
    const rises = 1 - Math.exp(-5 * i * FRAME);
    frames.push(...tom.run(FRAME, {
      mood: 'sitting',
      petting: {
        areas: [{ area: 'cheek', side: 1, at: SPOTS.cheek, strength: Math.exp(-2.6 * i * FRAME) }, { area: 'chin', side: 0, at: SPOTS.chin, strength: rises }],
        variant: 0, age: 1.4 + i * FRAME, grain: 0,
      },
    }));
  }
  assert.ok(Math.min(...frames.map((state) => state.closed)) > 0.95, 'his eyes stay closed');
  frames.slice(1).forEach((state, i) => assert.ok(state.nod <= frames[i].nod + 0.01, 'his chin only goes up'));
  assert.ok(frames.at(-1).nod < -5 && frames.at(-1).head[0] < 8);
});

test('marks start at the touched point, follow the stroke, and never pile up', () => {
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  let most = { fur: 0, hearts: 0 };
  let hearts = 0;
  for (let i = 0; i < 600; i += 1) {
    const at = [390 + 30 * Math.sin(i / 5), 250];
    const [state] = tom.run(FRAME, {
      mood: 'sitting', petting: petted('cheek', { at, age: i * FRAME }), mark: { at, way: [Math.cos(i / 5), 0], moving: true, against: false },
    });
    if (i === 3) assert.ok(Math.hypot(state.fur[0].x - 390, state.fur[0].y - 250) < 20, 'fur at the point');
    const born = state.hearts.length > hearts && state.hearts.at(-1);
    hearts = state.hearts.length;
    if (born) assert.ok(Math.hypot(born.x - at[0], born.y - at[1]) < 45, 'hearts start there too');
    if (i > 120) assert.ok(Math.abs((state.purr[0].x + state.purr[1].x) / 2 - at[0]) < 34, 'purring lines follow');
    most = { fur: Math.max(most.fur, state.fur.length), hearts: Math.max(most.hearts, state.hearts.length) };
  }
  assert.ok(most.fur > 1 && most.fur <= MOST_FUR && most.hearts <= MOST_HEARTS, JSON.stringify(most));
  const cross = play(createTom(), 'annoyed', 0, { mood: 'sitting' }, { at: [220, 260] }).at(-1).annoyed;
  assert.ok(Math.hypot(cross.x - 220, cross.y - 260) < 30, 'annoyed marks too');
  const rest = tom.run(5, { mood: 'sitting' }).at(-1);
  assert.deepEqual([rest.fur.length, rest.hearts.length, rest.purr], [0, 0, undefined]);
});

test('only the touched whiskers twitch, and only the touched hind foot curls', () => {
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  const twitch = play(tom, 'whiskers', 0, { mood: 'sitting' }, { side: 0 });
  assert.ok(Math.max(...twitch.map((state) => state.whiskers[0])) > 5);
  assert.ok(twitch.every((state) => state.whiskers[1] === 0));
  assert.ok(Math.max(...twitch.map((state) => state.yaw)) > 6, 'and he turns his face away');
  const other = createTom();
  other.run(3.5, { mood: 'licking' });
  const curl = play(other, 'foot', 0, { mood: 'licking' }, { side: 1 });
  assert.ok(Math.max(...curl.map((state) => state.feet[1])) > 0.9);
  assert.ok(curl.every((state) => state.feet[0] === 0));
});

test('a touched tail tip twitches on its own, and a scratched base lifts his tail', () => {
  for (const mood of ['sitting', 'hanging']) {
    const tom = createTom();
    const [before] = tom.run(3.5, { mood }).slice(-1);
    const { tailAngles } = before;
    const frames = play(tom, 'tailTip', 0, { mood }, { at: mood === 'sitting' ? [230, 690] : [546, 455] });
    const moved = (i) => Math.max(...frames.map((state) => Math.abs(state.tailAngles[i] - tailAngles[i])));
    // The pose is 3.5 seconds old, and his tail may still be settling a little.
    assert.ok(moved(35) > 0.4 && moved(12) < 0.03, `${mood}: ${moved(35)} ${moved(12)}`);
  }
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  const last = stroke(tom, 'tailBase', { mood: 'sitting' }, { at: SPOTS.tailBase, seconds: 3 }).at(-1);
  assert.ok(landmarks(last).tailTip[1] < 480, `up to ${landmarks(last).tailTip[1]}`);
  assert.ok(last.closed > 0.4 && last.closed < 0.6);
});

test('reduced motion: only his face and the marks change, and nothing moves by itself', () => {
  const body = ({ head, left, right, tailAngles, nod, tilt, lean, feet, whiskers }) => (
    [head, left.line, right.line, tailAngles, nod, tilt, lean, feet, whiskers]);
  const scene = { mood: 'sitting', still: true };
  for (const [name, { variants }] of Object.entries(REACTIONS)) {
    for (let variant = 0; variant < variants; variant += 1) {
      const tom = createTom();
      const [before] = tom.run(FRAME, scene);
      for (const state of play(tom, name, variant, scene).filter((_, i) => i % 9 === 0)) assert.deepEqual(body(state), body(before), name);
    }
  }
  for (const area of PETTED_AREAS) {
    const tom = createTom();
    const [before] = tom.run(FRAME, scene);
    const frames = stroke(tom, area, scene, { at: SPOTS[area] ?? [380, 500] });
    for (const state of frames.filter((_, i) => i % 9 === 0)) {
      assert.deepEqual(body(state), body(before), area);
      assert.deepEqual([state.closed, state.purr, state.hearts, state.fur], [frames[0].closed, frames[0].purr, frames[0].hearts, frames[0].fur], area);
    }
    assert.equal(frames[0].fur.length, 1);
  }
});
