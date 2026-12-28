// Hearts that float up from the place where Tom is being petted.
import { HEARTS, MOST_HEARTS } from './props.js';
import { ramp } from './shapes.js';

const LIFE = 2.4;
const EVERY = 0.55;
const RISE = 120;
// Around the touched point, and just above it so a finger doesn't cover them: [x, y, size, angle].
const START = [[16, -30, 2, 12], [-20, -24, 1.4, -10], [4, -38, 1.2, 6]];

export function createHearts() {
  let floating = [];
  let wait = 0;
  let turn = 0;
  return {
    get any() { return floating.length > 0; },
    /** happy is true while he enjoys it. aside is where they drift, so his face stays free. */
    step(dt, happy, at, aside = 0) {
      wait -= dt;
      if (!happy) wait = 0;
      else if (wait <= 0 && floating.length < MOST_HEARTS) {
        floating.push({ place: START[turn % START.length], age: 0, from: [...at], aside });
        turn += 1;
        wait = EVERY;
      }
      for (const heart of floating) heart.age += dt;
      floating = floating.filter(({ age }) => age < LIFE);
      return floating.map(({ place: [hx, hy, size, tilt], age, from, aside: drift }) => ({
        x: from[0] + hx + drift * ramp(age, 0, 1.6) + 6 * Math.sin(age * 2.2 + hx),
        y: from[1] + hy - RISE * (age / LIFE),
        size: size * (0.5 + 0.5 * ramp(age, 0, 0.5)),
        tilt: tilt + 5 * Math.sin(age * 1.8),
        shown: ramp(age, 0, 0.3) * (1 - ramp(age, LIFE - 0.9, LIFE)),
      }));
    },
    /** Hearts that don't move, in the same arrangement as the approved ones. */
    still: ([x, y]) => HEARTS.map(([hx, hy, size, tilt]) => (
      { x: x + (hx - 500) * 0.8, y: y + (hy - 190) * 0.8 - 24, size, tilt, shown: 1 })),
    clear() { floating = []; },
  };
}
