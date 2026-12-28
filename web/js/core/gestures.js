// Turns touches into what they mean: a tap, a hold or a stroke, and on which part.
// It gets places in screen pixels and times in milliseconds, from any platform.

export const TAP_TIME = 300;
export const HOLD_TIME = 380;
const SLOP = 10; // a finger is never completely still
const DRAGGED = 24; // from here a finger or a held mouse is stroking
const RUBBED = 60; // without a button the mouse has to do more, or passing by would count
const BACK_AND_FORTH = 28;
const TRAIL = 900;
const ROUGH = 900; // pixels per second
const QUICK = 1600; // taps within this time belong together
const LET_GO = 450;

/** A stroke that crosses a small part is meant for the big part around it. */
const AROUND = { ear: 'head', nose: 'head', paw: 'belly' };

/**
 * partAt(x, y, finger) says what is there, as { part, side }, or nothing.
 * onTap gets { part, side, quick }, onHold { part, side }, and onStroke
 * { part, side, rough, lasting } for every movement of a stroke.
 */
export function createGestures({ partAt, onTap, onHold, onStroke }) {
  let press = null;
  let trail = [];
  let taps = [];
  let strokeSince;
  let lastOn = -Infinity;
  let place = null;

  const clear = () => {
    trail = [];
    strokeSince = undefined;
    place = null;
  };
  const sum = (list) => list.reduce((total, { moved }) => total + moved, 0);

  function move({ id, x, y, time, finger = false }) {
    if (press && id !== press.id) return;
    const on = partAt(x, y, finger);
    if (on) lastOn = time;
    if (!on && time - lastOn > LET_GO) return clear();
    const moved = place ? Math.hypot(x - place.x, y - place.y) : 0;
    place = { x, y };
    if (press) press.moved += moved;
    trail = trail.filter((step) => time - step.time < TRAIL);
    if (!on) return;
    trail.push({ time, moved, x, y, part: AROUND[on.part] ?? on.part, side: on.side });

    const length = sum(trail);
    const [first] = trail;
    let stroking = press ? press.moved > DRAGGED : length > RUBBED && length - Math.hypot(x - first.x, y - first.y) > BACK_AND_FORTH;
    // Once he is being stroked, slowing down doesn't end it.
    if (strokeSince !== undefined && moved > 0) stroking = true;
    if (!stroking) return;
    strokeSince ??= time;
    const far = {};
    for (const step of trail) far[step.part] = (far[step.part] ?? 0) + step.moved;
    const [part] = Object.entries(far).sort((a, b) => b[1] - a[1])[0];
    onStroke({
      part,
      side: on.side,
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
      const { on, moved, held } = press;
      const short = time - press.time < TAP_TIME && moved < SLOP;
      press = null;
      clear();
      if (cancelled || held || !short) return;
      taps = [...taps.filter((tap) => time - tap < QUICK), time];
      onTap({ ...on, quick: taps.length, time });
    },
    /** Let time pass, so holding still can be noticed. */
    tick(time) {
      if (strokeSince !== undefined && time - (trail.at(-1)?.time ?? 0) > TRAIL) {
        strokeSince = undefined;
        trail = [];
      }
      if (!press || press.held || press.moved >= SLOP || time - press.time < HOLD_TIME) return;
      press.held = true;
      onHold({ ...press.on, time });
    },
    get pressed() { return press !== null; },
    /** The mouse left, so the next stroke starts from nothing. */
    leave() { if (!press) clear(); },
  };
}
