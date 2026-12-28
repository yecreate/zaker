// Turns touches into what they mean: a tap, a hold or a stroke, and on which area.
// It gets places in screen pixels and times in milliseconds, from any platform.

export const TAP_TIME = 300;
export const HOLD_TIME = 380;
const SLOP = 10; // a finger is never completely still
const DRAGGED = 24; // from here a finger or a held mouse is stroking
const RUBBED = 60; // without a button the mouse has to do more, or passing by would count
const BACK_AND_FORTH = 28;
const TRAIL = 900;
const ROUGH = 900; // pixels per second
const QUICK = 700; // taps that follow each other this quickly belong together
const LET_GO = 450;

/**
 * partAt(x, y, finger) says what is there, or nothing: { area, stroked, side, at, fur }.
 * area is what a tap there means and stroked what a stroke means, which differ where
 * two areas share one place for a finger. at and fur are passed on untouched.
 * onTap gets { area, side, at, fur, quick }, onHold { area, side, at, fur }, and
 * onStroke { area, side, at, fur, way: [x, y], rough, lasting } for every movement.
 */
export function createGestures({ partAt, onTap, onHold, onStroke }) {
  let press = null;
  let trail = [];
  let taps = { count: 0, last: -Infinity };
  let strokeSince;
  let lastOn = -Infinity;
  let place = null;

  const clear = () => {
    trail = [];
    strokeSince = undefined;
    place = null;
  };

  function move({ id, x, y, time, finger = false }) {
    if (press && id !== press.id) return;
    const on = partAt(x, y, finger);
    if (on) lastOn = time;
    if (!on && time - lastOn > LET_GO) return clear();
    const way = place ? [x - place.x, y - place.y] : [0, 0];
    const moved = Math.hypot(...way);
    place = { x, y };
    if (press) press.moved += moved;
    trail = trail.filter((step) => time - step.time < TRAIL);
    if (!on) return;
    trail.push({ time, moved, x, y });

    const length = trail.reduce((total, step) => total + step.moved, 0);
    const [first] = trail;
    let stroking = press ? press.moved > DRAGGED : length > RUBBED && length - Math.hypot(x - first.x, y - first.y) > BACK_AND_FORTH;
    // Once he is being stroked, slowing down doesn't end it.
    if (strokeSince !== undefined && moved > 0) stroking = true;
    if (!stroking) return;
    strokeSince ??= time;
    const { area, stroked = area, side, at, fur } = on;
    onStroke({
      area: stroked,
      side,
      at,
      fur,
      way,
      rough: length > 60 && (length / Math.max(120, time - first.time)) * 1000 > ROUGH,
      lasting: time - strokeSince,
      time,
    });
  }

  return {
    /** A finger or mouse button goes down. Returns whether it is on him. */
    down({ id, x, y, time, finger = false }) {
      if (press) return false;
      const on = partAt(x, y, finger);
      if (!on) return false;
      clear();
      press = { id, time, on, moved: 0, held: false };
      place = { x, y };
      lastOn = time;
      return true;
    },
    move,
    up({ id, time, cancelled = false }) {
      if (!press || id !== press.id) return;
      const { on: { area, side, at, fur }, moved, held } = press;
      const short = time - press.time < TAP_TIME && moved < SLOP;
      press = null;
      clear();
      if (cancelled || held || !short) return;
      taps = { count: time - taps.last < QUICK ? taps.count + 1 : 1, last: time };
      onTap({ area, side, at, fur, quick: taps.count, time });
    },
    /** Let time pass, so holding still can be noticed. */
    tick(time) {
      if (strokeSince !== undefined && time - (trail.at(-1)?.time ?? 0) > TRAIL) {
        strokeSince = undefined;
        trail = [];
      }
      if (!press || press.held || press.moved >= SLOP || time - press.time < HOLD_TIME) return;
      press.held = true;
      const { area, side, at, fur } = press.on;
      onHold({ area, side, at, fur, time });
    },
    get pressed() { return press !== null; },
    /** The mouse left, so the next stroke starts from nothing. */
    leave() { if (!press) clear(); },
  };
}
