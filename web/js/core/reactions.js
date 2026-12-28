// How he reacts to being touched. This is the part every platform shares: it
// gets gestures and what he is doing, and says which reaction to show.
import { createTemper } from './temper.js';

/** How long each reaction takes, in milliseconds. Every one has a few variations. */
export const REACTIONS = {
  nuzzle: { length: 1700, variants: 3 }, // a tap on his head
  melt: { length: 1200, variants: 3, goesOn: true }, // slow strokes
  slowBlink: { length: 1800, variants: 2, goesOn: true }, // one long gentle stroke
  purr: { length: 1400, variants: 3, goesOn: true }, // cheeks and chin
  flick: { length: 1400, variants: 3 },
  earsBack: { length: 2300, variants: 2 },
  paw: { length: 2600, variants: 3 },
  tail: { length: 2900, variants: 3 },
  belly: { length: 3300, variants: 3 },
  nose: { length: 2700, variants: 3 },
  annoyed: { length: 2300, variants: 3 },
  wake: { length: 3200, variants: 2 },
  startle: { length: 2800, variants: 2 },
  shoulder: { length: 1500, variants: 2, goesOn: true }, // looks back over his shoulder
  ignore: { length: 1500, variants: 3 }, // tapped while turned away
  glance: { length: 2300, variants: 3 }, // the only one during focus
};

export const FOCUS_PAUSE = 20_000;
const AGAIN = 8000; // bothering the same part within this time counts as repeated
const STAYS_AWAKE = 5000;
const WINNING_OVER = 1000;
const LONG_STROKE = 1800;

const TAPPED = {
  head: 'nuzzle', cheeks: 'purr', ear: 'flick', paw: 'paw', tail: 'tail', belly: 'belly', nose: 'nose', back: 'nuzzle',
};

export function createReactions({ random = Math.random } = {}) {
  const temper = createTemper();
  const lastVariant = {};
  const touched = {}; // when each small part was bothered
  let now = { activity: 'sitting', session: false, distracted: false };
  let current = null; // { name, variant, side, start, until }
  let quietUntil = -Infinity;
  let awakeUntil = -Infinity;
  let lastTouch = -Infinity;
  let lastStroke = -Infinity;
  let lastRough = -Infinity;
  let lastTime;

  function start(name, { side = 0, time }) {
    const { length, variants } = REACTIONS[name];
    let variant = Math.floor(random() * (lastVariant[name] === undefined ? variants : variants - 1));
    if (variant >= lastVariant[name]) variant += 1; // never the same one twice in a row
    lastVariant[name] = variant;
    current = { name, variant, side, start: time, until: time + length };
  }
  /** Keep a reaction going for as long as he is stroked. */
  function carryOn(name, gesture) {
    if (current?.name === name) current.until = gesture.time + REACTIONS[name].length;
    else start(name, gesture);
  }
  const repeated = (part, time) => {
    touched[part] = [...(touched[part] ?? []).filter((at) => time - at < AGAIN), time];
    return touched[part].length >= 3;
  };
  const asleep = (time) => now.activity === 'sleeping' && time >= awakeUntil;
  const busy = (time) => current && time < current.until;

  /** What never changes: distractions first, and hardly any show during focus. */
  function handled(gesture) {
    const { time } = gesture;
    if (now.distracted) return true;
    lastTouch = time;
    if (!now.session) return false;
    if (time >= quietUntil && !busy(time)) {
      start('glance', gesture);
      quietUntil = current.until + FOCUS_PAUSE;
    }
    return true;
  }

  function touchPart(gesture) {
    const { part, time } = gesture;
    if (part === 'ear' && repeated(part, time)) {
      temper.bother(0.5);
      return start('earsBack', gesture);
    }
    if ((part === 'paw' || part === 'nose') && repeated(part, time)) {
      temper.bother(0.5);
      return start('annoyed', gesture);
    }
    if (part === 'tail') temper.bother(0.5);
    return start(TAPPED[part], gesture);
  }

  return {
    /** Tell it what he is doing: { activity, session, distracted }. */
    update(situation, time) {
      if (situation.distracted) current = null;
      if (situation.session && !now.session) {
        // Work starts with a clean slate, facing forward.
        temper.reset();
        current = null;
        awakeUntil = -Infinity;
        quietUntil = -Infinity;
      }
      now = situation;
      const passed = Math.min(60, (time - (lastTime ?? time)) / 1000);
      lastTime = time;
      if (time - lastTouch > 2000) temper.rest(passed);
      if (current && time >= current.until) current = null;
    },

    tap(gesture) {
      if (handled(gesture)) return;
      const { quick, time } = gesture;
      const pestered = quick >= 3 && quick % 3 === 0;
      if (asleep(time)) {
        temper.bother(quick > 1 ? 0.5 : 1);
        start('startle', gesture);
      } else if (temper.away) {
        temper.bother(0.5);
        start('ignore', gesture);
      } else if (pestered) {
        temper.bother(1);
        start('annoyed', gesture);
      } else if (quick < 3) {
        if (now.activity === 'sleeping') awakeUntil = time + STAYS_AWAKE;
        touchPart(gesture);
      }
    },

    hold(gesture) {
      if (handled(gesture)) return;
      const { time } = gesture;
      const wakes = asleep(time);
      if (now.activity === 'sleeping') awakeUntil = time + STAYS_AWAKE;
      if (wakes) start('wake', gesture);
      else if (temper.away) carryOn('shoulder', gesture);
      else touchPart(gesture);
    },

    stroke(gesture) {
      if (handled(gesture)) return;
      const { part, time, rough, lasting } = gesture;
      const passed = Math.min(0.2, (time - lastStroke) / 1000);
      lastStroke = time;
      const wakes = asleep(time);
      if (rough) {
        if (time - lastRough < 1500) return;
        lastRough = time;
        temper.bother(wakes ? 1 : 0.5);
        start(wakes ? 'startle' : temper.away ? 'ignore' : 'annoyed', gesture);
        return;
      }
      if (now.activity === 'sleeping') awakeUntil = time + STAYS_AWAKE;
      if (wakes) return start('wake', gesture);
      const gentle = part !== 'tail';
      if (temper.away) {
        if (!gentle) return busy(time) ? undefined : start('ignore', gesture);
        temper.pet(passed);
        if (lasting > WINNING_OVER) carryOn('shoulder', gesture);
        return;
      }
      if (gentle) temper.pet(part === 'belly' ? passed / 2 : passed);
      // Something he is in the middle of comes first.
      if (busy(time) && !REACTIONS[current.name].goesOn && current.name !== 'nuzzle') return;
      if (part === 'tail') {
        temper.bother(0.5);
        start('tail', gesture);
      } else if (part === 'belly') start('belly', gesture);
      else if (part === 'cheeks' && !(current?.name === 'melt' || current?.name === 'slowBlink')) carryOn('purr', gesture);
      else if (lasting > LONG_STROKE) carryOn('slowBlink', gesture);
      else if (current?.name === 'purr') carryOn('purr', gesture);
      else carryOn('melt', gesture);
    },

    /** Something more important happened, such as typing. */
    stop() { current = null; },

    /** What to show: the reaction with its age in seconds, and how he feels. */
    view(time) {
      return {
        reaction: busy(time) ? {
          name: current.name, variant: current.variant, side: current.side, age: (time - current.start) / 1000,
        } : undefined,
        awake: now.activity === 'sleeping' && time < awakeUntil,
        away: temper.away,
        feeling: temper.name,
      };
    },
  };
}
