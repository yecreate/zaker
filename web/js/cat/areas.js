// Which part of him is somewhere on his canvas. The areas come from the same
// lines that draw him, so they follow every pose and everything the cat maker changes.
import { earOutline, headPoint, noseAt, skullOutline } from './head.js';
import { bodyOutline, tailShape } from './parts.js';
import { WINDOW_EDGE } from './poses.js';

const { hypot, max, min } = Math;

function toSegment([x, y], [ax, ay], [bx, by]) {
  const [dx, dy] = [bx - ax, by - ay];
  const along = max(0, min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return hypot(x - ax - along * dx, y - ay - along * dy);
}
function inside([x, y], points) {
  let is = false;
  points.forEach(([ax, ay], i) => {
    const [bx, by] = points.at(i - 1);
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) is = !is;
  });
  return is;
}
/** Distance to a filled shape: 0 anywhere inside. */
const toShape = (at, points) => (inside(at, points) ? 0
  : min(...points.map((point, i) => toSegment(at, points.at(i - 1), point))));
/** Distance to a line with a thickness. radius(i) is half of it at every point. */
const toLine = (at, line, radius) => max(0, min(...line.slice(1).map((point, i) => toSegment(at, line[i], point) - radius(i))));

/** Extra room around each part in screen pixels. Fingers need about 44 in all, his nose gets 28. */
const ROOM = {
  finger: { ear: 10, paw: 13, tail: 12, nose: 8, big: 5 },
  mouse: { ear: 2, paw: 2, tail: 2, nose: 2, big: 1 },
};

/** The small parts that can be seen right now, each with its distance from a place. */
function smallParts(look, state, at) {
  const { headTurn, bodyTurn, curl, sink } = state;
  const parts = [];
  if (headTurn < 0.3) parts.push({ part: 'nose', side: 0, away: max(0, hypot(at[0] - noseAt(state)[0], at[1] - noseAt(state)[1]) - 20) });
  for (const [i, side] of ['left', 'right'].entries()) {
    parts.push({ part: 'ear', side: i, away: toShape(at, earOutline(look, state, i)) });
    const { line } = state[side];
    const [x, y] = line.at(-1);
    // A paw that is busy far away can't be touched, and neither can one he lies on.
    const near = x > 90 && x < 510 && y > 320;
    if (near && curl < 0.3 && bodyTurn < 0.4) {
      const paw = line.slice(Math.round(line.length * 0.66)).map(([px, py]) => [px, py + sink]);
      parts.push({ part: 'paw', side: i, away: toLine(at, paw, () => 32) });
    }
  }
  const { line, radius } = tailShape(look, state);
  const body = bodyOutline(state);
  const behind = state.wrap < 0.5 && state.tailTurn < 0.5;
  const seen = line.map(([x, y]) => [x, y + sink])
    .filter((point, i) => !(behind && inside(line[i], body)) && !(sink > 10 && point[1] > WINDOW_EDGE));
  if (seen.length > 1) parts.push({ part: 'tail', side: at[0] < 300 ? 0 : 1, away: toLine(at, seen, (i) => radius(i / seen.length)) });
  return parts;
}

/**
 * What is at a place on his canvas, as { part, side, exact }, or nothing. scale is
 * how many screen pixels one step on the canvas is. The closest small part wins,
 * then his head or body. exact means it is really on him, not just next to him.
 */
export function partAt(look, state, at, { finger = false, scale = 0.28 } = {}) {
  const room = ROOM[finger ? 'finger' : 'mouse'];
  const [small] = smallParts(look, state, at)
    .filter(({ part, away }) => away <= room[part] / scale).sort((a, b) => a.away - b.away);

  const head = toShape(at, skullOutline(state));
  const low = state.sink > 10 && at[1] > WINDOW_EDGE;
  const body = low ? Infinity : toShape([at[0], at[1] - state.sink], bodyOutline(state));
  const exact = min(head, body, small?.away ?? Infinity) === 0;
  if (small) return { part: small.part, side: small.side, exact };
  if (min(head, body) > room.big / scale) return undefined;

  if (head <= body) {
    const [x, y] = headPoint(state, [300, 300]);
    const side = at[0] < x ? 0 : 1;
    const cheeks = state.headTurn < 0.35 && (at[1] - y > 16 || (Math.abs(at[0] - x) > 66 && at[1] - y > -16));
    return { part: cheeks ? 'cheeks' : 'head', side, exact };
  }
  return { part: state.bodyTurn > 0.5 || state.curl > 0.5 ? 'back' : 'belly', side: at[0] < 300 ? 0 : 1, exact };
}
