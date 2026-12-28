// Hearts, sparkles, purring lines and small annoyed marks around his head.
import { headPoint } from './head.js';
import { createHearts } from './hearts.js';
import { MOST_SPARKLES } from './props.js';
import { clamp, ramp } from './shapes.js';

const FADE = 4; // per second
const SPARKLES = [[480, 176, 1.7], [128, 150, 1.4], [516, 262, 1.2], [84, 226, 1.7], [454, 96, 1.3]];
const SPARKLE_LIFE = 1.3;
const PURRING = 13; // small shakes per second

export function createMarks() {
  const hearts = createHearts();
  let sparkles = [];
  let wait = 0;
  let turn = 0;
  let purr = 0;
  let annoyed = 0;
  let time = 0;
  const towards = (value, goal, dt) => value + clamp(goal - value, -FADE * dt, FADE * dt);

  const beside = ({ head: [x, y], sink }) => [x, y + sink];
  function around(state, shake) {
    const [left, right] = [headPoint(state, [92, 366]), headPoint(state, [508, 366])];
    const [x, y] = headPoint(state, [440, 96]);
    return {
      purr: purr > 0 ? [
        { x: left[0] - shake, y: left[1], shown: purr }, { x: right[0] + shake, y: right[1], shown: purr },
      ] : undefined,
      annoyed: annoyed > 0 ? { x: x + 26, y, tilt: 24, size: 0.7 + 0.3 * annoyed, shown: annoyed } : undefined,
    };
  }
  return {
    get any() { return hearts.any || sparkles.length > 0 || purr > 0 || annoyed > 0; },
    /** wanted: { hearts, sparkles, purr, annoyed }, each true while it should show. */
    step(dt, wanted, state) {
      time += dt;
      wait -= dt;
      const [bx, by] = beside(state);
      if (!wanted.sparkles) wait = Math.min(wait, 0);
      else if (wait <= 0 && sparkles.length < MOST_SPARKLES) {
        const [x, y, size] = SPARKLES[turn % SPARKLES.length];
        sparkles.push({ x: x + bx, y: y + by, size, age: 0 });
        turn += 1;
        wait = 0.28;
      }
      for (const sparkle of sparkles) sparkle.age += dt;
      sparkles = sparkles.filter(({ age }) => age < SPARKLE_LIFE);
      purr = towards(purr, wanted.purr ? 1 : 0, dt);
      annoyed = towards(annoyed, wanted.annoyed ? 1 : 0, dt);
      return {
        hearts: hearts.step(dt, Boolean(wanted.hearts), [bx, by]),
        sparkles: sparkles.map(({ x, y, size, age }) => {
          const shown = ramp(age, 0, 0.3) * (1 - ramp(age, 0.7, SPARKLE_LIFE));
          return { x, y: y - 14 * age, size: size * (0.5 + 0.5 * shown), tilt: 14 * age, shown };
        }),
        ...around(state, 2 * Math.sin(time * Math.PI * 2 * PURRING)),
      };
    },
    /** The same marks in fixed places, for people who prefer less motion. */
    still(wanted, state) {
      hearts.clear();
      sparkles = [];
      purr = wanted.purr ? 1 : 0;
      annoyed = wanted.annoyed ? 1 : 0;
      const [bx, by] = beside(state);
      return {
        hearts: wanted.hearts ? hearts.still([bx, by]) : [],
        sparkles: wanted.sparkles ? SPARKLES.slice(0, 3).map(([x, y, size]) => ({ x: x + bx, y: y + by, size, shown: 1 })) : [],
        ...around(state, 0),
      };
    },
  };
}
