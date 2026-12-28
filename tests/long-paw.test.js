// Tom's long paw, from the glare to the tap and back.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BUTTON, createTom, distance, FRAME, largestStep } from './moving.js';

test('the long paw stretches slowly, taps the real button once and pulls back', () => {
  for (const at of [BUTTON.at, [-700, 250], [900, 1100], [-40, 900]]) {
    const tom = createTom();
    tom.run(1.9, { mood: 'glare', lookAt: at });
    let open = true;
    let taps = 0;
    let tappedAt;
    const side = at[0] < 300 ? 'left' : 'right';
    const frames = [];
    for (let i = 0; i < 6 * 60; i += 1) {
      frames.push(...tom.run(FRAME, {
        mood: open ? 'longPaw' : 'sitting',
        button: open ? { at, radius: 46 } : undefined,
        onTap() {
          taps += 1;
          tappedAt = i;
          open = false;
          const paw = tom.animator.state[side].line.at(-1);
          assert.ok(distance(paw, at) < 46, `the paw is on the button, ${distance(paw, at)} away`);
        },
      }));
    }
    assert.equal(taps, 1);
    assert.ok(tappedAt * FRAME > 1.2 && tappedAt * FRAME < 3.2, `${tappedAt * FRAME} seconds`);
    assert.equal(tom.animator.reaching, undefined);
    assert.ok(distance(frames.at(-1)[side].line.at(-1), side === 'left' ? [264.8, 646] : [335.2, 646]) < 1);
    const reachDistance = distance(at, [side === 'left' ? 254 : 346, 462]);
    const { left, right } = largestStep(frames);
    assert.ok(Math.max(left, right) < 25 + reachDistance * 0.045, `${at}: ${left} ${right}`);
  }
});

test('if the window is closed first, he never taps and relaxes', () => {
  for (const wait of [0.2, 0.9, 1.5]) {
    const tom = createTom();
    tom.run(1.9, { mood: 'glare', lookAt: BUTTON.at });
    const onTap = () => assert.fail('tapped a window that was gone');
    tom.run(wait, { mood: 'longPaw', button: BUTTON, onTap });
    const after = tom.run(4, { mood: 'sitting', onTap });
    assert.ok(after.at(-1).glare < 0.01, 'his face relaxes');
    assert.equal(after.at(-1).left.stand, 1);
    assert.equal(after.at(-1).right.stand, 1);
  }
});
