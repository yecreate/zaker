// Tom's approved body, on the same grid as the head. Colours live in css/cat.css.
// Legs and tails are lines with a thickness, so they can bend. His standing legs
// and his curled tail are drawn by hand; the difference from a plain tube is kept
// and faded out as he moves away from that pose.
import {
  between, clamp, curve, ease, FLOOR, mix, outlinePath, ramp, samplePath, smoothPath, spaced, STEPS, tube,
} from './shapes.js';
import {
  backMarkup, bodyTurnFrame, SIDE, sideways, thighMarkup, thighOverMarkup,
} from './turn.js';

const number = (value) => value.toFixed(2);
const fur = (d) => `<path class="fur" d="${d}"/>`;
const line = (d) => `<path class="outline" d="${d}"/>`;
const stripe = (d) => `<path class="stripe" d="${d}"/>`;

/* ---------- Body ---------- */

const BODY = 'M204.5 291.2C188.5 375.2 148 490 148 600C146.4 650 160.8 676 192.8 677L407.2 677C439.2 676 453.6 650 452 600C452 490 411.5 375.2 395.5 291.2Z';
const CURLED = 'M140 706L490 706C530 706 552 690 552 640C552 530 462 448 316 450C160 452 70 560 140 706Z';
const NECK_SHADE = 'M208.5 313.2Q300 365.2 391.5 313.2L391.5 295.2L208.5 295.2Z';
const HAUNCH = 'M392 668C366 606 404 552 470 560';
const CHEST = 'M262 383.2Q268 401.2 280 409.2M284 403.2Q290 425.2 300 433.2Q310 425.2 316 403.2M338 383.2Q332 401.2 320 409.2';

// Both outlines in four matching pieces: his front, belly, back and neck. So his
// belly stays on the ground while he lies down.
const PIECES = [24, 20, 28, 12];
const pieces = (lines) => lines.flatMap((line, i) => spaced(line, PIECES[i] + 1).slice(0, -1));
const SITTING_POINTS = pieces([
  samplePath('M204.5 291.2C188.5 375.2 148 490 148 600C146.4 650 160.8 676 192.8 677', 60),
  [[192.8, 677], [407.2, 677]],
  samplePath('M407.2 677C439.2 676 453.6 650 452 600C452 490 411.5 375.2 395.5 291.2', 60),
  [[395.5, 291.2], [204.5, 291.2]],
]);
const SIDE_POINTS = pieces([samplePath(SIDE.front, 60), SIDE.floor, samplePath(SIDE.back, 60), SIDE.neck]);
const CURLED_POINTS = (() => {
  const front = samplePath('M316 450C160 452 70 560 140 706', 60);
  const neck = front.reduce((best, [x], i) => (x < front[best][0] ? i : best), 0);
  return pieces([
    front.slice(neck),
    [[140, 706], [490, 706]],
    samplePath('M490 706C530 706 552 690 552 640C552 530 462 448 316 450', 60),
    front.slice(0, neck + 1),
  ]);
})();

/** Points around his body, wherever he is between sitting and lying down. */
export const bodyOutline = ({ curl }) => (curl < 0.001 ? SITTING_POINTS : between(SITTING_POINTS, CURLED_POINTS, curl));

const patches = (look) => (look.pattern === 'patches'
  ? '<g data-part="markFront"><path class="marking" d="M401 318C414 384 446 480 451 560C424 552 398 520 394 474C391 430 380 380 401 318Z"/>'
    + '<path class="marking" d="M152 560C168 530 190 520 208 536C214 580 196 640 158 654C147 630 149 590 152 560Z"/></g>'
    + '<path data-part="markBack" class="marking" d="M178 402C162 460 152 530 149 560C190 556 232 520 236 474C238 436 214 404 178 402Z"/>'
    + '<path data-part="bodyLine" class="outline"/>'
  : '<g data-part="markFront"></g><g data-part="markBack"></g><g data-part="bodyLine"></g>');

const collar = (look) => (look.accessory === 'collar'
  ? '<path class="cloth" d="M205 312Q300 366 395 312L399 332Q300 390 201 332Z"/>'
    + '<g data-part="bell"><circle class="bell" cx="300" cy="374" r="15"/><path class="bell-slot" d="M293 378H307"/></g>'
  : '<g data-part="bell"></g>');

export const bodyMarkup = (look) => `<g data-part="bodyWhole"><path data-part="body" class="fur"/>
  <g data-part="bodyDetail">${patches(look)}<path data-part="neckShade" class="shade" d="${NECK_SHADE}"/><g data-part="thighs">${thighMarkup()}</g></g>
  <g data-part="haunch">${line(HAUNCH)}</g></g>`;

/** Everything that lies over the legs: chest fur, then a collar if he wears one. */
export const chestMarkup = (look) => `<g data-part="chest"><g data-part="chestFur">${stripe(CHEST)}</g>${
  backMarkup()}${thighOverMarkup()}${collar(look)}</g>`;

/** curl goes from sitting (0) to lying curled up (1); rise is how far a breath lifts him. */
export function bodyFrame({ curl, thighs, bodyTurn, rise = 0 }, set) {
  const upright = number(1 - ramp(curl, 0.02, 0.3));
  let outline = BODY;
  if (curl > 0.999) outline = CURLED;
  else if (curl > 0.001) outline = `${smoothPath(between(SITTING_POINTS, CURLED_POINTS, curl))}Z`;
  else if (bodyTurn > 0.001 && bodyTurn < 0.999) outline = `${smoothPath(between(SITTING_POINTS, SIDE_POINTS, sideways(bodyTurn)))}Z`;
  set('body', 'd', outline);
  set('bodyLine', 'd', outline);
  set('bodyWhole', 'transform', `translate(0 ${FLOOR}) scale(1 ${(1 + rise).toFixed(4)}) translate(0 ${-FLOOR})`);
  set('bodyDetail', 'opacity', upright);
  set('legs', 'opacity', upright);
  set('chest', 'opacity', upright);
  set('thighs', 'opacity', number(clamp(thighs)));
  set('haunch', 'opacity', number(ramp(curl, 0.75, 1)));
  set('neckShade', 'opacity', number(1 - ramp(bodyTurn, 0.2, 0.6)));
  bodyTurnFrame({ bodyTurn }, set);
}

/* ---------- Legs ---------- */

const SIZES = {
  front: { top: 39, wrist: 30, paw: 32 },
  hind: { top: 54, wrist: 34, paw: 36 },
};
const legRadius = ({ top, wrist, paw }) => (t) => (
  t < 0.75 ? mix(top, wrist, ease(t / 0.75)) : mix(wrist, paw, ease((t - 0.75) / 0.25))
);

const STANDING = {
  left: 'M216.8 437.2C220 520 237.6 575 236 628C229.6 664 240.8 678 264.8 678C290.4 678 298.4 666 295.2 636C293.6 600 298 560 299 503.2',
  right: 'M383.2 437.2C380 520 362.4 575 364 628C370.4 664 359.2 678 335.2 678C309.6 678 301.6 666 304.8 636C306.4 600 302 560 301 503.2',
};
export const standingLine = {
  left: curve([[258, 440], [262, 548], [264.8, 646]]),
  right: curve([[342, 440], [338, 548], [335.2, 646]]),
};
/** How a drawn outline differs from a plain tube, measured along and across the tube. */
const offsets = (drawn, { outline, turns }) => drawn.map(([x, y], i) => {
  const [dx, dy] = [x - outline[i][0], y - outline[i][1]];
  const [tx, ty] = turns[i];
  return [dx * tx + dy * ty, dy * tx - dx * ty];
});
/** Add those differences back, turned the way the tube goes now. */
const shaped = ({ outline, turns }, by, amount) => (amount < 0.001 ? outline
  : outline.map(([x, y], i) => {
    const [along, across] = [by[i][0] * amount, by[i][1] * amount];
    const [tx, ty] = turns[i];
    return [x + along * tx - across * ty, y + along * ty + across * tx];
  }));
const standingOffsets = Object.fromEntries(['left', 'right'].map((side) => {
  const plain = tube(standingLine[side], legRadius(SIZES.front));
  const drawn = samplePath(STANDING[side], plain.outline.length);
  return [side, offsets(side === 'left' ? drawn : drawn.reverse(), plain)];
}));

const TOES = line('M-9.6 -2V24M9.6 -2V24');
const PADS = '<ellipse class="pad" cx="0" cy="-3" rx="13" ry="10"/><circle class="pad" cx="-17" cy="10" r="5.5"/>'
  + '<circle class="pad" cx="-6" cy="18" r="6"/><circle class="pad" cx="6" cy="18" r="6"/><circle class="pad" cx="17" cy="10" r="5.5"/>';

export const legMarkup = (name, sole = false) => `<g data-part="${name}"><path data-part="${name}Fur" class="fur-fill"/>`
  + `<path data-part="${name}Line" class="outline"/><g data-part="${name}Paw">${sole ? PADS : TOES}</g></g>`;

const pawPlace = ([x, y], angle) => `translate(${number(x)} ${number(y)}) rotate(${number((angle * 180) / Math.PI - 90)})`;

/** Leave out the first part of an outline, where the leg blends into his chest. */
function startLater(outline, amount) {
  const from = Math.floor(amount);
  const [a, b] = outline.slice(from, from + 2);
  return [[mix(a[0], b[0], amount - from), mix(a[1], b[1], amount - from)], ...outline.slice(from + 1)];
}

/**
 * A front leg that follows a line, always equally thick. stand is 1 when he
 * stands on it, and inner is how much line is left out on the side of his other leg.
 */
export function legFrame(side, { line: spine, stand, inner }, set, detail) {
  const plain = tube(spine, legRadius(SIZES.front));
  let path;
  let drawn;
  if (stand > 0.999 && inner < 0.001) {
    path = STANDING[side];
    drawn = path;
  } else {
    const outline = shaped(plain, standingOffsets[side], stand);
    path = outlinePath(outline, detail);
    drawn = inner < 0.01 ? path
      : outlinePath(startLater(side === 'right' ? outline : outline.reverse(), inner), detail);
  }
  set(`${side}Fur`, 'd', path);
  set(`${side}Line`, 'd', drawn);
  set(`${side}Paw`, 'transform', pawPlace(plain.end, mix(plain.angle, Math.PI / 2, stand)));
}

const HIND = {
  hindLeft: { out: curve([[212, 622], [140, 646], [78, 692]]), tucked: curve([[222, 622], [212, 640], [206, 652]]) },
  hindRight: { out: curve([[388, 622], [460, 646], [522, 692]]), tucked: curve([[378, 622], [388, 640], [394, 652]]) },
};

/** The line of one hind leg. A foot that is pulled in curls towards him. */
export function hindLine({ hind, feet }, side) {
  const { out, tucked } = Object.values(HIND)[side];
  return between(tucked, out, hind * (1 - 0.42 * feet[side]));
}

/** Hind legs, tucked under him (0) or stretched out in front (1). */
export function hindFrame(state, set, detail) {
  for (const [side, name] of Object.keys(HIND).entries()) {
    set(name, 'opacity', number(ramp(state.hind, 0, 0.25)));
    if (state.hind < 0.001) continue;
    const { outline, end, angle } = tube(hindLine(state, side), legRadius(SIZES.hind));
    const path = outlinePath(outline, detail);
    set(`${name}Fur`, 'd', path);
    set(`${name}Line`, 'd', path);
    set(`${name}Paw`, 'transform', pawPlace(end, angle));
  }
}

/* ---------- Tail ---------- */

const TAILS = {
  fluffy: { base: 31, middle: 37, tip: 28, length: 1 },
  slim: { base: 17, middle: 17, tip: 14, length: 1 },
  short: { base: 31, middle: 34, tip: 29, length: 0.5 },
};
const tailRadius = ({ base, middle, tip }) => (t) => (
  t < 0.55 ? mix(base, middle, ease(t / 0.55)) : mix(middle, tip, ease((t - 0.55) / 0.45))
);

// His usual tail, curled around his front paws, drawn as three parts.
const WRAP_STRIPES = 'M240.8 679Q229.6 690 237.6 704M264.8 683Q253.6 694 261.6 709';
const wrap = (() => {
  const outer = samplePath('M418.4 596C476 602 495.2 670 458.4 704C439.2 721 410.4 725 383.2 727C332 731 276 730 231.2 720', STEPS + 1);
  const tip = samplePath('M231.2 720C194.4 711 192.8 667 226.4 664', 9).slice(1, -1);
  const inner = samplePath('M226.4 664C284 667 356 680 399.2 654', STEPS + 1);
  const middle = outer.map(([x, y], i) => [(x + inner[STEPS - i][0]) / 2, (y + inner[STEPS - i][1]) / 2]);
  const outline = [...inner.reverse(), ...tip.reverse(), ...outer.reverse()];
  return { middle, offsets: offsets(outline, tube(middle, tailRadius(TAILS.fluffy))) };
})();
const WRAPPED = {
  fluffy: wrap.middle,
  slim: curve([[430, 618], [452, 662], [408, 694], [320, 700], [232, 692]]),
  short: curve([[400, 640], [462, 672], [530, 664], [590, 630]]), // a stub beside him
};

/**
 * A tail as a chain: where it starts, then the direction and length of every
 * step. Changing directions makes it swing, instead of shrinking and growing.
 */
function chain(spine) {
  const angles = [];
  const steps = [];
  for (let i = 1; i < spine.length; i += 1) {
    const dx = spine[i][0] - spine[i - 1][0];
    const dy = spine[i][1] - spine[i - 1][1];
    const angle = Math.atan2(dy, dx);
    const before = angles.at(-1) ?? 0;
    angles.push(before + Math.atan2(Math.sin(angle - before), Math.cos(angle - before)));
    steps.push(Math.hypot(dx, dy));
  }
  return { base: [...spine[0]], angles, steps };
}

/** The line that a chain describes. */
function unchain({ base: [x, y], angles, steps }) {
  let at = [x, y];
  return [at, ...angles.map((angle, i) => {
    at = [at[0] + Math.cos(angle) * steps[i], at[1] + Math.sin(angle) * steps[i]];
    return at;
  })];
}

/**
 * Swing a limb from one line to another. The end goes first, so a paw curls in
 * close to his body instead of being thrown out sideways.
 */
export function swing(from, to, amount) {
  if (amount < 0.001) return from;
  if (amount > 0.999) return to;
  const [a, b] = [chain(from), chain(to)];
  const count = a.angles.length;
  const turn = Math.round((a.angles[0] - b.angles[0]) / (2 * Math.PI)) * 2 * Math.PI;
  const LEAD = 0.5;
  return unchain({
    base: a.base.map((value, axis) => mix(value, b.base[axis], amount)),
    angles: a.angles.map((angle, i) => (
      mix(angle, b.angles[i] + turn, ease(clamp(amount * (1 + LEAD) - LEAD * (1 - i / count))))
    )),
    steps: a.steps.map((step, i) => mix(step, b.steps[i], amount)),
  });
}

/** The chain for a tail that follows these points, or for his curled tail without points. */
export function tailChain(look, points) {
  const spine = points ? curve(points).slice(0, Math.round(STEPS * TAILS[look.tail].length) + 1) : WRAPPED[look.tail];
  const { base, angles, steps } = chain(spine);
  return { tailBase: base, tailAngles: angles, tailSteps: steps };
}

const GROUND = 712;

/** A tail that would go through the floor sweeps along it instead, towards us. */
const tailLine = ({ tailBase, tailAngles, tailSteps, tailTurn }) => (
  unchain({ base: tailBase, angles: tailAngles, steps: tailSteps })
    .map(([x, y]) => [x, y > GROUND ? GROUND + (y - GROUND) * (0.55 - 0.35 * clamp(3 * tailTurn)) : y])
);

/** The middle of his tail and half its thickness, to find out where he is touched. */
export const tailShape = (look, state) => ({ line: tailLine(state), radius: tailRadius(TAILS[look.tail]) });

/** The outline of a tail. Exported so tests can check that it stays smooth. */
export function tailOutline(look, state, thinner = 0) {
  const radius = tailRadius(TAILS[look.tail]);
  const plain = tube(tailLine(state), (t) => radius(t) - thinner);
  return look.tail === 'fluffy' ? shaped(plain, wrap.offsets, state.wrap ** 2) : plain.outline;
}

/** Whether the tail bends so tightly that its two sides cross. */
function folds(look, state) {
  const line = tailLine(state);
  const { middle } = TAILS[look.tail];
  let before;
  for (let i = 1; i < line.length; i += 1) {
    const [dx, dy] = [line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]];
    const angle = Math.atan2(dy, dx);
    if (before !== undefined && Math.abs(Math.sin(angle - before)) * middle > Math.hypot(dx, dy) * 0.8) return true;
    before = angle;
  }
  return false;
}

// The second path covers lines inside the tail while it folds over itself.
const tailPaths = (name) => `<path data-part="${name}Line" class="fur tail"/><path data-part="${name}Cover" class="tail"/>`;
export const tailMarkup = (name) => `<g data-part="${name}">${tailPaths(name)}${
  name === 'tailFront' ? `<g data-part="tailStripes">${stripe(WRAP_STRIPES)}</g>` : ''}</g>`;

/**
 * There are two copies: one behind his body, and one in front that shows while
 * the tail is curled around his paws. A hidden copy is not updated.
 */
export function tailFrame(look, state, set, detail) {
  const { wrap: around, tailTurn, tailBase: [x, y] } = state;
  const [restX, restY] = WRAPPED[look.tail][0];
  const shown = { 
    tailBack: around > 0.98 || tailTurn > 0.5 ? '0' : '1',
    // From behind, his tail starts on our side of him.
    tailFront: number(clamp(ramp(around, 0.3, 0.75) + ramp(tailTurn, 0, 0.4))),
  };
  const path = outlinePath(tailOutline(look, state), detail);
  const covered = around < 0.98 && folds(look, state);
  const cover = covered && outlinePath(tailOutline(look, state, 3.5), detail);
  for (const [name, opacity] of Object.entries(shown)) {
    set(name, 'opacity', opacity);
    if (Number(opacity) === 0) continue;
    set(`${name}Line`, 'd', path);
    set(`${name}Cover`, 'opacity', covered ? '1' : '0');
    if (covered) set(`${name}Cover`, 'd', cover);
  }
  set('tailStripes', 'transform', `translate(${number(x - restX)} ${number(y - restY)})`);
  set('tailStripes', 'opacity', look.tail === 'fluffy' ? number(ramp(around, 0.85, 1)) : '0');
}
