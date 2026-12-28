// Small geometry helpers that turn a few points into smooth SVG paths.

const round = (value) => Math.round(value * 10) / 10;
export const point = ([x, y]) => `${round(x)} ${round(y)}`;
export const mix = (a, b, t) => a + (b - a) * t;
export const ease = (t) => t * t * (3 - 2 * t);
export const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
/** Goes smoothly from 0 to 1 while value goes from one number to the other. */
export const ramp = (value, from, to) => ease(clamp((value - from) / (to - from)));

/** His floor. He leans by sliding sideways above it, more the higher up. */
export const FLOOR = 706;
const SHOULDERS = 415;
/** How far something at this height moves when his shoulders lean this far. */
export const leanAt = (lean, y) => (lean / SHOULDERS) * (FLOOR - y);

let nextId = 0;
export const uniqueId = (name) => `cat-${name}-${nextId += 1}`;

/** How many steps a limb or a full tail is made of. */
export const STEPS = 36;

/**
 * Points along a very smooth curve steered by the given points (B-spline).
 * It starts and ends exactly on the first and last ones, and has no bumps.
 */
export function curve(points, samples = STEPS) {
  const last = points.length - 1;
  const beyond = (end, before) => end.map((value, axis) => 2 * value - before[axis]);
  const all = [beyond(points[0], points[1]), ...points, beyond(points[last], points[last - 1])];
  return Array.from({ length: samples + 1 }, (_, k) => {
    const position = (k / samples) * last;
    const i = Math.min(last - 1, Math.floor(position));
    const t = position - i;
    const [a, b, c, d] = all.slice(i, i + 4);
    return [0, 1].map((axis) => (
      (1 - t) ** 3 * a[axis]
      + (3 * t ** 3 - 6 * t ** 2 + 4) * b[axis]
      + (-3 * t ** 3 + 3 * t ** 2 + 3 * t + 1) * c[axis]
      + t ** 3 * d[axis]
    ) / 6);
  });
}

/** One continuous curved path through the points, with no corners. */
export function smoothPath(points) {
  const last = points.length - 1;
  let path = `M${point(points[0])}`;
  for (let i = 0; i < last; i += 1) {
    const [ax, ay] = points[Math.max(0, i - 1)];
    const [bx, by] = points[i];
    const [cx, cy] = points[i + 1];
    const [dx, dy] = points[Math.min(last, i + 2)];
    path += `C${round(bx + (cx - ax) / 6)} ${round(by + (cy - ay) / 6)} `
      + `${round(cx - (dx - bx) / 6)} ${round(cy - (dy - by) / 6)} ${round(cx)} ${round(cy)}`;
  }
  return path;
}

/** While something moves, every second point is enough for a smooth curve. */
export const outlinePath = (points, detail) => smoothPath(
  detail === 'light' ? points.filter((_, i) => i % 2 === 0 || i === points.length - 1) : points,
);

const CAP = 7;

/**
 * The outline of a limb or tail: a tube with a round end around a line.
 * The start is left open, so it blends into the body it grows from.
 * radius(t) gives the half width. Order: one side, the round end, the other side.
 * turns has the direction [x, y] of the line at every point of the outline.
 */
export function tube(line, radius) {
  const last = line.length - 1;
  const one = [];
  const other = [];
  const directions = [];
  let dx = 0;
  let dy = 1;
  for (let i = 0; i <= last; i += 1) {
    const [ax, ay] = line[Math.max(0, i - 1)];
    const [bx, by] = line[Math.min(last, i + 1)];
    const size = Math.hypot(bx - ax, by - ay);
    if (size > 0.01) {
      dx = (bx - ax) / size;
      dy = (by - ay) / size;
    }
    directions.push([dx, dy]);
    const r = radius(i / last);
    const [x, y] = line[i];
    one.push([x - dy * r, y + dx * r]);
    other.push([x + dy * r, y - dx * r]);
  }
  const [ex, ey] = line[last];
  const angle = Math.atan2(dy, dx);
  const end = radius(1);
  const cap = Array.from({ length: CAP }, (_, k) => {
    const a = angle + Math.PI / 2 - (Math.PI * (k + 1)) / (CAP + 1);
    return [ex + Math.cos(a) * end, ey + Math.sin(a) * end];
  });
  return {
    outline: [...one, ...cap, ...other.reverse()],
    turns: [...directions, ...cap.map(() => [dx, dy]), ...directions.reverse()],
    end: [ex, ey],
    angle,
  };
}

/* ---------- Turning drawn paths into points, so they can bend ---------- */

/** The same path with H and V written as L, so every command has whole points. */
export function wholePoints(d) {
  let at = [0, 0];
  return d.replace(/([MLCQHV])([^A-Z]*)/g, (_, command, text) => {
    const n = text.match(/-?[\d.]+/g).map(Number);
    if (command === 'H') at = [n[0], at[1]];
    else if (command === 'V') at = [at[0], n[0]];
    else at = n.slice(-2);
    return command === 'H' || command === 'V' ? `L${at.join(' ')}` : `${command}${text}`;
  });
}

/** Evenly spaced points along a path made of absolute M, L, C and Q commands. */
export function samplePath(d, count) {
  const dense = [];
  let at = [0, 0];
  for (const [, command, text] of d.matchAll(/([MLCQ])([^A-Z]*)/g)) {
    const n = text.match(/-?[\d.]+/g).map(Number);
    if (command === 'M') {
      at = [n[0], n[1]];
      dense.push(at);
      continue;
    }
    const pairs = Array.from({ length: n.length / 2 }, (_, i) => [n[2 * i], n[2 * i + 1]]);
    const size = { L: 1, C: 3, Q: 2 }[command];
    for (let i = 0; i < pairs.length; i += size) {
      const all = [at, ...pairs.slice(i, i + size)];
      for (let k = 1; k <= 40; k += 1) {
        // De Casteljau: works for lines and for both kinds of curve.
        let points = all;
        while (points.length > 1) {
          const before = points;
          points = before.slice(1).map((p, j) => [mix(before[j][0], p[0], k / 40), mix(before[j][1], p[1], k / 40)]);
        }
        dense.push(points[0]);
      }
      at = all[size];
    }
  }
  return spaced(dense, count);
}

/** The same line with this many points, evenly spaced. */
export function spaced(dense, count) {
  const along = [0];
  for (let i = 1; i < dense.length; i += 1) {
    along.push(along[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  }
  let i = 1;
  return Array.from({ length: count }, (_, k) => {
    const distance = (along.at(-1) * k) / (count - 1);
    while (i < dense.length - 1 && along[i] < distance) i += 1;
    const t = clamp((distance - along[i - 1]) / (along[i] - along[i - 1] || 1));
    return [mix(dense[i - 1][0], dense[i][0], t), mix(dense[i - 1][1], dense[i][1], t)];
  });
}

/** Points part of the way between two outlines with the same number of points. */
export const between = (from, to, t) => from.map(([x, y], i) => [mix(x, to[i][0], t), mix(y, to[i][1], t)]);
