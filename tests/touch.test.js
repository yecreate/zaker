// Touching him: gestures, areas, moods, and how touch, typing and focus go together.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { finder, partAt } from '../web/js/cat/areas.js';
import { earOutline, headPoint, noseAt } from '../web/js/cat/head.js';
import { hindLine, tailShape } from '../web/js/cat/parts.js';
import { pose, POSE_NAMES } from '../web/js/cat/poses.js';
import { AREAS } from '../web/js/core/areas.js';
import { OPTIONS, TOM } from '../web/js/core/cat-config.js';
import { createGestures } from '../web/js/core/gestures.js';
import { createReactions, FACES_YOU, FOCUS_PAUSE, REACTIONS } from '../web/js/core/reactions.js';

/* ---------- Gestures ---------- */

function hand(area = 'forehead') {
  const seen = [];
  let on = area && { area, side: 0 };
  const gestures = createGestures({
    partAt: () => on,
    onTap: ({ area: where, quick }) => seen.push(`tap ${where} ${quick}`),
    onHold: ({ area: where }) => seen.push(`hold ${where}`),
    onStroke: ({ area: where, rough }) => seen.push(`${rough ? 'rough' : 'stroke'} ${where}`),
  });
  let time = 1000;
  return {
    seen,
    gestures,
    over(next, more) { on = next && { area: next, side: 0, ...more }; },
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
  const him = hand('earTip');
  him.over('earTip', { stroked: 'earBase' }); // one place for a finger, two meanings
  for (let i = 0; i < 3; i += 1) { him.down(); him.wait(80); him.up(); him.wait(200); }
  assert.deepEqual(him.seen.splice(0), ['tap earTip 1', 'tap earTip 2', 'tap earTip 3']);
  for (let i = 0; i < 12; i += 1) { him.down(); him.wait(80); him.up(); him.wait(200); }
  assert.equal(him.seen.splice(0).at(-1), 'tap earTip 15', 'however long it goes on');
  him.wait(800); him.down(); him.wait(80); him.up();
  assert.deepEqual(him.seen.splice(0), ['tap earTip 1']);
  him.down(); him.wait(400); him.wait(400); him.up();
  assert.deepEqual(him.seen.splice(0), ['hold earTip'], 'a hold counts once, and is not a tap');
  him.down(); him.rub(); him.up();
  assert.ok(him.seen.length > 5 && him.seen.every((what) => what === 'stroke earBase'), 'a stroke there is for the base of his ear');
});

test('slow strokes are gentle, fast rubbing is rough', () => {
  const him = hand('forehead');
  him.down(); him.rub({ reach: 60, every: 60 }); him.up();
  assert.ok(!him.seen.splice(0).some((what) => what.startsWith('rough')));
  him.down(); him.rub({ reach: 160, every: 16, steps: 40 }); him.up();
  assert.equal(him.seen.at(-1), 'rough forehead');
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
  him.over('forehead');
  him.up();
  assert.deepEqual(him.seen, []);
  assert.equal(him.down(), true);
  him.up(true);
  assert.deepEqual(him.seen, []);
});

test('a stroke passes on the exact point, the way it goes and how the fur lies there', () => {
  const seen = [];
  const gestures = createGestures({
    partAt: (x, y) => ({ area: 'cheek', side: 1, at: [x * 2, y * 2], fur: [1, 0] }), onTap() {}, onHold() {}, onStroke: (stroke) => seen.push(stroke),
  });
  gestures.down({ id: 1, x: 0, y: 0, time: 0, finger: true });
  for (let i = 1; i < 9; i += 1) gestures.move({ id: 1, x: i * 6, y: 0, time: i * 40, finger: true });
  assert.deepEqual([seen.at(-1).at, seen.at(-1).way, seen.at(-1).fur, seen.at(-1).side], [[96, 0], [6, 0], [1, 0], 1]);
});

/* ---------- Areas ---------- */

const looks = OPTIONS.ears.flatMap((ears) => OPTIONS.tail.flatMap((tail) => (
  OPTIONS.pattern.map((pattern) => ({ ...TOM, ears, tail, pattern })))));
const UPRIGHT = ['sitting', 'glare', 'petted', 'tapStare', 'typing', 'hanging', 'licking'];

test('the code and the approved table name the same areas', () => {
  const table = readFileSync(new URL('../docs/touch-areas.md', import.meta.url), 'utf8');
  const rows = [...table.matchAll(/^\| (?!Area|---)([^|]+) \|/gm)].map((row) => row[1]);
  const names = {
    forehead: 'Forehead', crown: 'Between the ears', cheek: 'Left / right cheek', chin: 'Chin', whiskers: 'Whiskers', nose: 'Nose',
    earTip: 'Ear tip', earBase: 'Ear base', chest: 'Chest', belly: 'Belly', flank: 'Left / right side', back: 'Back (turned or lying)',
    leg: 'Upper front leg', paw: 'Front paw', foot: 'Hind foot', tailBase: 'Tail base', tailMiddle: 'Tail middle', tailTip: 'Tail tip',
  };
  assert.deepEqual(rows.sort(), Object.values(names).sort());
  assert.deepEqual(Object.keys(names).sort(), Object.keys(AREAS).sort());
});

test('every area is found where it is drawn, for every ear, tail and pattern', () => {
  for (const look of looks) {
    for (const name of POSE_NAMES) {
      const state = pose(name, look);
      const find = finder(look, state);
      const what = `${look.ears} ${look.tail} ${name}`;
      const is = (point, area, side) => {
        const found = find(point);
        assert.equal(found?.area, area, `${what}: ${point.map(Math.round)}`);
        if (side !== undefined) assert.equal(found.side, side, `${what}: ${area}`);
      };
      for (const side of [0, 1]) {
        const outline = earOutline(look, state, side);
        const top = outline.reduce((best, point) => (point[1] < best[1] ? point : best));
        is([top[0], top[1] + 8], 'earTip', side);
        const [x, y] = [0, 1].map((axis) => outline.reduce((sum, point) => sum + point[axis], 0) / outline.length);
        is([x, y + 22], 'earBase', side);
      }
      if (name === 'away') {
        is([300, 470], 'back');
        is(headPoint(state, [300, 316]), 'crown');
        continue;
      }
      is(noseAt(state), 'nose');
      is(headPoint(state, [300, 160]), 'crown');
      is(headPoint(state, [300, 215]), 'forehead');
      is(headPoint(state, [185, 290]), 'cheek', 0);
      is(headPoint(state, [415, 290]), 'cheek', 1);
      if (UPRIGHT.includes(name) && name !== 'licking') {
        is(headPoint(state, [300, 385]), 'chin');
        is(headPoint(state, [115, 345]), 'whiskers', 0);
        is([300, 400 + state.sink], 'chest');
        is([300, 500 + state.sink], 'belly');
        is([185, 430 + state.sink], 'flank', 0);
        is([415, 430 + state.sink], 'flank', 1);
      }
      if (['sitting', 'glare', 'petted', 'tapStare'].includes(name)) {
        for (const [side, x] of [[0, 262], [1, 338]]) {
          is([x, 630], 'paw', side);
          is([side ? 368 : 232, 520], 'leg', side);
        }
      }
      if (name === 'licking') for (const side of [0, 1]) is(hindLine(state, side).at(-1), 'foot', side);
      if (name === 'sleeping') is([400, 500], 'back');
      if (['typing', 'hanging', 'licking', 'tapStare'].includes(name) && look.tail !== 'short') {
        const { line } = tailShape(look, state);
        const at = (part) => { const [x, y] = line[Math.round(part * (line.length - 1))]; return [x, y + state.sink]; };
        is(at(0.97), 'tailTip');
        is(at(0.7), 'tailMiddle');
      }
    }
  }
});

test('the curled tail has a base, a middle and a tip, and is covered to its edge', () => {
  const find = finder(TOM, pose('sitting', TOM));
  assert.deepEqual([[440, 640], [340, 700], [225, 690], [470, 660]].map((at) => find(at)?.area), ['tailBase', 'tailMiddle', 'tailTip', 'tailBase']);
});

test('a finger gets fewer, larger areas; ears and tail mean different things for taps and strokes', () => {
  const state = pose('sitting', TOM);
  const find = finder(TOM, state, { finger: true, scale: 240 / 673 });
  const seen = new Set();
  for (let x = 60; x < 540; x += 6) {
    for (let y = 60; y < 740; y += 6) {
      const found = find([x, y]);
      if (found) seen.add(`${found.area}>${found.stroked}`);
    }
  }
  assert.deepEqual([...seen].sort(), [
    'belly>belly', 'cheek>cheek', 'chest>chest', 'chin>chin', 'earTip>earBase', 'flank>flank', 'forehead>forehead', 'leg>leg', 'nose>nose',
    'paw>paw', 'tailMiddle>tailBase', 'tailTip>tailTip',
  ]);
  assert.equal(find(headPoint(state, [300, 160])).area, 'forehead');
  assert.equal(find(headPoint(state, [135, 330])).area, 'cheek');
});

test('fingers get more room than a mouse, the closest part wins, and the point lands on him', () => {
  const state = pose('hanging', TOM);
  const beside = [state.left.line.at(-1)[0] - 65, state.left.line.at(-1)[1] + state.sink];
  assert.equal(partAt(TOM, state, beside), undefined);
  const found = partAt(TOM, state, beside, { finger: true });
  assert.deepEqual([found.area, found.side, found.exact], ['paw', 0, false]);
  assert.ok(Math.abs(found.at[0] - (beside[0] + 33)) < 2, 'the closest point of his paw');
  const between = (x) => partAt(TOM, pose('sitting', TOM), [x, 640], { finger: true });
  assert.deepEqual([between(292).side, between(308).side], [0, 1]);
  assert.equal(partAt(TOM, state, [40, 120], { finger: true }), undefined, 'the empty corner is not him');
});

test('parts behind the window or underneath him cannot be touched', () => {
  assert.equal(partAt(TOM, pose('hanging', TOM), [300, 760]), undefined);
  const asleep = finder(TOM, pose('sleeping', TOM), { finger: true });
  for (let x = 60; x < 560; x += 20) {
    for (let y = 440; y < 710; y += 20) assert.ok(!['paw', 'leg', 'foot', 'belly'].includes(asleep([x, y])?.area));
  }
});

test('his fur lies the way the table says, and follows legs and tail', () => {
  const find = finder(TOM, pose('sitting', TOM));
  const fur = (at) => find(at).fur?.map((value) => Math.round(value * 10) / 10);
  const state = pose('sitting', TOM);
  assert.deepEqual(fur(headPoint(state, [300, 215])), [0, -1]);
  assert.deepEqual([fur(headPoint(state, [185, 290])), fur(headPoint(state, [415, 290]))], [[-1, 0], [1, 0]]);
  assert.deepEqual(fur([300, 400]), [0, 1]);
  assert.equal(fur([262, 630]), undefined, 'none on his paws');
  assert.ok(fur([232, 520])[1] > 0.9, 'down his leg');
  assert.ok(find([340, 700]).fur[0] < -0.9, 'to the left along the curled tail');
  assert.ok(finder(TOM, pose('sleeping', TOM))([400, 500]).fur[0] > 0.9, 'from neck to tail');
});

test('the areas lean along with him', () => {
  const state = { ...pose('sitting', TOM), lean: 14 };
  const find = finder(TOM, state);
  assert.equal(find(noseAt(state)).area, 'nose');
  assert.ok(noseAt(state)[0] > 310);
  assert.equal(partAt(TOM, pose('sitting', TOM), [411, 330])?.area, undefined);
  assert.equal(find([411, 330]).area, 'flank');
});

/* ---------- Reactions ---------- */

const POINTS = { cheek: [215, 270], chin: [300, 310], forehead: [300, 190] };
const UP = [0, -1];

function cat({ activity = 'sitting', session = false, calm = false, seed = 5 } = {}) {
  let value = seed;
  const reactions = createReactions({ random: () => { value = (value * 16807) % 2147483647; return value / 2147483647; } });
  const him = {
    reactions,
    time: 1000,
    now: { activity, session, calm, distracted: false, pressed: false },
    pass(ms) {
      for (let left = ms; left > 0; left -= 50) {
        him.time += Math.min(50, left);
        reactions.update({ ...him.now }, him.time);
      }
      return him;
    },
    get view() { return reactions.view(him.time); },
    get shows() { return him.view.reaction?.name; },
    get feeling() { return him.view.feeling; },
    /** Strengths by area and side, such as { cheek0: 0.8 }. */
    get petted() { return Object.fromEntries((him.view.petting?.areas ?? []).map((one) => [`${one.area}${one.side}`, one.strength])); },
    tap(area, quick = 1, side = 0) { reactions.tap({ area, side, quick, at: POINTS[area] ?? [300, 400], time: him.time }); return him; },
    /** grain: 1 with the fur, -1 against it, 0 to and fro. */
    stroke(ms, area = 'forehead', { grain = 0, side = 0, ...more } = {}) {
      for (let gone = 0; gone < ms; gone += 50) {
        him.pass(50);
        const along = grain || (Math.floor(him.time / 200) % 2 ? 1 : -1);
        reactions.stroke({
          area, side, at: POINTS[area] ?? [300, 400], fur: UP, way: [0, -6 * along], rough: false, lasting: gone, time: him.time, ...more,
        });
      }
      return him;
    },
  };
  return him.pass(100);
}
const LIKED = ['forehead', 'crown', 'cheek', 'chin', 'earBase', 'chest', 'flank', 'back', 'tailBase', 'leg'];
const ACTS = {
  whiskers: 'whiskers', nose: 'nose', earTip: 'flick', belly: 'belly', paw: 'paw', foot: 'foot', tailMiddle: 'tail', tailTip: 'tailTip',
};
const offend = (him) => him.tap('forehead', 3).tap('forehead', 6).pass(3000);

test('every area has its own reaction to a tap, and he returns to what he was doing', () => {
  assert.deepEqual([...LIKED, ...Object.keys(ACTS)].sort(), Object.keys(AREAS).sort());
  for (const area of LIKED) {
    const him = cat().tap(area).pass(600);
    assert.equal(him.shows, undefined);
    assert.ok(him.petted[`${area}0`] > 0.8, area);
    assert.equal(him.pass(4000).view.petting, undefined, area);
  }
  for (const [area, name] of Object.entries(ACTS)) {
    const him = cat();
    assert.equal(him.tap(area).shows, name);
    assert.deepEqual(him.view.reaction.at, POINTS[area] ?? [300, 400]);
    assert.equal(him.pass(4000).shows, undefined);
  }
});

test('the same variation never comes twice in a row', () => {
  for (const [name, area] of [['belly', 'belly'], ['flick', 'earTip'], ['tail', 'tailMiddle'], ['whiskers', 'whiskers']]) {
    const him = cat();
    const seen = [];
    for (let i = 0; i < 12; i += 1) {
      seen.push(him.tap(area).view.reaction.variant);
      him.pass(60_000);
    }
    seen.slice(1).forEach((variant, i) => assert.notEqual(variant, seen[i], name));
    assert.equal(new Set(seen).size, REACTIONS[name].variants);
  }
});

test('moving to another area blends: one falls while the other rises, and nothing restarts', () => {
  const him = cat().stroke(900, 'cheek');
  const before = him.view.petting;
  let mixed = 0;
  let last = him.petted;
  for (let i = 0; i < 24; i += 1) {
    him.stroke(50, 'chin');
    const { cheek0 = 0, chin0 = 0 } = him.petted;
    assert.ok(cheek0 <= (last.cheek0 ?? 0) + 0.02 && chin0 >= (last.chin0 ?? 0) - 1e-9);
    assert.ok(Math.abs(cheek0 - (last.cheek0 ?? 0)) < 0.25 && Math.abs(chin0 - (last.chin0 ?? 0)) < 0.25, 'no jumps');
    if (cheek0 > 0.2 && chin0 > 0.2) mixed += 1;
    last = him.petted;
  }
  assert.ok(mixed >= 3, `${mixed} steps with both`);
  assert.equal(him.view.petting.variant, before.variant);
  assert.ok(him.view.petting.age > before.age, 'the same petting goes on');
});

test('left and right are separate', () => {
  const him = cat().stroke(600, 'cheek', { side: 0 }).stroke(150, 'cheek', { side: 1 });
  assert.ok(him.petted.cheek0 > 0.3 && him.petted.cheek1 > 0.3);
  assert.deepEqual([cat().tap('paw', 1, 1).view.reaction.side, cat().tap('paw', 1, 0).view.reaction.side], [1, 0]);
});

test('stroking with the fur pleases him most, to and fro is fine, against it annoys him', () => {
  const minutes = (grain) => { const him = cat(); let time = 0; while (him.feeling !== 'happy' && time < 9000) { him.stroke(200, 'cheek', { grain }); time += 200; } return time; };
  const [along, both] = [minutes(1), minutes(0)];
  assert.ok(along < both && both < 6000, `${along} ${both}`);
  const him = cat().stroke(100, 'cheek', { grain: -1 });
  assert.ok(him.view.petting.grain > -0.5 && !him.view.mark.against, 'the first movement is no reason to be annoyed');
  assert.equal(him.stroke(300, 'cheek', { grain: -1 }).shows, undefined, 'not at the first touch');
  assert.ok(him.view.petting.grain < -0.25, 'but it shows on his face');
  assert.equal(him.stroke(800, 'cheek', { grain: -1 }).shows, 'annoyed');
  assert.equal(him.stroke(2500, 'cheek', { grain: -1 }).feeling, 'annoyed');
  assert.equal(cat().stroke(6000, 'cheek', { grain: 0 }).shows, undefined);
});

test('areas he does not like need a moment under your hand, so passing over them is fine', () => {
  const him = cat().stroke(600, 'cheek').stroke(100, 'whiskers');
  assert.equal(him.shows, undefined);
  assert.equal(him.stroke(400, 'whiskers').shows, 'whiskers');
  assert.equal(cat().stroke(600, 'forehead').stroke(500, 'nose').shows, undefined, 'crossing his nose is petting his face');
  assert.equal(cat().stroke(300, 'nose').stroke(400, 'cheek').shows, undefined, 'also when the stroke began there');
  assert.equal(cat().stroke(900, 'nose').shows, 'nose');
  assert.equal(cat().stroke(800, 'belly').shows, 'belly');
});

test('rough strokes annoy him, and a hand that rests on him keeps petting', () => {
  const cross = cat().stroke(3200, 'forehead', { rough: true });
  assert.deepEqual([cross.shows, cross.feeling], ['annoyed', 'annoyed']);
  const him = cat();
  him.now.pressed = true;
  him.reactions.hold({ area: 'cheek', side: 0, at: POINTS.cheek, time: him.time });
  assert.ok(him.pass(8000).petted.cheek0 > 0.9);
  him.now.pressed = false;
  assert.equal(him.pass(4000).view.petting, undefined);
});

test('bothering him goes from annoyed to turned away, and time or petting restores it', () => {
  const him = cat();
  him.tap('forehead', 1).tap('forehead', 2).tap('forehead', 3);
  assert.deepEqual([him.shows, him.feeling], ['annoyed', 'annoyed']);
  him.tap('forehead', 6);
  assert.equal(him.feeling, 'away');
  assert.equal(him.pass(20_000).feeling, 'away');
  assert.notEqual(him.pass(15_000).feeling, 'away');
  assert.equal(him.pass(40_000).feeling, 'neutral');
  assert.equal(him.stroke(6000).feeling, 'happy');
});

test('repeating the same ear puts both ears back, and his paws have limits too', () => {
  for (const [area, name] of [['earTip', 'earsBack'], ['paw', 'annoyed'], ['foot', 'annoyed'], ['whiskers', 'annoyed'], ['nose', 'annoyed']]) {
    const him = cat().tap(area).pass(2200).tap(area).pass(2200).tap(area);
    assert.equal(him.shows, name, area);
  }
});

test('petting his back or head wins him over: first over his shoulder, then around', () => {
  for (const area of ['back', 'crown', 'flank']) {
    const him = offend(cat());
    assert.equal(him.view.away, true);
    him.stroke(1600, area);
    assert.deepEqual([him.shows, him.view.away], ['shoulder', true]);
    him.stroke(3500, area);
    assert.equal(him.view.away, false);
  }
  const him = offend(cat()).tap('back');
  assert.deepEqual([him.shows, him.feeling], ['ignore', 'away']);
  assert.equal(offend(cat()).stroke(1500, 'back', { grain: -1 }).shows, 'ignore', 'not against his fur');
});

test('asleep: gentle touches wake him slowly, a quick tap startles and annoys him', () => {
  const him = cat({ activity: 'sleeping' });
  him.stroke(200);
  assert.equal(him.shows, 'wake');
  assert.equal(him.view.awake, true);
  assert.equal(him.pass(6000).view.awake, false, 'and then he sleeps again');
  const other = cat({ activity: 'sleeping' }).tap('forehead');
  assert.deepEqual([other.shows, other.feeling], ['startle', 'annoyed']);
  assert.equal(other.view.awake, false);
});

/* ---------- Focus, typing and distractions ---------- */

test('during focus everything works as usual, and starting it changes nothing', () => {
  for (const session of [true, false]) {
    for (const [area, name] of Object.entries(ACTS)) assert.equal(cat({ session }).tap(area).shows, name);
    assert.ok(cat({ session }).tap('cheek').pass(500).tap('cheek').pass(500).petted.cheek0 > 0.8, 'no pause');
    assert.equal(offend(cat({ session })).view.away, true);
  }
  const him = offend(cat()).tap('back');
  him.now.session = true;
  him.pass(50);
  assert.deepEqual([him.shows, him.view.away, him.feeling], ['ignore', true, 'away']);
});

test('with a calm Tom: one small reaction during focus, a pause, and a clean start', () => {
  const him = cat({ session: true, calm: true });
  assert.equal(him.tap('tailMiddle').shows, 'glance');
  assert.ok(REACTIONS.glance.length <= 2500);
  him.pass(REACTIONS.glance.length + 100);
  for (let i = 1; i < 12; i += 1) assert.equal(him.tap('forehead', i).pass(1000).shows, undefined);
  assert.deepEqual([him.stroke(2000).shows, him.view.petting, him.feeling], [undefined, undefined, 'neutral']);
  assert.equal(him.pass(FOCUS_PAUSE).tap('nose').shows, 'glance');

  const other = offend(cat({ calm: true }));
  assert.equal(other.view.away, true, 'no limits without a session');
  other.now.session = true;
  other.pass(50);
  assert.deepEqual([other.view.away, other.feeling], [false, 'neutral']);
});

test('choosing a calm Tom during a session starts the limits but keeps his mood', () => {
  const him = offend(cat({ session: true }));
  him.now.calm = true;
  him.pass(100);
  assert.equal(him.view.away, true);
  assert.equal(him.tap('back').shows, 'ignore');
  him.pass(2000);
  assert.equal(him.tap('back').shows, undefined);
});

test('a distraction stops everything at once, touches wait, and his mood comes back', () => {
  for (const him of [cat().tap('belly'), cat().stroke(900, 'cheek'), offend(cat()).tap('back')]) {
    const { away } = him.view;
    him.now.distracted = true;
    him.pass(1);
    assert.deepEqual([him.shows, him.view.petting], [undefined, undefined]);
    assert.equal(him.tap('nose').stroke(500).shows, undefined);
    assert.equal(him.view.petting, undefined);
    him.now.distracted = false;
    assert.equal(him.pass(100).view.away, away);
  }
});

test('turned away he faces you while you type, and until you have not typed for 20 seconds', () => {
  const him = offend(cat());
  // Offended enough to stay that way for the whole test.
  const type = () => { him.reactions.typed(him.time); return him; };
  type();
  assert.equal(him.view.away, false);
  let turns = 0;
  for (let pause = 0; pause < 4; pause += 1) {
    him.pass(6000);
    him.tap('forehead', 6).pass(100); // still offended
    if (him.view.away) turns += 1;
    type();
  }
  assert.equal(turns, 0, 'short pauses change nothing');
  him.pass(FACES_YOU - 1000);
  assert.equal(him.view.away, false);
  assert.equal(him.pass(1100).view.away, true);
});

test('touch has no way to reach the timer, the session or the streak', () => {
  for (const file of ['core/gestures.js', 'core/reactions.js', 'core/temper.js', 'core/areas.js', 'cat/areas.js', 'cat/react.js', 'ui/tom.js', 'ui/input.js']) {
    const imports = [...readFileSync(new URL(`../web/js/${file}`, import.meta.url), 'utf8').matchAll(/from '([^']+)'/g)].map((found) => found[1]);
    for (const from of imports) assert.doesNotMatch(from, /session|focus|streak|quit|store|timer/, file);
  }
});
