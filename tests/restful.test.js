// The restful Tom, who sits on a desktop all day and draws as little as he can.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnimator } from '../web/js/cat/animate.js';
import { TOM } from '../web/js/core/cat-config.js';
import { mood, untilNextMood } from '../web/js/core/mood.js';

/** Ten minutes of one mood, waiting exactly as long as he asks. Counts the drawings after he settled. */
function drawings(name, restful) {
  let seed = 5;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const animator = createAnimator({ look: TOM, draw: () => {}, random, restful });
  const FRAME = 1 / 30;
  let count = 0;
  let still = 0;
  for (let time = 0; time < 600;) {
    const wait = animator.step(FRAME, { mood: name });
    if (time > 20) count += 1;
    if (wait > FRAME) {
      animator.rest(wait - FRAME);
      if (time > 20) still += wait;
      time += wait;
    } else time += FRAME;
  }
  return { perMinute: count / (580 / 60), still: still / 580 };
}

test('sitting, sleeping, hanging and working beside you, he is still most of the time', () => {
  for (const name of ['sitting', 'sleeping', 'hanging', 'working']) {
    const { still } = drawings(name, true);
    assert.ok(still > 0.6, `${name}: still ${Math.round(still * 100)}% of the time`);
  }
});

test('asleep he breathes in a few drawings', () => {
  const { perMinute } = drawings('sleeping', true);
  assert.ok(perMinute > 10 && perMinute < 90, `${perMinute} a minute`);
  assert.ok(drawings('sleeping', false).perMinute > 1500, 'on the web page he never stops breathing');
});

test('he still breathes, blinks and swings his paws', () => {
  const seen = { rise: 0, closed: 0, swing: 0 };
  for (const name of ['sitting', 'sleeping', 'hanging']) {
    const animator = createAnimator({
      look: TOM, restful: true, random: () => 0.5,
      draw: (state) => {
        seen.rise = Math.max(seen.rise, state.rise ?? 0);
        if (name === 'sitting') seen.closed = Math.max(seen.closed, state.closed);
        if (name === 'hanging') seen.swing = Math.max(seen.swing, Math.abs(state.left.line.at(-1)[0] - animatorRest(state)));
      },
    });
    let rest;
    const animatorRest = (state) => { rest ??= state.left.line.at(-1)[0]; return rest; };
    for (let i = 0; i < 60 * 90; i += 1) animator.step(1 / 60, { mood: name });
  }
  assert.ok(seen.rise > 0.028, `rise ${seen.rise}`);
  assert.ok(seen.closed > 0.99, `blink ${seen.closed}`);
  assert.ok(seen.swing > 5, `swing ${seen.swing}`);
});

test('he knows when his mood changes next', () => {
  const situations = [{ activeAt: 0 }, { activeAt: 0, typedAt: 3000 }, { activeAt: 0, breakSince: 1000 }, { activeAt: 0, distractionSince: 500 }];
  for (const signals of situations) {
    let now = 3001;
    for (let i = 0; i < 8; i += 1) {
      const wait = untilNextMood(signals, now);
      if (wait === Infinity) break;
      const before = mood(signals, now);
      for (let part = 0; part < 1; part += 0.1) assert.equal(mood(signals, now + wait * part * 0.999), before);
      now += wait;
    }
    assert.equal(mood(signals, now), mood(signals, now + 1e7), 'nothing changes after the last moment');
  }
});

test('he knows that in the breaks between rounds too', () => {
  for (const breakKind of ['short', 'long']) {
    const signals = { activeAt: 1000, breakSince: 1000, breakKind, warnAt: 241_000 };
    let now = 1001;
    while (now < 241_000) {
      const wait = untilNextMood(signals, now);
      const before = mood(signals, now);
      for (let part = 0; part < 1; part += 0.1) assert.equal(mood(signals, now + wait * part * 0.999), before);
      now += wait;
    }
  }
});

test('with a hard edge he breathes in even fewer drawings', () => {
  const often = drawings('sleeping', true).perMinute;
  assert.ok(drawings('sleeping', { hardEdge: () => true }).perMinute < 0.9 * often);
});
