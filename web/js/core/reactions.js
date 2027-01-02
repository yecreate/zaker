// How he reacts to being touched. This is the part every platform shares: it
// gets gestures and what he is doing, and says what to show. There are two layers:
// petting, where every area has a strength that rises and falls so areas blend,
// and reactions with a beginning and an end, such as sneezing.
import { AREAS } from './areas.js';
import { createTemper } from './temper.js';

/** How long each reaction takes, in milliseconds. Every one has a few variations. */
export const REACTIONS = {
  flick: { length: 1400, variants: 3 },
  earsBack: { length: 2300, variants: 2 },
  whiskers: { length: 1600, variants: 2 },
  paw: { length: 2600, variants: 3 },
  foot: { length: 2200, variants: 2 },
  tail: { length: 2900, variants: 3 },
  tailTip: { length: 1700, variants: 2 },
  belly: { length: 3300, variants: 3 },
  nose: { length: 2700, variants: 3 },
  annoyed: { length: 2300, variants: 3 },
  wake: { length: 3200, variants: 2 },
  startle: { length: 2800, variants: 2 },
  shoulder: { length: 1500, variants: 2, goesOn: true }, // looks back over his shoulder
  ignore: { length: 1500, variants: 3 }, // tapped while turned away
  glance: { length: 2300, variants: 3 }, // the only one during focus, when that is chosen
};

export const FOCUS_PAUSE = 20_000;
export const FACES_YOU = 20_000; // after the last key, before he turns away again
export const PETTING_VARIANTS = 3;
const AGAIN = 8000; // bothering the same area within this time counts as repeated
const STAYS_AWAKE = 5000;
const WINNING_OVER = 1000;
const TAP_LASTS = 1300;
const HOLD_LASTS = 1800;
const STROKE_LASTS = 700; // he waits for your hand to come back
const TOUCHING = 600; // between two movements of one stroke
const RISES = 5; // per second
const FALLS = 2.6;
const NOTICED = 0.65; // how strong an area is before its own reaction starts

// Against the fur: he judges about the last second of stroking.
const REMEMBERS = 0.7;
const FORGETS = 2;
const JUDGES_AFTER = 0.45;
const AGAINST = -0.5;
const LEAST = 24; // pixels
const AGAIN_AGAINST = 1400;

const LONG_PETTING = 30_000; // without a break

/** onMoment(name) hears about the special moments behind the secret achievements, see core/rewards.js. */
export function createReactions({ random = Math.random, onMoment = () => {} } = {}) {
  const temper = createTemper();
  const lastVariant = {};
  const bothered = {}; // when each area was bothered
  const areas = new Map(); // area and side → { area, side, at, strength }
  let now = { activity: 'sitting', session: false, distracted: false, calm: false };
  let current = null; // { name, variant, side, at, start, until }
  let petting = null; // { since, variant }
  let hand = null; // { id, until }: the area being touched
  let mark = null; // the last touched point, for the marks
  let strokes = { along: 0, whole: 0, time: 0 };
  let quietUntil = -Infinity;
  let awakeUntil = -Infinity;
  let lastTouch = -Infinity;
  let lastStroke = -Infinity;
  let lastRough = -Infinity;
  let lastAgainst = -Infinity;
  let lastTyped = -Infinity;
  let lastTime;

  function vary(name, count) {
    let variant = Math.floor(random() * (lastVariant[name] === undefined ? count : count - 1));
    if (variant >= lastVariant[name]) variant += 1; // never the same one twice in a row
    lastVariant[name] = variant;
    return variant;
  }
  function start(name, { side = 0, at, time }) {
    const { length, variants } = REACTIONS[name];
    current = { name, variant: vary(name, variants), side, at, start: time, until: time + length };
  }
  /** Keep a reaction going for as long as he is stroked. */
  function carryOn(name, gesture) {
    if (current?.name === name) current.until = gesture.time + REACTIONS[name].length;
    else start(name, gesture);
  }
  const drop = () => {
    current = null;
    petting = null;
    hand = null;
    mark = null;
    areas.clear();
  };

  /** His hand moved to this area, or is still there. */
  function touch({ area, side = 0, at, fur, way, time }, lasts) {
    const paired = AREAS[area].pair ? side : 0;
    const id = `${area}${paired}`;
    if (!areas.has(id)) areas.set(id, { area, side: paired, strength: 0 });
    areas.get(id).at = at;
    hand = { id, until: time + lasts };
    petting ??= { since: time, variant: vary('petting', PETTING_VARIANTS) };
    mark = { at, way: way ?? fur ?? [1, 0], moving: Boolean(way), time };
    return areas.get(id);
  }

  /** From -1, against his fur, to 1, along it. Remembers about a second of stroking. */
  const grain = () => (strokes.whole > 1 ? strokes.along / strokes.whole : 0);
  function follow({ way = [0, 0], fur }, gap) {
    if (gap > FORGETS) strokes = { along: 0, whole: 0, time: 0 };
    const passed = gap > 0.2 ? 0.02 : Math.max(0, gap); // lifting your hand is not stroking
    const fade = Math.exp(-passed / REMEMBERS);
    const along = fur ? way[0] * fur[0] + way[1] * fur[1] : 0;
    strokes = {
      along: strokes.along * fade + along,
      whole: strokes.whole * fade + Math.hypot(...way),
      time: strokes.time * fade + passed,
    };
  }
  /** What shows on his face. The first movements hardly count, whichever way they go. */
  const feltGrain = () => grain() * Math.min(1, strokes.time / JUDGES_AFTER) ** 2;
  const against = () => strokes.time > JUDGES_AFTER && strokes.whole > LEAST && grain() < AGAINST;

  const asleep = (time) => now.activity === 'sleeping' && time >= awakeUntil;
  const busy = (time) => current && time < current.until;
  /** He may be offended, but faces you while you type and for a while after. */
  const turned = (time) => temper.away && time - lastTyped >= FACES_YOU;

  /** What comes first: distractions, and focus for those who want a calm cat. */
  function handled(gesture) {
    const { time } = gesture;
    if (now.distracted) return true;
    lastTouch = time;
    if (!(now.session && now.calm)) return false;
    if (time >= quietUntil && !busy(time)) {
      start(turned(time) ? 'ignore' : 'glance', gesture);
      quietUntil = current.until + FOCUS_PAUSE;
    }
    return true;
  }

  function act(gesture) {
    const { area, time } = gesture;
    const { act: name, bothers = 0, limit } = AREAS[area];
    bothered[area] = [...(bothered[area] ?? []).filter((at) => time - at < AGAIN), time];
    const tooMuch = limit && bothered[area].length >= 3;
    if (!tooMuch && area === 'nose') onMoment('boop');
    if (area === 'belly' && temper.name === 'happy') onMoment('belly');
    temper.bother(tooMuch ? 0.5 : bothers);
    start(tooMuch ? limit : name, gesture);
  }

  /** Touched once: his own reaction to that area, or a moment of petting. */
  function touchOnce(gesture, lasts) {
    if (AREAS[gesture.area].act) return act(gesture);
    current = null;
    strokes = { along: 0, whole: 0, time: 0 };
    return touch(gesture, lasts);
  }

  return {
    /** Tell it what is going on: { activity, session, distracted, calm, pressed }. */
    update(situation, time) {
      if (situation.distracted) drop();
      if (situation.session && !now.session && situation.calm) {
        // Work starts with a clean slate, facing forward.
        temper.reset();
        drop();
        awakeUntil = -Infinity;
        quietUntil = -Infinity;
      }
      now = situation;
      const passed = Math.min(60, (time - (lastTime ?? time)) / 1000);
      lastTime = time;
      // A hand that rests on him keeps petting him.
      if (now.pressed && hand && time < hand.until) {
        hand.until = Math.max(hand.until, time + 300);
        lastTouch = time;
      }
      if (time - lastTouch > 2000) temper.rest(passed);
      if (current && time >= current.until) current = null;

      const interrupted = current && !REACTIONS[current.name].goesOn;
      for (const [id, entry] of areas) {
        const goal = !interrupted && hand?.id === id && time < hand.until ? 1 : 0;
        const speed = goal > entry.strength ? RISES : FALLS;
        entry.strength += (goal - entry.strength) * (1 - Math.exp(-speed * passed));
        if (goal === 0 && entry.strength < 0.02) areas.delete(id);
      }
      if (areas.size === 0) petting = null;
    },

    tap(gesture) {
      if (handled(gesture)) return;
      const { quick, time } = gesture;
      const pestered = quick >= 3 && quick % 3 === 0;
      if (asleep(time)) {
        temper.bother(quick > 1 ? 0.5 : 1);
        start('startle', gesture);
      } else if (turned(time)) {
        temper.bother(0.5);
        start('ignore', gesture);
      } else if (pestered) {
        temper.bother(1);
        start('annoyed', gesture);
      } else if (quick < 3) {
        if (now.activity === 'sleeping') awakeUntil = time + STAYS_AWAKE;
        touchOnce(gesture, TAP_LASTS);
      }
    },

    hold(gesture) {
      if (handled(gesture)) return;
      const { time } = gesture;
      const wakes = asleep(time);
      if (now.activity === 'sleeping') awakeUntil = time + STAYS_AWAKE;
      if (wakes) {
        start('wake', gesture);
        onMoment('gentle');
      } else if (turned(time)) carryOn('shoulder', gesture);
      else touchOnce(gesture, HOLD_LASTS);
    },

    stroke(gesture) {
      if (handled(gesture)) return;
      const { time, rough, lasting } = gesture;
      const gap = (time - lastStroke) / 1000;
      const passed = Math.max(0, Math.min(0.2, gap));
      lastStroke = time;
      const wakes = asleep(time);
      // Crossing his nose on the way to somewhere else is still petting his face.
      const last = areas.get(hand?.id);
      const crossing = gesture.area === 'nose' && last && last.area !== 'nose' && time < hand.until;
      const { area } = crossing ? last : gesture;
      const { pleases = 0, act: name, after = NOTICED } = AREAS[area];
      const entry = touch(crossing ? { ...gesture, area, side: last.side, fur: undefined } : gesture, STROKE_LASTS);
      follow(crossing ? { way: gesture.way } : gesture, gap);

      const angry = (sleepy, away, else_) => (wakes ? sleepy : turned(time) ? away : else_);
      if (rough) {
        if (time - lastRough < 1500) return;
        lastRough = time;
        temper.bother(wakes ? 1 : 0.5);
        start(angry('startle', 'ignore', 'annoyed'), gesture);
        return;
      }
      if (now.activity === 'sleeping') awakeUntil = time + STAYS_AWAKE;
      if (wakes) {
        onMoment('gentle');
        return start('wake', gesture);
      }
      if (against() && time - lastAgainst > AGAIN_AGAINST) {
        lastAgainst = time;
        temper.bother(0.4);
        return start(angry('startle', 'ignore', 'annoyed'), gesture);
      }
      // Along the fur is best, back and forth is fine.
      const along = grain();
      const wasAway = temper.away;
      temper.pet(passed * pleases * Math.max(0, 1 + (along > 0 ? 0.5 : 1.8) * along));
      if (wasAway && !temper.away) onMoment('forgiven');
      if (pleases && !temper.away && petting && time - petting.since > LONG_PETTING) onMoment('purr');
      if (turned(time)) {
        if (!pleases) return busy(time) ? undefined : start('ignore', gesture);
        const annoyed = busy(time) && current.name !== 'shoulder';
        if (lasting > WINNING_OVER && along > -0.3 && !annoyed) carryOn('shoulder', gesture);
        return;
      }
      // Something he is in the middle of comes first.
      if (name && entry.strength > after && !busy(time)) act(gesture);
    },

    /** Whether he is being touched right now, as far as strokes can tell. */
    touched: (time) => time - lastStroke < TOUCHING,

    /** A key was pressed, and he is going to type along. */
    typed(time) {
      lastTyped = time;
      drop();
    },
    /** Something else was asked for. */
    stop: drop,
    /** A clean slate, facing forward. */
    forgive() {
      temper.reset();
      drop();
    },

    /** What to show, with ages in seconds, and how he feels. */
    view(time) {
      return {
        reaction: busy(time) ? {
          name: current.name, variant: current.variant, side: current.side, at: current.at, age: (time - current.start) / 1000,
        } : undefined,
        petting: petting && areas.size ? {
          areas: [...areas.values()].map((entry) => ({ ...entry })),
          variant: petting.variant,
          age: (time - petting.since) / 1000,
          grain: feltGrain(),
        } : undefined,
        mark: mark && time - mark.time < 120 ? { at: mark.at, way: mark.way, moving: mark.moving, against: feltGrain() < -0.3 } : undefined,
        awake: now.activity === 'sleeping' && time < awakeUntil,
        away: turned(time),
        feeling: temper.away && !turned(time) ? 'annoyed' : temper.name,
      };
    },
  };
}
