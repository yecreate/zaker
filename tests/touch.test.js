// Touching him: gestures, body parts, moods and the rules during focus.
import test from 'node:test';
import assert from 'node:assert/strict';
import { partAt } from '../web/js/cat/areas.js';
import { earOutline, headPoint, noseAt } from '../web/js/cat/head.js';
import { pose, POSE_NAMES } from '../web/js/cat/poses.js';
import { OPTIONS, TOM } from '../web/js/core/cat-config.js';
import { createGestures } from '../web/js/core/gestures.js';
import { createReactions, FOCUS_PAUSE, REACTIONS } from '../web/js/core/reactions.js';

/* ---------- Gestures ---------- */

function hand(part = 'head') {
  const seen = [];
  let on = part && { part, side: 0 };
  const gestures = createGestures({
    partAt: () => on,
    onTap: ({ part: where, quick }) => seen.push(`tap ${where} ${quick}`),
    onHold: ({ part: where }) => seen.push(`hold ${where}`),
    onStroke: ({ part: where, rough }) => seen.push(`${rough ? 'rough' : 'stroke'} ${where}`),
  });
  let time = 1000;
  return {
    seen,
    gestures,
    over(next) { on = next && { part: next, side: 0 }; },
    wait(ms) { time += ms; gestures.tick(time); },
    down(x = 0, y = 0) { return gestures.down({ id: 1, x, y, time, finger: true }); },
    up(cancelled) { gestures.up({ id: 1, time, cancelled }); },
    /** Move to and fro, like stroking. */
    rub({ reach = 40, steps = 20, every = 40, id = 1, finger = true } = {}) {
      for (let i = 0; i < steps; i += 1) {
        time += every;
        gestures.move({ id, x: (reach / 4) * Math.abs(4 - (i % 8)), y: 0, time, finger });
      }
    },
  };
}

test('taps, quick taps, holding and strokes are told apart', () => {
  const him = hand('ear');
  for (let i = 0; i < 3; i += 1) { him.down(); him.wait(80); him.up(); him.wait(200); }
  assert.deepEqual(him.seen.splice(0), ['tap ear 1', 'tap ear 2', 'tap ear 3']);
  him.down(); him.wait(400); him.wait(400); him.up();
  assert.deepEqual(him.seen.splice(0), ['hold ear'], 'a hold counts once, and is not a tap');
  him.down(); him.rub(); him.up();
  assert.ok(him.seen.length > 5 && him.seen.every((what) => what === 'stroke head'), 'a stroke across his ear is for his head');
});

test('slow strokes are gentle, fast rubbing is rough', () => {
  const him = hand('head');
  him.down(); him.rub({ reach: 60, every: 60 }); him.up();
  assert.ok(!him.seen.splice(0).some((what) => what.startsWith('rough')));
  him.down(); him.rub({ reach: 160, every: 16, steps: 40 }); him.up();
  assert.equal(him.seen.at(-1), 'rough head');
});

test('a mouse that only passes by does nothing, stroking without a button works', () => {
  const him = hand('belly');
  for (let i = 0; i < 12; i += 1) him.gestures.move({ id: 9, x: i * 16, y: 0, time: 1000 + i * 16 });
  assert.deepEqual(him.seen, []);
  him.gestures.leave();
  him.rub({ id: 9, finger: false, steps: 30 });
  assert.equal(him.seen.at(-1), 'stroke belly');
});

test('a touch that starts next to him is never his, and a cancelled one is no tap', () => {
  const him = hand();
  him.over(null);
  assert.equal(him.down(), false);
  him.over('head');
  him.up();
  assert.deepEqual(him.seen, []);
  assert.equal(him.down(), true);
  him.up(true);
  assert.deepEqual(him.seen, []);
});

/* ---------- Body parts ---------- */

const looks = OPTIONS.ears.flatMap((ears) => OPTIONS.tail.flatMap((tail) => (
  OPTIONS.pattern.map((pattern) => ({ ...TOM, ears, tail, pattern })))));
const centre = (points) => [0, 1].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length);

test('every part is found where it is drawn, for every ear, tail and pattern', () => {
  for (const look of looks) {
    for (const name of POSE_NAMES) {
      const state = pose(name, look);
      const at = (point, options) => partAt(look, state, point, options)?.part;
      const what = `${look.ears} ${look.tail} ${name}`;
      for (const side of [0, 1]) {
        const found = partAt(look, state, centre(earOutline(look, state, side)));
        assert.deepEqual([found.part, found.side], ['ear', side], what);
      }
      if (name === 'away') {
        assert.equal(at([300, 470]), 'back');
        assert.notEqual(at(headPoint(state, [300, 316])), 'nose');
        continue;
      }
      assert.equal(at(noseAt(state)), 'nose', what);
      assert.equal(at(headPoint(state, [300, 190])), 'head', what);
      assert.equal(at(headPoint(state, [180, 330])), 'cheeks', what);
      if (['sitting', 'glare', 'petted', 'tapStare'].includes(name)) {
        assert.equal(at([300, 440]), 'belly', what);
        const paws = [[262, 640], [338, 640]].map((point) => partAt(look, state, point));
        assert.deepEqual(paws.map(({ part, side }) => `${part} ${side}`), ['paw 0', 'paw 1'], what);
      }
    }
  }
});

test('fingers get more room than a mouse, and the closest part wins', () => {
  const state = pose('hanging', TOM);
  const beside = [state.left.line.at(-1)[0] - 65, state.left.line.at(-1)[1] + state.sink];
  assert.equal(partAt(TOM, state, beside), undefined);
  assert.deepEqual(partAt(TOM, state, beside, { finger: true }), { part: 'paw', side: 0, exact: false });
  const between = (x) => partAt(TOM, pose('sitting', TOM), [x, 640], { finger: true });
  assert.deepEqual([between(292).side, between(308).side], [0, 1]);
  assert.equal(partAt(TOM, state, [40, 120], { finger: true }), undefined, 'the empty corner is not him');
});

test('parts behind the window or underneath him cannot be touched', () => {
  assert.equal(partAt(TOM, pose('hanging', TOM), [300, 760])?.part, undefined);
  for (let x = 60; x < 560; x += 20) {
    for (let y = 440; y < 710; y += 20) {
      assert.notEqual(partAt(TOM, pose('sleeping', TOM), [x, y], { finger: true })?.part, 'paw');
    }
  }
});

/* ---------- Reactions ---------- */

function cat({ activity = 'sitting', session = false, seed = 5 } = {}) {
  let value = seed;
  const reactions = createReactions({ random: () => { value = (value * 16807) % 2147483647; return value / 2147483647; } });
  const him = {
    reactions,
    time: 1000,
    now: { activity, session, distracted: false },
    pass(ms) {
      for (let left = ms; left > 0; left -= 100) {
        him.time += Math.min(100, left);
        reactions.update(him.now, him.time);
      }
      return him;
    },
    get shows() { return reactions.view(him.time).reaction?.name; },
    get feeling() { return reactions.view(him.time).feeling; },
    tap(part, quick = 1, side = 0) { reactions.tap({ part, side, quick, time: him.time }); return him; },
    stroke(ms, part = 'head', more = {}) {
      for (let gone = 0; gone < ms; gone += 50) {
        him.pass(50);
        reactions.stroke({ part, side: 0, rough: false, lasting: gone, time: him.time, ...more });
      }
      return him;
    },
  };
  return him.pass(100);
}

test('every part has its own reaction, and he returns to what he was doing', () => {
  const expected = { head: 'nuzzle', cheeks: 'purr', ear: 'flick', paw: 'paw', tail: 'tail', belly: 'belly', nose: 'nose' };
  for (const [part, name] of Object.entries(expected)) {
    const him = cat();
    assert.equal(him.tap(part).shows, name);
    him.pass(4000);
    assert.equal(him.shows, undefined);
  }
});

test('the same variation never comes twice in a row', () => {
  for (const [name, part] of [['nuzzle', 'head'], ['belly', 'belly'], ['flick', 'ear'], ['tail', 'tail']]) {
    const him = cat();
    const seen = [];
    for (let i = 0; i < 12; i += 1) {
      seen.push(him.tap(part).reactions.view(him.time).reaction.variant);
      him.pass(60_000);
    }
    seen.slice(1).forEach((variant, i) => assert.notEqual(variant, seen[i], name));
    assert.equal(new Set(seen).size, REACTIONS[name].variants);
  }
});

test('slow strokes make him melt, a long one ends in a slow blink, rough ones annoy him', () => {
  const him = cat();
  assert.equal(him.stroke(800).shows, 'melt');
  assert.equal(him.stroke(3000).shows, 'slowBlink');
  assert.equal(cat().stroke(500, 'cheeks').shows, 'purr');
  const cross = cat().stroke(3200, 'head', { rough: true });
  assert.equal(cross.shows, 'annoyed');
  assert.equal(cross.feeling, 'annoyed');
});

test('bothering him goes from annoyed to turned away, and time or petting restores it', () => {
  const him = cat();
  him.tap('head', 1).tap('head', 2).tap('head', 3);
  assert.deepEqual([him.shows, him.feeling], ['annoyed', 'annoyed']);
  him.tap('head', 6);
  assert.equal(him.feeling, 'away');
  assert.equal(him.pass(20_000).feeling, 'away');
  assert.notEqual(him.pass(15_000).feeling, 'away');
  assert.equal(him.pass(40_000).feeling, 'neutral');
  assert.equal(him.stroke(6000).feeling, 'happy');
});

test('repeating the same ear puts both ears back, and his paws have limits too', () => {
  const him = cat();
  const ears = [1, 2, 3].map(() => { him.tap('ear').pass(1700); return him.tap('ear').shows; });
  assert.ok(ears.includes('earsBack'));
  const paws = cat();
  paws.tap('paw').pass(2000).tap('paw').pass(2000).tap('paw');
  assert.equal(paws.shows, 'annoyed');
});

test('petting his back or head wins him over: first over his shoulder, then around', () => {
  for (const part of ['back', 'head']) {
    const him = cat();
    him.tap('head', 3).tap('head', 6).pass(3000);
    assert.equal(him.feeling, 'away');
    him.stroke(1600, part);
    assert.deepEqual([him.shows, him.feeling], ['shoulder', 'away']);
    him.stroke(3500, part);
    assert.notEqual(him.feeling, 'away');
  }
  const him = cat();
  him.tap('head', 3).tap('head', 6).pass(3000).tap('back');
  assert.deepEqual([him.shows, him.feeling], ['ignore', 'away']);
});

test('asleep: gentle touches wake him slowly, a quick tap startles and annoys him', () => {
  const him = cat({ activity: 'sleeping' });
  him.stroke(200);
  assert.equal(him.shows, 'wake');
  assert.equal(him.reactions.view(him.time).awake, true);
  assert.equal(him.pass(6000).reactions.view(him.time).awake, false, 'and then he sleeps again');
  const other = cat({ activity: 'sleeping' }).tap('head');
  assert.deepEqual([other.shows, other.feeling], ['startle', 'annoyed']);
  assert.equal(other.reactions.view(other.time).awake, false);
});

test('focus: one small reaction, then nothing for a while, and his mood stays', () => {
  const him = cat({ session: true });
  assert.equal(him.tap('tail').shows, 'glance');
  assert.ok(REACTIONS.glance.length <= 2500);
  him.pass(REACTIONS.glance.length + 100);
  for (let i = 1; i < 12; i += 1) assert.equal(him.tap('head', i).pass(1000).shows, undefined);
  assert.equal(him.stroke(2000).shows, undefined);
  assert.equal(him.feeling, 'neutral');
  assert.equal(him.pass(FOCUS_PAUSE).tap('nose').shows, 'glance');
});

test('starting focus makes him neutral and turns him to the front', () => {
  const him = cat();
  him.tap('head', 3).tap('head', 6);
  assert.equal(him.reactions.view(him.time).away, true);
  him.now = { ...him.now, session: true };
  him.pass(100);
  assert.deepEqual(him.reactions.view(him.time), { reaction: undefined, awake: false, away: false, feeling: 'neutral' });
});

test('a distraction stops any reaction at once and touches wait', () => {
  const him = cat().tap('belly');
  him.now = { ...him.now, distracted: true };
  him.pass(1);
  assert.equal(him.shows, undefined);
  assert.equal(him.tap('head').shows, undefined);
  him.now = { ...him.now, distracted: false };
  assert.equal(him.pass(100).tap('head').shows, 'nuzzle');
});
