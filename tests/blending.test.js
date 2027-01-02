// Every change from one pose to another, checked frame by frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnimator } from '../web/js/cat/animate.js';
import { layers } from '../web/js/cat/rig.js';
import { onCanvas } from '../web/js/cat/head.js';
import { TOM } from '../web/js/core/cat-config.js';
import { distance, FRAME, landmarks, moods, sceneFor } from './moving.js';

test('he moves between any two poses without sudden jumps', () => {
  for (const from of moods) {
    for (const to of moods) {
      const move = `${from} to ${to}`;
      let before;
      let frame = 0;
      const animator = createAnimator({
        look: TOM,
        random: () => 0.5,
        draw(state) {
          frame += 1;
          if (frame < 120) return;
          const now = { ...landmarks(state), layers: layers(state) };
          if (before) {
            // In canvas units; 10 is under 3 pixels on screen. His tail tip has the longest way to go.
            const step = (name) => distance(before[name], now[name]);
            assert.ok(step('head') < 12, `${move}: head ${step('head')}`);
            assert.ok(step('tailTip') < 34 && step('tailMiddle') < 19, `${move}: tail ${step('tailTip')} ${step('tailMiddle')}`);
            if (from !== 'longPaw' && to !== 'longPaw') assert.ok(step('left') < 36 && step('right') < 36, `${move}: paws`);

            // Parts only change layer while they are not in front of each other.
            const chin = onCanvas(state, [300, 412])[1];
            if (before.layers.tail !== now.layers.tail) assert.ok(chin < 560, `${move}: tail at chin ${chin}`);
            for (const side of ['left', 'right']) {
              const paw = state[side].line.at(-1)[1] - 34;
              if (before.layers[side] !== now.layers[side]) assert.ok(paw > chin || state.curl > 0.35, `${move}: ${side} paw`);
            }
          }
          before = now;
        },
      });
      for (let i = 0; i < 120; i += 1) animator.step(FRAME, sceneFor(from));
      for (let i = 0; i < 150; i += 1) animator.step(FRAME, sceneFor(to));
    }
  }
});
