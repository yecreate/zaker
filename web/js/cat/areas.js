// Which area of him is somewhere on his canvas. The areas come from the same
// lines that draw him, so they follow every pose and everything the cat maker changes.
// The approved list, with what each one does, is in docs/touch-areas.md.
import { formOf } from './build.js';
import { earOutline, headLocal, headPoint, noseAt, skullOutline } from './head.js';
import { bodyOutline, hindLine, tailOutline, tailShape } from './parts.js';
import { WINDOW_EDGE } from './poses.js';
import { FLOOR, leanAt } from './shapes.js';

const { abs, hypot, max, min } = Math;

function inside([x, y], points) {
  let is = false;
  for (let i = 0, before = points.length - 1; i < points.length; before = i, i += 1) {
    const [ax, ay] = points[i];
    const [bx, by] = points[before];
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) is = !is;
  }
  return is;
}

/**
 * The closest place on a line, as { away, spot, along, way }. along is the number
 * of the point it is at, and way the direction of the line there. radius(i) is
 * half the thickness of the line, so away is 0 anywhere on it.
 */
function onLine([x, y], line, radius, first = 0) {
  let best = { away: Infinity };
  for (let i = max(1, first); i < line.length; i += 1) {
    const [ax, ay] = line[i - 1];
    const [dx, dy] = [line[i][0] - ax, line[i][1] - ay];
    const t = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const [px, py] = [ax + t * dx, ay + t * dy];
    const far = hypot(x - px, y - py);
    const thick = radius(i);
    const away = max(0, far - thick);
    if (away >= best.away) continue;
    const size = hypot(dx, dy) || 1;
    best = {
      away, along: i - 1 + t, way: [dx / size, dy / size],
      spot: away === 0 ? [x, y] : [px + ((x - px) / far) * thick, py + ((y - py) / far) * thick],
    };
    if (away === 0) return best;
  }
  return best;
}
/** The closest place on a filled shape. */
const onShape = (at, points) => (inside(at, points) ? { away: 0, spot: at } : onLine(at, [points.at(-1), ...points], () => 0));

/** A quick test that skips everything far away: whether a place is within room of a line. */
function near(line, room) {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const [x, y] of line) {
    left = min(left, x - room);
    right = max(right, x + room);
    top = min(top, y - room);
    bottom = max(bottom, y + room);
  }
  return ([x, y]) => x >= left && x <= right && y >= top && y <= bottom;
}
const FAR = { away: Infinity };

/** Extra room around each part in screen pixels. Fingers need about 44 in all, his nose gets 28. */
const ROOM = {
  finger: { ear: 10, paw: 13, foot: 10, leg: 9, tail: 12, nose: 8, big: 5 },
  mouse: { ear: 2, paw: 2, foot: 2, leg: 0, tail: 2, nose: 2, big: 1 },
};
const PAW_FROM = 0.66; // of the way down his leg
const LEG_FROM = 0.2;
const FOOT_FROM = 0.5;

/** Which way his fur lies: [x, y] on his canvas. Legs and tail follow their own line. */
const DOWN = [0, 1];
const FUR = {
  forehead: () => [0, -1],
  crown: (out, behind) => (behind ? DOWN : [0, -1]),
  cheek: (out) => [out, 0],
  chin: () => DOWN,
  whiskers: (out) => [out, 0],
  earBase: (out) => [0.5 * out, -0.866],
  chest: () => DOWN,
  belly: () => DOWN,
  flank: () => DOWN,
  back: (out, behind, curled) => (curled ? [0.97, 0.24] : DOWN),
};

/** Which part of his face or the back of his head this is. */
function onHead([x, y], state, finger) {
  if (state.headTurn >= 0.35) return 'crown';
  const out = abs(x - 300);
  if (y < 184 && out < 105) return finger ? 'forehead' : 'crown';
  if (!finger && out > 148 && y > 302 && y < 404) return 'whiskers';
  if (y > (finger ? 346 : 352) && out < 84) return 'chin';
  return y > 268 || (out > 102 && y > 226) ? 'cheek' : 'forehead';
}
/** Which part of his body this is, for a place on the grid he is drawn on. */
function onBody(look, [x, y], { bodyTurn, curl }, finger) {
  if (curl > 0.5) return 'back';
  const half = 95 + (57 + formOf(look).hips) * max(0, min(1, (y - 291) / 260)); // he is wider further down
  if (abs(x - 300) > 0.62 * half) return 'flank';
  if (bodyTurn > 0.5) return 'back';
  return y < (finger ? 452 : 474) ? 'chest' : 'belly';
}

/** Small parts that can be seen right now. find(at) gives the closest place on each. */
function smallParts(look, state, finger, scale) {
  const { headTurn, bodyTurn, curl, hind, wrap, sink, washing } = state;
  const parts = [];

  // His tail, where it isn't behind his body or the window he sits on.
  const { line, radius } = tailShape(look, state);
  const body = bodyOutline(look, state);
  const hidden = wrap < 0.5 && state.tailTurn < 0.5;
  const seen = line.map((point) => !(hidden && inside(point, body)) && !(sink > 10 && point[1] + sink > WINDOW_EDGE));
  const from = seen.indexOf(true);
  const to = seen.lastIndexOf(true);
  let drawn;
  const tail = to > from && {
    room: 'tail', side: undefined, low: true, line, thick: 60,
    find(at) {
      const found = onLine(at, line.slice(0, to + 1), (i) => radius(i / (line.length - 1)), from + 1);
      // Curled around his paws, his drawn tail is fuller than its line.
      if (found.away === 0 || wrap <= 0.9) return found;
      drawn ??= tailOutline(look, state);
      return inside(at, drawn) ? { ...found, away: 0, spot: at } : found;
    },
    name({ along }) {
      const part = (along - from) / (to - from);
      if (finger) return part < 0.5 ? ['tailMiddle', 'tailBase'] : ['tailTip'];
      return [part < 0.3 ? 'tailBase' : part < 0.72 ? 'tailMiddle' : 'tailTip'];
    },
  };
  // What is drawn on top comes first, so it wins where two parts overlap.
  if (tail && wrap > 0.5) parts.push(tail);

  for (const [i, side] of ['left', 'right'].entries()) {
    const leg = state[side].line;
    const [x, y] = leg.at(-1);
    // A paw that is busy far away can't be touched, and neither can one he lies on.
    if (!(x > 90 && x < 510 && y + sink > 320 && curl < 0.3 && bodyTurn < 0.4)) continue;
    const count = leg.length - 1;
    const busy = i === 0 && washing > 0.5;
    parts.push({
      room: 'paw', side: i, low: true, line: leg, thick: 32, name: () => ['paw'],
      find(at) {
        const found = onLine(at, leg, () => 32, Math.round(count * PAW_FROM));
        // Above his paws, his belly keeps its own place.
        return found.away > 0 && !busy && abs(at[0] - 300) < 46 && at[1] < 592 ? FAR : found;
      },
    });
    parts.push({
      room: 'leg', side: i, low: true, line: leg, thick: 36, name: () => ['leg'],
      find(at) {
        // His belly shows between his legs, and his chest above them.
        if (!busy && abs(at[0] - 300) < 46) return FAR;
        return onLine(at, leg.slice(0, Math.round(count * PAW_FROM) + 1), () => 36, Math.round(count * LEG_FROM));
      },
    });
  }
  if (hind > 0.6 && curl < 0.3) {
    for (const i of [0, 1]) {
      const foot = hindLine(state, i);
      parts.push({
        room: 'foot', side: i, low: true, line: foot, thick: 36, name: () => ['foot'],
        find: (at) => onLine(at, foot, () => 36, Math.round((foot.length - 1) * FOOT_FROM)),
      });
    }
  }
  if (tail && wrap <= 0.5) parts.push(tail);

  if (headTurn < 0.3) {
    const nose = noseAt(state);
    parts.push({ room: 'nose', side: 0, line: [nose], thick: 20, find: (at) => onLine(at, [nose, nose], () => 20), name: () => ['nose'] });
  }
  const skull = skullOutline(look, state);
  for (const i of [0, 1]) {
    const outline = earOutline(look, state, i);
    const heights = outline.map(([, y]) => y);
    const [top, bottom] = [min(...heights), max(...heights)];
    parts.push({
      room: 'ear', side: i, line: outline, thick: 0,
      find(at) {
        const found = onShape(at, outline);
        // The extra room for a finger is around his ears, not on his forehead.
        return found.away > 0 && finger && inside(at, skull) ? { ...found, away: found.away + 7 / scale } : found;
      },
      name({ spot }) {
        if (finger) return ['earTip', 'earBase'];
        return [(spot[1] - top) / (bottom - top) < 0.45 ? 'earTip' : 'earBase'];
      },
    });
  }
  return parts;
}

/**
 * Returns a function that says what is at a place on his canvas, or nothing:
 * { area, stroked, side, exact, at, fur }. area is what a tap there means and
 * stroked what a stroke means; side is 0 for our left. at is the touched point on
 * him, and exact whether that is really where the touch is, not just next to him.
 * scale is how many screen pixels one step on the canvas is.
 */
export function finder(look, state, { finger = false, scale = 0.28 } = {}) {
  const room = ROOM[finger ? 'finger' : 'mouse'];
  const parts = smallParts(look, state, finger, scale)
    .map((part) => ({ ...part, near: near(part.line, part.thick + room[part.room] / scale) }));
  const skull = skullOutline(look, state);
  const body = bodyOutline(look, state);
  const beside = room.big / scale;
  const nearSkull = near(skull, max(beside, 34));
  const nearBody = near(body, beside);
  const { lean, sink } = state;
  const [middle] = headPoint(state, [300, 300]);
  const behind = state.headTurn >= 0.35;
  // His body, legs and tail are drawn on a grid that slides down and leans with him.
  const flat = ([x, y]) => [x - leanAt(lean, y - sink), y - sink];
  const canvas = ([x, y]) => [x + leanAt(lean, y), y + sink];

  const answer = (name, side, { away, spot, way }, low) => {
    const out = side ? 1 : -1;
    const [area, stroked = area] = name;
    const fur = area === 'leg' || stroked.startsWith('tail') ? way : FUR[stroked]?.(out, behind, state.curl > 0.5);
    return { area, stroked, side, exact: away === 0, at: low ? canvas(spot) : spot, fur };
  };

  return (at) => {
    const local = flat(at);
    let best;
    for (const part of parts) {
      if (best?.found.away === 0) break;
      const spot = part.low ? local : at;
      if (!part.near(spot)) continue;
      const found = part.find(spot);
      if (found.away <= room[part.room] / scale && !(found.away >= best?.found.away)) best = { part, found };
    }
    const below = sink > 10 && at[1] > WINDOW_EDGE;
    const onSkull = nearSkull(at) ? onShape(at, skull) : FAR;
    const onHisBody = below || onSkull.away === 0 || !nearBody(local) ? FAR : onShape(local, body);
    if (best) {
      const { part, found } = best;
      const side = part.side ?? (at[0] < 300 ? 0 : 1);
      const result = answer(part.name(found), side, found, part.low);
      return { ...result, exact: result.exact || onSkull.away === 0 || onHisBody.away === 0 };
    }

    const place = headLocal(state, at);
    // The tips of his whiskers reach past his cheeks.
    if (!finger && !behind && onSkull.away > 0 && onSkull.away < 34) {
      const out = abs(place[0] - 300);
      if (out < 206 && place[1] > 312 && place[1] < 400) {
        return answer(['whiskers'], at[0] < middle ? 0 : 1, { away: 0, spot: at });
      }
    }
    if (min(onSkull.away, onHisBody.away) > beside) return undefined;
    const chin = finger && !behind && state.curl < 0.3 && onSkull.away < beside && place[1] > 390 && abs(place[0] - 300) < 84;
    if (onSkull.away <= onHisBody.away || chin) return answer([onHead(place, state, finger)], at[0] < middle ? 0 : 1, onSkull);
    return answer([onBody(look, local, state, finger)], at[0] < 300 ? 0 : 1, onHisBody, true);
  };
}

/** What is at one place. See finder(). */
export const partAt = (look, state, at, options) => finder(look, state, options)(at);
