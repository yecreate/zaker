// How Tom moves, checked frame by frame without a browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { catFrame } from '../web/js/cat/rig.js';
import { TOM } from '../web/js/core/cat-config.js';
import { BUTTON, createTom, FRAME, largestStep, moods, sceneFor } from './moving.js';

test('changing his mind halfway is smooth too', () => {
  const tom = createTom();
  let seed = 7;
  const next = (count) => { seed = (seed * 16807) % 2147483647; return seed % count; };
  const frames = [];
  for (let i = 0; i < 40; i += 1) frames.push(...tom.run(0.1 + next(12) / 10, sceneFor(moods[next(moods.length)])));
  const { head, tailTip } = largestStep(frames);
  assert.ok(head < 14, `head ${head}`);
  assert.ok(tailTip < 30, `tail ${tailTip}`);
});

test('nothing bounces: his head never passes the pose it moves to', () => {
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  const down = tom.run(5, { mood: 'sleeping' }).map((state) => state.curl);
  assert.ok(Math.max(...down) <= 1.0001);
  down.slice(1).forEach((value, i) => assert.ok(value >= down[i] - 1e-6));
  assert.equal(down.at(-1), 1);
});

test('every frame gives clean values, for every tail', () => {
  for (const tail of ['fluffy', 'slim', 'short']) {
    const look = { ...TOM, tail };
    const tom = createTom({ look, random: Math.random });
    const frames = moods.flatMap((mood) => tom.run(1.2, sceneFor(mood)));
    frames.filter((_, i) => i % 9 === 0).forEach((state) => {
      catFrame(look, state, (name, attribute, value) => (
        assert.doesNotMatch(String(value), /NaN|undefined|Infinity/, `${name} ${attribute}`)
      ));
    });
  }
});

test('paws take turns, one for every key press, and settle afterwards', () => {
  const tom = createTom();
  tom.run(1, { mood: 'typing' });
  const raised = [];
  for (let key = 0; key < 8; key += 1) {
    tom.animator.strike();
    const { lift } = tom.run(0.14, { mood: 'typing' }).at(-1);
    raised.push(lift[0] > lift[1] ? 'left' : 'right');
  }
  assert.deepEqual(raised, ['left', 'right', 'left', 'right', 'left', 'right', 'left', 'right']);
  const { lift } = tom.run(0.8, { mood: 'typing' }).at(-1);
  assert.ok(Math.max(...lift) < 0.02, 'paws rest on the keyboard');
});

test('his eyes reach the mouse before his head does', () => {
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  const frames = tom.run(3, { mood: 'sitting', lookAt: [2000, 200] });
  const arrival = (value) => frames.findIndex((state) => value(state) > 0.9 * value(frames.at(-1)));
  const [eyes, head] = [arrival((state) => state.gaze[0]), arrival((state) => state.yaw)];
  assert.ok(eyes * FRAME < 0.45, `eyes ${eyes}`);
  assert.ok(head > eyes * 2, `head ${head}, eyes ${eyes}`);
});

test('blinks are slow and complete', () => {
  const frames = createTom().run(12, { mood: 'sitting' });
  const closed = frames.filter((state) => state.closed > 0.05).length * FRAME;
  assert.ok(Math.max(...frames.map((state) => state.closed)) > 0.99);
  assert.ok(closed > 0.5, `${closed} seconds`);
});

test('he notices first, then glares', () => {
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  const frames = tom.run(1.9, { mood: 'glare', lookAt: BUTTON.at });
  assert.ok(frames[20].glare < 0.01 && frames[20].ears[0] > 1, 'ears up first');
  assert.ok(frames.at(-1).glare > 0.95 && frames.at(-1).ears[0] < -11, 'then the glare');
});

test('petting: eyes close, hearts float up, then he slowly returns to normal', () => {
  const tom = createTom();
  tom.run(1, { mood: 'sitting' });
  const petted = tom.run(2, { mood: 'petted', stroking: true });
  assert.ok(petted.at(-1).closed > 0.99);
  const [first, later] = [petted[30].hearts[0], petted[80].hearts[0]];
  assert.ok(later.y < first.y - 20, 'hearts rise');
  const after = tom.run(5, { mood: 'sitting' });
  assert.ok(after[30].closed > 0.25, 'eyes open slowly');
  assert.equal(after.at(-1).hearts.length, 0);
  assert.ok(after.at(-1).closed < 0.02);
});

test('petting him while he sleeps does not wake him', () => {
  const tom = createTom();
  tom.run(4, { mood: 'sleeping', session: true });
  const petted = tom.run(2, { mood: 'petted', stroking: true, session: true });
  assert.ok(petted.every((state) => state.curl > 0.99));
  assert.ok(petted.every((state) => state.fish === 0), 'the timer stays away from his face');
});

test('with reduced motion he changes pose at once and still closes windows', () => {
  const tom = createTom({ random: Math.random });
  const scene = { session: true, still: true };
  const frames = tom.run(10, { ...scene, mood: 'sitting', lookAt: [2000, 200] });
  assert.ok(frames.every((state) => state.closed === 0 && state.ears[0] === 0 && state.yaw === 0));
  assert.equal(tom.run(FRAME, { ...scene, mood: 'sleeping' })[0].curl, 1);
  let taps = 0;
  tom.run(1, { ...scene, mood: 'longPaw', button: BUTTON, onTap: () => { taps += 1; } });
  assert.ok(taps >= 1);
});

test('he rests when nothing happens, so the page can too', () => {
  const tom = createTom();
  tom.run(1, { mood: 'typing' });
  const waits = Array.from({ length: 60 * 12 }, () => tom.animator.step(FRAME, { mood: 'sitting' }));
  assert.ok(waits.some((wait) => wait > 0.2));
});
