// What appears where he is touched: stroked fur, hearts, purring lines, sparkles
// and small annoyed marks. Every kind has a small fixed number that is reused.
import { createHearts } from './hearts.js';
import { MOST_FUR, MOST_SPARKLES } from './props.js';
import { clamp, ramp } from './shapes.js';

const FADE = 4; // per second
const FUR_LIFE = 0.75;
const FUR_EVERY = 26; // steps on his canvas
const SPARKLES = [[34, -30, 1.3], [-36, -22, 1.1], [8, -52, 1.5]];
const SPARKLE_LIFE = 1.1;
const PURRING = 13; // small shakes per second
const FOLLOWS = 9; // how quickly the purring lines follow the hand
const DRIFT = 46; // how far hearts float to the side
const DRIFT_PAST = 170; // from below his eyes, so they leave his face free

export function createMarks() {
  const hearts = createHearts();
  let fur = [];
  let lastFur = null;
  let sparkles = [];
  let wait = 0;
  let turn = 0;
  let purr = 0;
  let purrAt = null;
  let annoyed = 0;
  let annoyedAt = [440, 120];
  let time = 0;
  const towards = (value, goal, dt) => value + clamp(goal - value, -FADE * dt, FADE * dt);

  const strokeOf = ({ at: [x, y], way, against }, shown = 1, age = 0) => ({
    x, y, shown, ruffled: against, size: 1 + 0.12 * age, tilt: (Math.atan2(way[1], way[0]) * 180) / Math.PI,
  });
  const ripples = ([x, y], room, shake, shown) => [
    { x: x - room - shake, y, shown }, { x: x + room + shake, y, shown },
  ];
  // Pointing outwards, so his eyes stay free.
  const cross = ([x, y], shown, out) => ({ x: x + 14 * out, y: y - 18, tilt: 24 * out, size: 0.7 + 0.3 * shown, shown });

  return {
    get any() { return hearts.any || fur.length > 0 || sparkles.length > 0 || purr > 0 || annoyed > 0; },
    /**
     * wanted: { hearts, sparkles, annoyed } are true while they should show and purr goes
     * from 0 to 1. at is the touched point, and annoyedAt where he was annoyed.
     * mark is a stroke at this moment, { at, way, against }. room keeps the purring
     * lines clear of a finger, middle is where his head is, and face whether the point
     * is below his eyes.
     */
    step(dt, { at, mark, room = 34, middle = 300, face = false, ...wanted }) {
      time += dt;
      wait -= dt;
      if (mark && (!lastFur || Math.hypot(mark.at[0] - lastFur[0], mark.at[1] - lastFur[1]) > FUR_EVERY)) {
        lastFur = mark.at;
        fur.push({ mark, age: 0 });
        if (fur.length > MOST_FUR) fur.shift();
      } else if (!mark) lastFur = null;
      for (const one of fur) one.age += dt;
      fur = fur.filter(({ age }) => age < FUR_LIFE);

      if (!wanted.sparkles || !at) wait = Math.min(wait, 0);
      else if (wait <= 0 && sparkles.length < MOST_SPARKLES) {
        const [x, y, size] = SPARKLES[turn % SPARKLES.length];
        sparkles.push({ x: x + at[0], y: y + at[1], size, age: 0 });
        turn += 1;
        wait = 0.12;
      }
      for (const sparkle of sparkles) sparkle.age += dt;
      sparkles = sparkles.filter(({ age }) => age < SPARKLE_LIFE);

      purr = towards(purr, at ? wanted.purr ?? 0 : 0, dt);
      if (at) purrAt = purr > 0 && purrAt ? purrAt.map((value, i) => value + (at[i] - value) * (1 - Math.exp(-FOLLOWS * dt))) : at;
      if (wanted.annoyed && annoyed < 0.05 && wanted.annoyedAt) annoyedAt = wanted.annoyedAt;
      annoyed = towards(annoyed, wanted.annoyed ? 1 : 0, dt);
      return {
        fur: fur.map(({ mark: one, age }) => strokeOf(one, ramp(age, 0, 0.1) * (1 - ramp(age, 0.25, FUR_LIFE)), age)),
        hearts: hearts.step(dt, Boolean(wanted.hearts && at), at, at && (face ? DRIFT_PAST * (at[0] < middle ? -1 : 1) : DRIFT * clamp((at[0] - middle) / 60, -1, 1))),
        sparkles: sparkles.map(({ x, y, size, age }) => {
          const shown = ramp(age, 0, 0.25) * (1 - ramp(age, 0.5, SPARKLE_LIFE));
          return { x, y: y - 14 * age, size: size * (0.5 + 0.5 * shown), tilt: 14 * age, shown };
        }),
        purr: purr > 0 && purrAt ? ripples(purrAt, room, 2 * Math.sin(time * Math.PI * 2 * PURRING), purr) : undefined,
        annoyed: annoyed > 0 ? cross(annoyedAt, annoyed, annoyedAt[0] < middle ? -1 : 1) : undefined,
      };
    },
    /** The same marks without any movement, for people who prefer less motion. */
    still({ at, mark, room = 34, middle = 300, ...wanted }) {
      hearts.clear();
      fur = [];
      sparkles = [];
      purr = 0;
      annoyed = 0;
      return {
        fur: mark ? [strokeOf(mark)] : [],
        hearts: wanted.hearts && at ? hearts.still(at) : [],
        sparkles: wanted.sparkles && at ? SPARKLES.map(([x, y, size]) => ({ x: x + at[0], y: y + at[1], size, shown: 1 })) : [],
        purr: wanted.purr > 0.3 && at ? ripples(at, room, 0, 1) : undefined,
        annoyed: wanted.annoyed && wanted.annoyedAt ? cross(wanted.annoyedAt, 1, wanted.annoyedAt[0] < middle ? -1 : 1) : undefined,
      };
    },
  };
}
