// The outlines that his build, face and fur change. Tom's approved shapes are the
// starting point: with his own options they come out exactly as they were drawn.
import { ease, FLOOR, mix, ramp, samplePath, smoothPath, spaced } from './shapes.js';
import { widths } from './wrap.js';

const CENTRE = 300;

/* ---------- Approved shapes ---------- */

const SKULL = 'M300 132C352 131 400 140 432 172C462 204 474 252 473 302C472 352 446 384 408 398C372 410 336 412 300 412C264 412 228 410 192 398C154 384 128 352 127 302C126 252 138 204 168 172C200 140 248 131 300 132Z';
// Three soft tufts on each cheek.
const FLUFFY_SKULL = 'M300 132C352 131 400 140 432 172C458 200 470 236 474 266C478 284 492 290 500 302C507 315 500 326 484 325C488 336 498 344 499 356C499 369 486 373 470 368C470 378 471 384 466 391C459 401 446 399 430 392C392 408 340 412 300 412C260 412 208 408 170 392C154 399 141 401 134 391C129 384 130 378 130 368C114 373 101 369 101 356C102 344 112 336 116 325C100 326 93 315 100 302C108 290 122 284 126 266C130 236 142 200 168 172C200 140 248 131 300 132Z';
const CHIN_SHADE = 'M150 356C190 394 250 398 300 398C350 398 410 394 450 356C436 384 420 392 404 396C370 407 336 409 300 409C264 409 230 407 196 396C180 392 164 384 150 356Z';

const BODY = 'M204.5 291.2C188.5 375.2 148 490 148 600C146.4 650 160.8 676 192.8 677L407.2 677C439.2 676 453.6 650 452 600C452 490 411.5 375.2 395.5 291.2Z';
const CURLED = 'M140 706L490 706C530 706 552 690 552 640C552 530 462 448 316 450C160 452 70 560 140 706Z';
const HAUNCH = 'M392 668C366 606 404 552 470 560';
const THIGH = {
  left: 'M170.4 606C172 560 192.8 540 218.4 554',
  right: 'M429.6 606C428 560 407.2 540 381.6 554',
};
const SIDE_HAUNCH = 'M252 640C246 578 268 526 314 524C350 526 368 560 372 612';
/** The same body from his left side: chest and front legs to our left, a round behind. */
const SIDE = {
  front: 'M206 291.2C192 340 176 400 172 470C168 540 166 590 160 640C156 664 164 677 186 677',
  floor: [[186, 677], [414, 677]],
  back: 'M414 677C450 676 466 646 462 596C454 506 420 424 402 356C397 334 394 312 392 291.2',
  neck: [[392, 291.2], [206, 291.2]],
};
// From behind, thick fur fills the dip between cheek and shoulder.
const NECK = 'M181.5 262C183 288 198 312 194 338C192.6 347 189.4 357.3 180.7 392.2';
const FLUFFY_NECK = 'M181 206C176 228 157 240 154 256C152 273 157 279 164 282C157 291 151 302 154 314C159 328 176 329 187 333C188 352 184 374 180.7 392.2';
const CHEEK = 'M196 303Q212 327 252 335';

/* ---------- Changing them ---------- */

const BUILDS = {
  slim: { body: -0.15, legs: 0.86, lying: [0.94, 0.9] },
  regular: { body: 0, legs: 1, lying: [1, 1] },
  chunky: { body: 0.19, legs: 1.13, lying: [1.07, 1.08] },
};
/** Move every point of a path. It may only have absolute M, L, C and Q commands. */
export const reshape = (d, move) => d.replace(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g, (_, x, y) => (
  move([Number(x), Number(y)]).map((value) => Number(value.toFixed(1))).join(' ')));
const same = (point) => point;

/**
 * Soft tufts along a line, like the edge of thick fur: each one swells slowly and
 * tucks in quickly at its tip. up is true for a line that goes against his fur.
 */
const tufted = (points, count, size, up) => points.map(([x, y], i) => {
  const [ax, ay] = points[Math.max(0, i - 1)];
  const [bx, by] = points[Math.min(points.length - 1, i + 1)];
  const long = Math.hypot(bx - ax, by - ay) || 1;
  const along = i / (points.length - 1);
  const place = ((up ? 1 - along : along) * count) % 1;
  const swell = place < 0.76 ? ease(place / 0.76) : ease((1 - place) / 0.24);
  const out = size * swell * ramp(up ? 1 - along : along, 0.26, 0.5); // none at his neck
  return [x + ((by - ay) / long) * -out, y + ((bx - ax) / long) * out];
});

// Outlines in four matching pieces: his front, belly, back and neck. So his belly
// stays on the ground while he lies down.
const PIECES = [24, 20, 28, 12];
const pieces = (lines) => lines.flatMap((line, i) => spaced(line, PIECES[i] + 1).slice(0, -1));

function make({ build, face, fur }) {
  const { body, legs, lying } = BUILDS[build];
  const fluffy = fur === 'fluffy';
  /** His neck fits his jaw; further down he gets wider or narrower. */
  const jaw = face === 'slim' ? 0.21 : 0;
  const widen = body === 0 && jaw === 0 ? same : ([x, y]) => [
    CENTRE + (x - CENTRE) * (1 + body * ramp(y, 318, 560) - jaw * (1 - ramp(y, 290, 410))), y,
  ];
  /** Narrower cheeks and jaw. His forehead and eyes stay where they are. */
  const narrow = face === 'full' ? same : ([x, y]) => [
    CENTRE + (x - CENTRE) * (1 - 0.075 * ramp(y, 140, 240) - 0.24 * ramp(y, 262, 400)), y,
  ];
  const lie = build === 'regular' ? same : ([x, y]) => [150 + (x - 150) * lying[0], FLOOR + (y - FLOOR) * lying[1]];
  const edge = (points, count, size, up = false) => (fluffy ? tufted(points, count, size, up) : points);

  const sitting = pieces([
    edge(samplePath('M204.5 291.2C188.5 375.2 148 490 148 600C146.4 650 160.8 676 192.8 677', 60).map(widen), 4, 13),
    [[192.8, 677], [407.2, 677]].map(widen),
    edge(samplePath('M407.2 677C439.2 676 453.6 650 452 600C452 490 411.5 375.2 395.5 291.2', 60).map(widen), 4, 13, true),
    [[395.5, 291.2], [204.5, 291.2]].map(widen),
  ]);
  const side = pieces([
    edge(samplePath(SIDE.front, 60).map(widen), 4, 13), SIDE.floor.map(widen),
    edge(samplePath(SIDE.back, 60).map(widen), 4, 13, true), SIDE.neck.map(widen),
  ]);
  const lyingFront = samplePath('M316 450C160 452 70 560 140 706', 60).map(lie);
  const neck = lyingFront.reduce((best, [x], i) => (x < lyingFront[best][0] ? i : best), 0);
  const curled = pieces([
    lyingFront.slice(neck),
    [[140, 706], [490, 706]].map(lie),
    edge(samplePath('M490 706C530 706 552 690 552 640C552 530 462 448 316 450', 60).map(lie), 4, 11, true),
    lyingFront.slice(0, neck + 1),
  ]);
  const drawn = (d, points, move) => {
    if (move === same && !fluffy) return d;
    return `${smoothPath([...points, points[0]])}Z`;
  };

  const skull = narrow === same && !fluffy ? SKULL : reshape(fluffy ? FLUFFY_SKULL : SKULL, narrow);
  const thigh = { left: reshapeIf(THIGH.left, widen), right: reshapeIf(THIGH.right, widen) };
  // His neck joins his head at the top and his body at the bottom.
  const nape = ([x, y]) => {
    const [atHead] = narrow([x, (y - 40.9) / 0.69]);
    return [mix(atHead, widen([x, y])[0], ramp(y, 262, 326)), y];
  };
  const skullPoints = samplePath(skull, fluffy ? 61 : 25).slice(1);
  return {
    // How wide he is at every height, for the markings that go around him.
    edges: { sitting: widths(sitting), side: widths(side), head: widths(skullPoints) },
    fluffy, widen, narrow, lie,
    body: drawn(BODY, sitting, widen),
    curled: drawn(CURLED, curled, lie),
    points: { sitting, side, curled },
    haunch: reshapeIf(HAUNCH, lie),
    thigh,
    thighArc: {
      left: samplePath(thigh.left, 15), right: samplePath(thigh.right, 15).reverse(), side: samplePath(reshapeIf(SIDE_HAUNCH, widen), 15),
    },
    skull,
    skullPoints,
    chinShade: reshapeIf(CHIN_SHADE, narrow),
    neck: narrow === same && widen === same && !fluffy ? NECK : reshape(fluffy ? FLUFFY_NECK : NECK, nape),
    cheek: narrow === same ? CHEEK : reshape(CHEEK, nape),
    legs, // how thick his legs are, and how far apart
    hips: 152 * body, // how much further out his sides are
    tail: fluffy ? 1.2 : 1, // how thick his tail is
  };
}
const reshapeIf = (d, move) => (move === same ? d : reshape(d, move));

const made = new Map();
/** The outlines for these options. They are only worked out once. */
export function formOf({ build, face, fur }) {
  const name = `${build} ${face} ${fur}`;
  if (!made.has(name)) made.set(name, make({ build, face, fur }));
  return made.get(name);
}
