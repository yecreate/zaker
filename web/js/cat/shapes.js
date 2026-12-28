// Small geometry helpers that turn a few points into smooth SVG paths.

const round = (value) => Math.round(value * 10) / 10;
export const point = ([x, y]) => `${round(x)} ${round(y)}`;

const neighbours = (points, i) => [-1, 0, 1, 2]
  .map((step) => points[Math.max(0, Math.min(points.length - 1, i + step))]);

/**
 * Points along a very smooth curve steered by the given points (B-spline).
 * It starts and ends exactly on the first and last ones, and has no bumps.
 */
function curve(points, samples) {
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
  const spans = points.slice(1).map((end, i) => {
    const [a, b, c, d] = neighbours(points, i);
    const first = [0, 1].map((axis) => b[axis] + (c[axis] - a[axis]) / 6);
    const second = [0, 1].map((axis) => c[axis] - (d[axis] - b[axis]) / 6);
    return `C${point(first)} ${point(second)} ${point(end)}`;
  });
  return `M${point(points[0])}${spans.join('')}`;
}

/**
 * A limb or tail: a tube with a round end that follows the points.
 * The start is left open, so it blends into the body it grows from.
 * radius(t) gives the half width; length below 1 stops the tube early.
 */
export function tube(points, radius, { length = 1, samples = 36 } = {}) {
  const line = curve(points, samples).slice(0, Math.round(samples * length) + 1);
  const last = line.length - 1;
  const direction = line.map((_, i) => {
    const [ax, ay] = line[Math.max(0, i - 1)];
    const [bx, by] = line[Math.min(last, i + 1)];
    const size = Math.hypot(bx - ax, by - ay) || 1;
    return [(bx - ax) / size, (by - ay) / size];
  });
  const edge = (side) => line.map(([x, y], i) => {
    const r = radius(i / last) * side;
    return [x - direction[i][1] * r, y + direction[i][0] * r];
  });
  const [ex, ey] = line[last];
  const angle = Math.atan2(direction[last][1], direction[last][0]);
  const cap = Array.from({ length: 7 }, (_, k) => {
    const a = angle + Math.PI / 2 - (Math.PI * (k + 1)) / 8;
    return [ex + Math.cos(a) * radius(1), ey + Math.sin(a) * radius(1)];
  });
  const outline = [...edge(1), ...cap, ...edge(-1).reverse()];
  return { path: smoothPath(outline), outline, end: [ex, ey], direction: direction[last] };
}
