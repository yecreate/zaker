// Hearts that float up while Tom is being petted.
import { HEARTS, MOST_HEARTS } from './props.js';
import { ramp } from './shapes.js';

const LIFE = 2.4;
const EVERY = 0.55;
const RISE = 120;

export function createHearts() {
  let floating = [];
  let wait = 0;
  let turn = 0;
  return {
    get any() { return floating.length > 0; },
    /** happy is true while he is stroked. Returns the hearts to draw, beside his head. */
    step(dt, happy, [x, y]) {
      wait -= dt;
      if (!happy) wait = 0;
      else if (wait <= 0 && floating.length < MOST_HEARTS) {
        floating.push({ place: HEARTS[turn % HEARTS.length], age: 0, from: [x, y] });
        turn += 1;
        wait = EVERY;
      }
      for (const heart of floating) heart.age += dt;
      floating = floating.filter(({ age }) => age < LIFE);
      return floating.map(({ place: [hx, hy, size, tilt], age, from }) => ({
        x: hx + from[0] + 7 * Math.sin(age * 2.2 + hx),
        y: hy + from[1] + 30 - RISE * (age / LIFE),
        size: size * (0.5 + 0.5 * ramp(age, 0, 0.5)),
        tilt: tilt + 5 * Math.sin(age * 1.8),
        shown: ramp(age, 0, 0.3) * (1 - ramp(age, LIFE - 0.9, LIFE)),
      }));
    },
    /** Hearts that don't move, in their approved places. */
    still: ([x, y]) => HEARTS.map(([hx, hy, size, tilt]) => ({ x: hx + x, y: hy + y, size, tilt, shown: 1 })),
    clear() { floating = []; },
  };
}
