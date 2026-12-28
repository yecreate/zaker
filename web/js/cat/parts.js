// Tom's approved body, on the same grid as the head. Colours live in css/cat.css.
import { smoothPath, tube } from './shapes.js';

const mix = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const number = (value) => value.toFixed(1);

export const fur = (d) => `<path class="fur" d="${d}"/>`;
export const line = (d) => `<path class="outline" d="${d}"/>`;
export const stripe = (d) => `<path class="stripe" d="${d}"/>`;

/* ---------- Body ---------- */

const BODY = 'M204.5 291.2C188.5 375.2 148 490 148 600C146.4 650 160.8 676 192.8 677L407.2 677C439.2 676 453.6 650 452 600C452 490 411.5 375.2 395.5 291.2Z';
const NECK_SHADE = 'M208.5 313.2Q300 365.2 391.5 313.2L391.5 295.2L208.5 295.2Z';
const THIGHS = 'M170.4 606C172 560 192.8 540 218.4 554M429.6 606C428 560 407.2 540 381.6 554';
const CHEST = 'M262 383.2Q268 401.2 280 409.2M284 403.2Q290 425.2 300 433.2Q310 425.2 316 403.2M338 383.2Q332 401.2 320 409.2';

const patches = (look) => (look.pattern === 'patches'
  ? '<path class="marking" d="M401 318C414 384 446 480 451 560C424 552 398 520 394 474C391 430 380 380 401 318Z"/>'
    + `<path class="marking" d="M152 560C168 530 190 520 208 536C214 580 196 640 158 654C147 630 149 590 152 560Z"/>${line(BODY)}`
  : '');

const collar = (look) => (look.accessory === 'collar'
  ? '<path class="cloth" d="M205 312Q300 366 395 312L399 332Q300 390 201 332Z"/>'
    + '<circle class="bell" cx="300" cy="374" r="15"/><path class="bell-slot" d="M293 378H307"/>'
  : '');

export const body = (look, { thighs = true } = {}) => fur(BODY) + patches(look)
  + `<path class="shade" d="${NECK_SHADE}"/>${thighs ? line(THIGHS) : ''}`;
/** Everything that lies over the legs: chest fur, then a collar if he wears one. */
export const chest = (look) => stripe(CHEST) + collar(look);

/* ---------- Legs ---------- */

const STANDING = {
  left: ['M216.8 437.2C220 520 237.6 575 236 628C229.6 664 240.8 678 264.8 678C290.4 678 298.4 666 295.2 636C293.6 600 298 560 299 503.2', 'M255.2 644V670M274.4 644V670'],
  right: ['M383.2 437.2C380 520 362.4 575 364 628C370.4 664 359.2 678 335.2 678C309.6 678 301.6 666 304.8 636C306.4 600 302 560 301 503.2', 'M325.6 644V670M344.8 644V670'],
};
export const standingLeg = (side) => `<g data-part="leg">${fur(STANDING[side][0])}${line(STANDING[side][1])}</g>`;

/**
 * A leg that bends through the points, as thick as the standing ones.
 * inner is the side facing his other leg, where the line starts lower down.
 */
export function leg(points, { top = 39, wrist = 30, paw = 32, sole = false, inner } = {}) {
  const { path, outline, end: [x, y], direction: [dx, dy] } = tube(points, (t) => (
    t < 0.75 ? mix(top, wrist, ease(t / 0.75)) : mix(wrist, paw, ease((t - 0.75) / 0.25))
  ));
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI - 90;
  const detail = sole
    ? '<ellipse class="pad" cx="0" cy="-3" rx="13" ry="10"/><circle class="pad" cx="-17" cy="10" r="5.5"/>'
      + '<circle class="pad" cx="-6" cy="18" r="6"/><circle class="pad" cx="6" cy="18" r="6"/><circle class="pad" cx="17" cy="10" r="5.5"/>'
    : line('M-9.6 -2V24M9.6 -2V24');
  const drawn = { left: outline.slice(9), right: outline.slice(0, -9) }[inner];
  const shape = drawn ? `<path class="fur-fill" d="${path}"/>${line(smoothPath(drawn))}` : fur(path);
  return `<g data-part="leg">${shape}<g transform="translate(${number(x)} ${number(y)}) rotate(${number(angle)})">${detail}</g></g>`;
}

/* ---------- Tail ---------- */

const TAILS = {
  fluffy: { base: 31, middle: 37, tip: 28, length: 1 },
  slim: { base: 17, middle: 17, tip: 14, length: 1 },
  short: { base: 31, middle: 34, tip: 29, length: 0.5 },
};

/** The tail shape for a line of points. Exported so tests can check it stays smooth. */
export function tailShape(style, points) {
  const { base, middle, tip, length } = TAILS[style];
  return tube(points, (t) => (
    t < 0.55 ? mix(base, middle, ease(t / 0.55)) : mix(middle, tip, ease((t - 0.55) / 0.45))
  ), { length });
}

export const tail = (look, points) => `<path data-part="tail" class="fur tail" d="${tailShape(look.tail, points).path}"/>`;

const WRAP = 'M418.4 596C476 602 495.2 670 458.4 704C439.2 721 410.4 725 383.2 727C332 731 276 730 231.2 720C194.4 711 192.8 667 226.4 664C284 667 356 680 399.2 654';
export const wrapLines = {
  slim: [[430, 618], [452, 662], [408, 694], [320, 700], [232, 692]],
  short: [[400, 640], [462, 672], [530, 664], [590, 630]], // a stub beside him
};

/** His usual tail, curled around his front paws. */
export const wrappedTail = (look) => (look.tail === 'fluffy'
  ? `<path data-part="tail" class="fur tail" d="${WRAP}"/>${stripe('M240.8 679Q229.6 690 237.6 704M264.8 683Q253.6 694 261.6 709')}`
  : tail(look, wrapLines[look.tail]));
