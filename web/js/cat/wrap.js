// Wraps his markings around him while he turns: every point slides along his
// round body and stays at the edge once it is out of sight. So the markings on
// his front and on his back meet at his side.
import { clamp, mix, ramp, samplePath } from './shapes.js';

const { asin, cos, max, min, PI, round, sin } = Math;
const CENTRE = 300;
const ROW = 8;
const STEP = 5; // between two points of a marking, before the ones that don't matter are left out
const FARTHEST = 24; // further apart, a straight edge would not look round while he turns
const OFF = 0.45; // how far a point may be from the line without it
const BLENDS = 0.12; // how soon a turn takes over from looking sideways
// Writing a number as text is slow, and the same ones come back all the time.
const texts = [];
const LOWEST = 2000; // so that places left of the canvas have a spot in the list too
function text(value) {
  const at = round(value * 10) + LOWEST;
  if (at < 0) return String((at - LOWEST) / 10);
  texts[at] ??= String((at - LOWEST) / 10);
  return texts[at];
}


/** How far to the left and right an outline reaches, row by row. */
export function widths(outline) {
  const heights = outline.map(([, y]) => y);
  const [top, bottom] = [min(...heights), max(...heights)];
  const rows = Array.from({ length: Math.ceil((bottom - top) / ROW) + 1 }, (_, i) => {
    const y = min(bottom - 0.5, top + 0.5 + i * ROW);
    let [left, right] = [Infinity, -Infinity];
    outline.forEach(([bx, by], k) => {
      const [ax, ay] = outline.at(k - 1);
      if ((ay > y) === (by > y)) return;
      const x = ax + ((bx - ax) * (y - ay)) / (by - ay);
      left = min(left, x);
      right = max(right, x);
    });
    return [left, right];
  });
  return (y) => {
    const at = clamp((y - top) / ROW, 0, rows.length - 1);
    const i = min(rows.length - 2, Math.floor(at));
    return [0, 1].map((side) => mix(rows[i][side], rows[i + 1][side], at - i));
  };
}

/** Only the points that a line needs to keep its shape. */
function needed(points) {
  const kept = [points[0]];
  let from = 0;
  for (let to = 2; to < points.length; to += 1) {
    const [[ax, ay], [bx, by]] = [points[from], points[to]];
    const length = Math.hypot(bx - ax, by - ay);
    const off = points.slice(from + 1, to).some(([x, y]) => (
      length < 0.01 || Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / length > OFF));
    if (!off && length <= FARTHEST) continue;
    from = to - 1;
    kept.push(points[from]);
  }
  return [...kept, points.at(-1)];
}

/**
 * Markings that can go around him. shapes are { d, name (its class), past }, edges is
 * his outline from widths(). past is how far they reach around his side, in radians.
 */
export function wrapping(shapes, edges, past = 0.04) {
  return shapes.map(({ d, name, open = false }) => {
    const start = d.match(/^M(-?[\d.]+)[ ,](-?[\d.]+)/);
    const whole = open ? d : d.replace(/Z$/, `L${start[1]} ${start[2]}`);
    const near = samplePath(whole, 160).map(([x, y]) => [clamp(x, 90, 510), y]);
    const length = near.reduce((sum, [x, y], i) => sum + (i ? Math.hypot(x - near[i - 1][0], y - near[i - 1][1]) : 0), 0);
    const points = needed(samplePath(`M${near.map((at) => at.join(' ')).join('L')}`, clamp(round(length / STEP), 16, 160)));
    const around = points.map(([x, y]) => {
      const [left, right] = edges(y);
      const out = (2 * (x - left)) / (right - left) - 1;
      return out <= -1 || out >= 1 ? Math.sign(out) * (PI / 2 + past) : asin(out);
    });
    return {
      d, name, open, around, from: min(...around), to: max(...around), points: points.map(([x, y]) => [x, y, text(y)]),
    };
  });
}

export const wrappingMarkup = (id, shapes) => `<g data-part="${id}">${
  shapes.map(({ d, name }, i) => `<path data-part="${id}${i}" class="${name}" d="${d}"/>`).join('')}</g>`;

/**
 * Turn markings by an angle. edges(y) says how wide he is there right now. Without
 * a turn they are drawn as they are, or slid sideways a little by yaw on a round head.
 */
export function wrapFrame(id, shapes, { angle, edges, yaw = 0, radius = 0 }, set) {
  if (shapes.length === 0) return;
  const flat = angle === 0;
  const hidden = Math.abs(angle) >= PI - 0.001;
  const slid = flat && yaw !== 0;
  set(id, 'opacity', hidden ? '0' : '1');
  set(id, 'transform', slid
    ? `translate(${(CENTRE + radius * sin(yaw)).toFixed(2)} 0) scale(${cos(yaw).toFixed(4)} 1) translate(${-CENTRE} 0)` : 'translate(0 0)');
  if (hidden) return;
  const turned = radius ? ramp(Math.abs(angle) / PI, 0, BLENDS) : 1;
  // As wide as he is in each row, which many points share.
  const rows = [];
  const middle = CENTRE + radius * sin(yaw);
  shapes.forEach(({ d, open, points, around, from, to: until }, i) => {
    if (flat) return set(`${id}${i}`, 'd', d);
    if (turned === 1 && (from + angle + yaw >= PI / 2 || until + angle + yaw <= -PI / 2)) return set(`${id}${i}`, 'd', 'M0 0'); // out of sight
    let path = '';
    points.forEach(([x, y, height], k) => {
      const [left, right] = rows[round(y)] ??= edges(round(y));
      const now = around[k] + angle + yaw;
      const place = now >= PI / 2 ? 1 : now <= -PI / 2 ? -1 : sin(now);
      let to = (left + right) / 2 + (place * (right - left)) / 2 + (place === 1 || place === -1 ? 4 * place : 0);
      if (turned < 1) to = mix(middle + (x - CENTRE) * cos(yaw), to, turned);
      path += `${k ? 'L' : 'M'}${text(to)} ${height}`;
    });
    return set(`${id}${i}`, 'd', open ? path : `${path}Z`);
  });
}
