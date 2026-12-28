// Tom's approved body, on the same grid as the head. Colours live in css/cat.css.
// Legs and tails are lines with a thickness, so they can bend. His standing legs
// and his curled tail are drawn by hand; the difference from a plain tube is kept
// and faded out as he moves away from that pose.
import { formOf, reshape } from './build.js';
import { coatOf, drawn, legBands, marks, tailBands } from './coat.js';
import {
  between, clamp, curve, ease, FLOOR, mix, outlinePath, ramp, samplePath, smoothPath, STEPS, tube, uniqueId,
} from './shapes.js';
import {
  backMarkup, bodyTurnFrame, shoulderMarkup, sideways, thighMarkup, thighOverMarkup,
} from './turn.js';
import { wear } from './wear.js';
import { wrapFrame, wrapping, wrappingMarkup } from './wrap.js';

const number = (value) => value.toFixed(2);
const line = (d) => `<path class="outline" d="${d}"/>`;
const stripe = (d) => `<path class="stripe" d="${d}"/>`;

/* ---------- Body ---------- */

const NECK_SHADE = 'M208.5 313.2Q300 365.2 391.5 313.2L391.5 295.2L208.5 295.2Z';
const CHEST = 'M262 383.2Q268 401.2 280 409.2M284 403.2Q290 425.2 300 433.2Q310 425.2 316 403.2M338 383.2Q332 401.2 320 409.2';

/** Points around his body, wherever he is between sitting and lying down. */
export function bodyOutline(look, { curl }) {
  const { points: { sitting, curled } } = formOf(look);
  return curl < 0.001 ? sitting : between(sitting, curled, curl);
}

// A bib in the colour of his chest, down between his front legs. In thick fur it is a soft collar of fur.
const BIB = 'M214 322C228 372 246 432 266 470C278 494 290 510 300 520C310 510 322 494 334 470C354 432 372 372 386 322Z';
const RUFF = 'M206 318C194 338 200 362 216 372C208 392 222 410 240 412C240 432 256 446 272 446C278 464 290 474 300 478C310 474 322 464 328 446C344 446 360 432 360 412C378 410 392 392 384 372C400 362 406 338 394 318Z';
const BELLY = 'M300 500C262 540 240 600 248 680H352C360 600 338 540 300 500Z';

const saved = new WeakMap();
/** His markings on his front and back, and what lies over his legs, ready to go around him. */
function coatShapes(look) {
  if (!saved.has(look)) {
    const { edges: { sitting }, fluffy, widen } = formOf(look);
    const { belly, chest } = coatOf(look);
    const fit = (d, name, open) => ({ d: reshape(d, widen), name, open });
    const bib = marks(look, 'over', widen);
    if (chest) {
      const d = fluffy ? RUFF : BIB;
      bib.push(fit(d, `mark-${chest}`), fit(NECK_SHADE, 'bib-shade'));
      if (fluffy) bib.push(fit(d.replace('Z', ''), 'bib-line', true));
    }
    saved.set(look, {
      belly: wrapping(belly ? [fit(BELLY, 'mark-white')] : [], sitting),
      front: wrapping(marks(look, 'front', widen), sitting), back: wrapping(marks(look, 'back', widen), sitting), bib: wrapping(bib, sitting),
      lying: marks(look, 'lying', formOf(look).lie),
    });
  }
  return saved.get(look);
}

/** Whether he has markings on his body. */
export const hasCoat = (look) => ['belly', 'front', 'back', 'lying'].some((place) => coatShapes(look)[place].length > 0);

/** His markings, cut off at the edge of his body, and his outline over them. */
function bodyMarks(look, coatId) {
  const {
    belly, front, back, lying,
  } = coatShapes(look);
  if (!hasCoat(look)) return '<g data-part="bodyEdge"></g><g data-part="bodyLine"></g>';
  const id = uniqueId('body');
  return `<clipPath id="${id}"><path data-part="bodyEdge"/></clipPath><g clip-path="url(#${id})">
    <g data-part="upright">${wrappingMarkup('belly', belly)}<g id="${coatId}">${wrappingMarkup('front', front)}${wrappingMarkup('back', back)}</g></g>
    <g data-part="lying">${drawn(lying)}</g></g><path data-part="bodyLine" class="outline"/>`;
}

export function bodyMarkup(look, coatId) {
  const form = formOf(look);
  return `<g data-part="bodyWhole"><path data-part="body" class="fur"/>${bodyMarks(look, coatId)}
  <g data-part="bodyDetail"><path data-part="neckShade" class="shade" d="${reshape(NECK_SHADE, form.widen)}"/><g data-part="thighs">${thighMarkup()}</g></g>
  <g data-part="haunch">${line(form.haunch)}</g><g data-part="wornLying">${wear(look).lying}</g></g>`;
}

/** Everything that lies over the legs: chest fur, then what he wears around his neck. */
export const chestMarkup = (look, coatId) => `<g data-part="chest">${shoulderMarkup(hasCoat(look) && coatId)}<g id="${coatId}-bib">${wrappingMarkup('bib', coatShapes(look).bib)}</g><g data-part="chestFur">${stripe(CHEST)}</g>${
  backMarkup()}${thighOverMarkup(hasCoat(look) && coatId)}${reshape(wear(look).chest, formOf(look).widen)}<g data-part="bell">${wear(look).hanging}</g></g>`;

/** Where a paw in front of him starts, his chest stays on top, so it isn't cut off. */
export function chestOverMarkup(look, coatId) {
  if (coatShapes(look).bib.length === 0) return '';
  const id = uniqueId('root');
  return `<clipPath id="${id}">${['left', 'right'].map((side) => `<circle data-part="${side}Root" r="46"/>`).join('')}</clipPath>
    <g data-part="chestOver" clip-path="url(#${id})"><use href="#${coatId}-bib"/></g>`;
}
export function chestOverFrame(look, { left, right }, set) {
  if (coatShapes(look).bib.length === 0) return;
  const over = left.over > 0.02 || right.over > 0.02;
  set('chestOver', 'opacity', over ? '1' : '0');
  if (!over) return;
  for (const [side, leg] of [['left', left], ['right', right]]) {
    const [x, y] = leg.over > 0.02 ? leg.line[0] : [-999, -999];
    set(`${side}Root`, 'cx', number(x));
    set(`${side}Root`, 'cy', number(y));
  }
}

/** Everything that goes around him when he turns his body. */
function coatFrame(look, { curl, bodyTurn }, outline, set) {
  const {
    belly, front, back, bib,
  } = coatShapes(look);
  const { edges: { sitting, side }, points } = formOf(look);
  const far = sideways(bodyTurn);
  const edges = far < 0.001 ? sitting : (y) => between([sitting(y)], [side(y)], far)[0];
  const angle = bodyTurn < 0.001 ? 0 : -bodyTurn * Math.PI;
  wrapFrame('belly', belly, { angle, edges }, set);
  wrapFrame('front', front, { angle, edges }, set);
  wrapFrame('back', back, { angle: angle && bodyTurn > 0.999 ? 0 : angle + Math.PI, edges }, set);
  wrapFrame('bib', bib, { angle, edges }, set);
  bib.forEach(({ name }, i) => { if (name === 'bib-shade') set(`bib${i}`, 'opacity', number(1 - ramp(bodyTurn, 0.2, 0.6))); });
  if (!hasCoat(look)) return;
  set('shoulder', 'opacity', bodyTurn > 0.999 ? '0' : number(ramp(bodyTurn, 0.14, 0.32)));
  // Lying down, one coat fades into the other while his back gets lower.
  set('upright', 'opacity', number(1 - ramp(curl, 0.1, 0.6)));
  set('lying', 'opacity', number(ramp(curl, 0.25, 0.7)));
  if (curl < 0.001) return;
  const height = (list) => FLOOR - Math.min(...list.map(([, y]) => y));
  const now = curl > 0.999 ? points.curled : outline;
  set('lying', 'transform', `translate(0 ${FLOOR}) scale(1 ${(height(now) / height(points.curled)).toFixed(3)}) translate(0 ${-FLOOR})`);
}

/** curl goes from sitting (0) to lying curled up (1); rise is how far a breath lifts him. */
export function bodyFrame(look, { curl, thighs, bodyTurn, rise = 0 }, set) {
  const { body, curled, points } = formOf(look);
  const upright = number(1 - ramp(curl, 0.02, 0.3));
  let outline = body;
  const halfway = curl > 0.001 && curl < 0.999 ? between(points.sitting, points.curled, curl) : [];
  if (curl > 0.999) outline = curled;
  else if (curl > 0.001) outline = `${smoothPath(halfway)}Z`;
  else if (bodyTurn > 0.001 && bodyTurn < 0.999) outline = `${smoothPath(between(points.sitting, points.side, sideways(bodyTurn)))}Z`;
  set('body', 'd', outline);
  set('bodyEdge', 'd', outline);
  set('bodyLine', 'd', outline);
  set('bodyWhole', 'transform', `translate(0 ${FLOOR}) scale(1 ${(1 + rise).toFixed(4)}) translate(0 ${-FLOOR})`);
  set('bodyDetail', 'opacity', upright);
  set('legs', 'opacity', upright);
  set('chest', 'opacity', upright);
  set('thighs', 'opacity', number(clamp(thighs)));
  set('haunch', 'opacity', number(ramp(curl, 0.75, 1)));
  set('neckShade', 'opacity', number(1 - ramp(bodyTurn, 0.2, 0.6)));
  if (wear(look).lying) set('wornLying', 'opacity', number(ramp(curl, 0.4, 0.75)));
  bodyTurnFrame(formOf(look), { bodyTurn }, set);
  coatFrame(look, { curl, bodyTurn }, halfway, set);
}

/* ---------- Legs ---------- */

const SIZES = {
  front: { top: 39, wrist: 30, paw: 32 },
  hind: { top: 54, wrist: 34, paw: 36 },
};
const legRadius = ({ top, wrist, paw }, thick) => (t) => (
  thick * (t < 0.75 ? mix(top, wrist, ease(t / 0.75)) : mix(wrist, paw, ease((t - 0.75) / 0.25)))
);

const STANDING = {
  left: 'M216.8 437.2C220 520 237.6 575 236 628C229.6 664 240.8 678 264.8 678C290.4 678 298.4 666 295.2 636C293.6 600 298 560 299 503.2',
  right: 'M383.2 437.2C380 520 362.4 575 364 628C370.4 664 359.2 678 335.2 678C309.6 678 301.6 666 304.8 636C306.4 600 302 560 301 503.2',
};
const STANDS = { left: [[258, 440], [262, 548], [264.8, 646]], right: [[342, 440], [338, 548], [335.2, 646]] };
/** Thicker legs stand further apart. */
export const apart = (look, points) => {
  const { legs } = formOf(look);
  return legs === 1 ? points : points.map(([x, y]) => [300 + (x - 300) * legs, y]);
};
export const standingLine = (look, side) => curve(apart(look, STANDS[side]));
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
  const plain = tube(curve(STANDS[side]), legRadius(SIZES.front, 1));
  const drawn = samplePath(STANDING[side], plain.outline.length);
  return [side, offsets(side === 'left' ? drawn : drawn.reverse(), plain)];
}));

const TOES = line('M-9.6 -2V24M9.6 -2V24');
const PADS = '<ellipse class="pad" cx="0" cy="-3" rx="13" ry="10"/><circle class="pad" cx="-17" cy="10" r="5.5"/>'
  + '<circle class="pad" cx="-6" cy="18" r="6"/><circle class="pad" cx="6" cy="18" r="6"/><circle class="pad" cx="17" cy="10" r="5.5"/>';

/** Bands on a limb, cut off at its outline. */
function banded(name, colours) {
  if (colours.length === 0) return '';
  const id = uniqueId('limb');
  return `<clipPath id="${id}"><path data-part="${name}Edge"/></clipPath><g clip-path="url(#${id})">${
    colours.map((colour, i) => `<path data-part="${name}Band${i}" class="mark-${colour}"/>`).join('')}</g>`;
}
const bandsOf = (look, name) => coatOf(look).legs[name.endsWith('eft') ? 0 : 1];
export const legMarkup = (look, name, sole = false) => `<g data-part="${name}"><path data-part="${name}Fur" class="fur-fill"/>`
  + banded(name, bandsOf(look, name).map(({ colour }) => colour))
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
export function legFrame(look, side, { line: spine, stand, inner }, set, detail) {
  const { legs } = formOf(look);
  const plain = tube(spine, legRadius(SIZES.front, legs));
  const bands = bandsOf(look, side);
  let path;
  let drawn;
  if (stand > 0.999 && inner < 0.001 && legs === 1) {
    path = STANDING[side];
    drawn = path;
  } else {
    const outline = shaped(plain, standingOffsets[side], stand);
    path = outlinePath(outline, detail);
    drawn = inner < 0.01 ? path
      : outlinePath(startLater(side === 'right' ? outline : outline.reverse(), inner), detail);
  }
  set(`${side}Fur`, 'd', path);
  if (bands.length > 0) {
    set(`${side}Edge`, 'd', path);
    legBands(bands, spine, 44 * legs).forEach((d, i) => set(`${side}Band${i}`, 'd', d));
  }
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
export function hindFrame(look, state, set, detail) {
  for (const [side, name] of Object.keys(HIND).entries()) {
    set(name, 'opacity', number(ramp(state.hind, 0, 0.25)));
    if (state.hind < 0.001) continue;
    const spine = hindLine(state, side);
    const { outline, end, angle } = tube(spine, legRadius(SIZES.hind, formOf(look).legs));
    const bands = bandsOf(look, name);
    const path = outlinePath(outline, detail);
    set(`${name}Fur`, 'd', path);
    if (bands.length > 0) {
      set(`${name}Edge`, 'd', path);
      legBands(bands, spine, 56 * formOf(look).legs).forEach((d, i) => set(`${name}Band${i}`, 'd', d));
    }
    set(`${name}Line`, 'd', path);
    set(`${name}Paw`, 'transform', pawPlace(end, angle));
  }
}

/* ---------- Tail ---------- */

const TAILS = {
  thick: { base: 31, middle: 37, tip: 28, length: 1 },
  slim: { base: 17, middle: 17, tip: 14, length: 1 },
  short: { base: 31, middle: 34, tip: 29, length: 0.5 },
};
const tailRadius = ({ base, middle, tip }) => (t) => (
  t < 0.55 ? mix(base, middle, ease(t / 0.55)) : mix(middle, tip, ease((t - 0.55) / 0.45))
);
/** Half the thickness of his tail. Thick fur makes it fuller, with soft tufts. */
const thickness = (look) => {
  const plain = tailRadius(TAILS[look.tail]);
  const { tail, fluffy } = formOf(look);
  if (!fluffy) return plain;
  const tufts = look.tail === 'short' ? 2.5 : 5;
  return (t) => tail * plain(t) * (0.92 + 0.17 * Math.abs(Math.sin(Math.PI * tufts * t)) * ramp(t, 0.12, 0.36));
};

// His usual tail, curled around his front paws, drawn as three parts.
const WRAP_STRIPES = 'M240.8 679Q229.6 690 237.6 704M264.8 683Q253.6 694 261.6 709';
const wrap = (() => {
  const outer = samplePath('M418.4 596C476 602 495.2 670 458.4 704C439.2 721 410.4 725 383.2 727C332 731 276 730 231.2 720', STEPS + 1);
  const tip = samplePath('M231.2 720C194.4 711 192.8 667 226.4 664', 9).slice(1, -1);
  const inner = samplePath('M226.4 664C284 667 356 680 399.2 654', STEPS + 1);
  const middle = outer.map(([x, y], i) => [(x + inner[STEPS - i][0]) / 2, (y + inner[STEPS - i][1]) / 2]);
  const outline = [...inner.reverse(), ...tip.reverse(), ...outer.reverse()];
  // The line his bands follow. His curled tail is drawn wider than its own line.
  const centre = curve([[424, 606], [480, 650], [452, 694], [330, 706], [214, 690]]);
  return { middle, aside: centre.map(([x, y], i) => [x - middle[i][0], y - middle[i][1]]), offsets: offsets(outline, tube(middle, tailRadius(TAILS.thick))) };
})();
const WRAPPED = {
  thick: wrap.middle,
  slim: curve([[430, 618], [452, 662], [408, 694], [320, 700], [232, 692]]),
  short: curve([[404, 640], [446, 668], [494, 668], [526, 636]]), // a stub beside him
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
  const drawn = points ? curve(points).slice(0, Math.round(STEPS * TAILS[look.tail].length) + 1) : WRAPPED[look.tail];
  // It starts at his hips, wherever they are.
  const { hips } = formOf(look);
  const spine = hips === 0 ? drawn : drawn.map(([x, y]) => [x + hips * clamp((x - 300) / 80, -1, 1), y]);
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
export const tailShape = (look, state) => ({ line: tailLine(state), radius: thickness(look) });

/** The outline of a tail. Exported so tests can check that it stays smooth. */
export function tailOutline(look, state, thinner = 0) {
  const radius = thickness(look);
  const plain = tube(tailLine(state), (t) => radius(t) - thinner);
  return look.tail === 'thick' ? shaped(plain, wrap.offsets, state.wrap ** 2) : plain.outline;
}

/** The line in the middle of the tail as it is drawn. */
const middleOf = (look, state) => {
  const line = tailLine(state);
  const amount = look.tail === 'thick' ? state.wrap ** 2 : 0;
  return amount < 0.001 ? line : line.map(([x, y], i) => [x + wrap.aside[i][0] * amount, y + wrap.aside[i][1] * amount]);
};

/** Whether the tail bends so tightly that its two sides cross. */
function folds(look, state) {
  const line = tailLine(state);
  const middle = TAILS[look.tail].middle * formOf(look).tail;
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
const tailPaths = (look, name) => `<path data-part="${name}Line" class="fur tail"/><path data-part="${name}Cover" class="tail"/>${
  banded(name, coatOf(look).tail.map(([colour]) => colour))}`;
export const tailMarkup = (look, name) => `<g data-part="${name}">${tailPaths(look, name)}${
  name === 'tailFront' ? `<g data-part="tailStripes">${stripe(WRAP_STRIPES)}</g>` : ''}</g>`;

/**
 * There are two copies: one behind his body, and one in front that shows while
 * the tail is curled around his paws. A hidden copy is not updated.
 */
export function tailFrame(look, state, set, detail) {
  const { wrap: around, tailTurn, tailBase: [x, y] } = state;
  const [restX, restY] = WRAPPED[look.tail][0];
  const bands = coatOf(look).tail;
  const shown = {
    tailBack: around > 0.98 || tailTurn > 0.5 ? '0' : '1',
    // From behind, his tail starts on our side of him.
    // A coloured tail changes places quickly, because it would look see-through.
    tailFront: number(clamp(ramp(around, ...(coatOf(look).white ? [0.3, 0.75] : [0.46, 0.56])) + ramp(tailTurn, 0, 0.4))),
  };
  const path = outlinePath(tailOutline(look, state), detail);
  const drawn = bands.length > 0 ? tailBands(bands, middleOf(look, state), 1.5 * TAILS[look.tail].middle * formOf(look).tail) : [];
  // Inside his outline, so that stays whole.
  const edge = bands.length > 0 && outlinePath(tailOutline(look, state, 2.4), detail);
  const covered = around < 0.98 && folds(look, state);
  const cover = covered && outlinePath(tailOutline(look, state, 3.5), detail);
  for (const [name, opacity] of Object.entries(shown)) {
    set(name, 'opacity', opacity);
    if (Number(opacity) === 0) continue;
    set(`${name}Line`, 'd', path);
    if (edge) set(`${name}Edge`, 'd', edge);
    drawn.forEach((d, i) => set(`${name}Band${i}`, 'd', d));
    set(`${name}Cover`, 'opacity', covered ? '1' : '0');
    if (covered) set(`${name}Cover`, 'd', cover);
  }
  set('tailStripes', 'transform', `translate(${number(x - restX - 2 * formOf(look).hips)} ${number(y - restY)})`);
  set('tailStripes', 'opacity', look.tail === 'thick' ? number(ramp(around, 0.85, 1)) : '0');
}
