// Turning Tom around for real. Everything has a place on a round body: things
// slide along it, disappear behind the edge and come back on the other side.
// A turn goes from 0 (facing us) to 1 (his back), always by way of his left side.
import { between, clamp, mix, ramp, samplePath, smoothPath, spaced } from './shapes.js';

const { asin, cos, PI, sin } = Math;
const CENTRE = 300;
const HALF = 12;
const number = (value) => value.toFixed(2);
const mirrored = (points) => points.map(([x, y]) => [600 - x, y]).reverse();
const line = (part, name = 'outline') => `<path data-part="${part}" class="${name}"/>`;
const part = (name, content) => `<g data-part="${name}">${content}</g>`;
export const both = (content) => `${content}<g transform="matrix(-1 0 0 1 600 0)">${content}</g>`;

/** Look at a shape from any side, given how it looks from the front, the side and the back. */
export const turned = (front, side, back, angle) => front.map((point, i) => [0, 1].map((axis) => {
  const middle = (point[axis] + back[i][axis]) / 2;
  return middle + cos(angle) * (point[axis] - middle) + sin(angle) * (side[i][axis] - middle);
}));

/** Slide something flat around him. rest is where it sits; it is hidden behind the edge. */
export function slide(x, radius, angle) {
  const rest = asin((x - CENTRE) / radius);
  const now = rest + angle;
  return {
    transform: `translate(${number(CENTRE + radius * sin(now))} 0) scale(${Math.max(0.01, cos(now) / cos(rest)).toFixed(4)} 1) translate(${-x} 0)`,
    shown: ramp(cos(now), 0.03, 0.3).toFixed(2),
  };
}

/* ---------- Ears ---------- */

/** Points from the left end of an ear, over its tip, to the right end. */
function earPoints(d) {
  const dense = Array.isArray(d) ? d : samplePath(d, 90);
  const tip = dense.reduce((best, [, y], i) => (y < dense[best][1] ? i : best), 0);
  return [...spaced(dense.slice(0, tip + 1), HALF + 1), ...spaced(dense.slice(tip), HALF + 1).slice(1)];
}

/** From behind, the outer edge runs into his cheek without a notch. */
function fromBehind(d) {
  const dense = samplePath(d, 90);
  const from = dense.findIndex(([, y]) => y < 172);
  const [[x, y], [nextX, nextY]] = [dense[from], dense[from + 2]];
  const lean = ((nextX - x) / (y - nextY)) * 40;
  const down = `M127 300C127 262 ${number(x - lean)} ${number(y + 40)} ${number(x)} ${number(y)}`;
  return mirrored(earPoints([...samplePath(down, 40).slice(0, -1), ...dense.slice(from)]));
}

const NEAR_EAR = 'M264 172C266 124 292 84 310 68C318 62 326 62 332 70C352 96 372 128 384 172';
const FAR_EAR = 'M246 160C250 122 272 84 288 68C296 62 304 62 310 70C328 94 346 124 356 160';
const INSIDE = 'M272 158C274 128 292 100 306 86C304 108 298 134 292 158';

const saved = new Map();
function earShapes(style, { fur, inner }) {
  if (!saved.has(style)) {
    const front = earPoints(fur);
    const inside = inner && earPoints(inner);
    const back = mirrored(front);
    const smooth = fromBehind(fur);
    const sides = [FAR_EAR, NEAR_EAR].map((d) => earPoints(d));
    const pink = earPoints(INSIDE);
    saved.set(style, {
      // His right ear (on our left) turns away from us, the other one passes in front.
      Left: { shape: [front, sides[0], back], smooth, inside: inside && [inside, pink, mirrored(inside)] },
      Right: {
        shape: [mirrored(front), sides[1], mirrored(back)],
        smooth: mirrored(smooth),
        inside: inside && [mirrored(inside), pink, inside],
      },
    });
  }
  return saved.get(style);
}

/** The outline of one ear, as it looks right now. */
export function earOutlineAt(style, parts, i, headTurn) {
  const { shape: [front, side, back] } = earShapes(style, parts)[i ? 'Right' : 'Left'];
  return turned(front, side, back, headTurn * PI);
}

export const earsBehind = ({ inner, detail }) => ['Left', 'Right'].map((side) => part(`earSpun${side}`,
  line(`earShape${side}`, 'fur-ear outline-too') + (inner ? line(`earInside${side}`, 'ear-inner') : '')
  + part(`earDetail${side}`, side === 'Left' ? detail : `<g transform="matrix(-1 0 0 1 600 0)">${detail}</g>`))).join('');
export const earsInFront = () => ['Left', 'Right'].map((side) => part(`earOver${side}`,
  line(`earFill${side}`, 'fur-ear') + line(`earLine${side}`) + line(`earCrease${side}`, 'stripe'))).join('');

const CREASE = samplePath('M172 204Q186 178 214 168', 7);
const CREASE_SIDE = samplePath('M290 176Q312 160 344 166', 7);

export function earsFrame(style, parts, { headTurn, ears }, set) {
  const angle = headTurn * PI;
  const spinning = headTurn > 0.001;
  for (const [i, side] of ['Left', 'Right'].entries()) {
    set(`earTurn${side}`, 'opacity', spinning ? '0' : '1');
    set(`earSpun${side}`, 'opacity', spinning ? '1' : '0');
    // The nearest ear passes in front of his head first, the other one at the end.
    const over = spinning ? ramp(headTurn, ...(i ? [0.1, 0.32] : [0.58, 0.82])) : 0;
    set(`earOver${side}`, 'opacity', number(over));
    if (!spinning) continue;
    const { shape: [front, profile, plain], smooth, inside } = earShapes(style, parts)[side];
    const back = between(plain, smooth, ramp(headTurn, 0.86, 1));
    const outward = (i ? -1 : 1) * cos(angle);
    const flick = `rotate(${number(ears[i] * outward)} ${number(CENTRE - 115 * outward)} 180)`;
    const path = smoothPath(turned(front, profile, back, angle));
    set(`earSpun${side}`, 'transform', flick);
    set(`earOver${side}`, 'transform', flick);
    set(`earShape${side}`, 'd', path);
    if (inside) {
      set(`earInside${side}`, 'd', `${smoothPath(turned(...inside, angle))}Z`);
      set(`earInside${side}`, 'opacity', number(1 - ramp(headTurn, 0.3, 0.52)));
    }
    set(`earDetail${side}`, 'opacity', number(1 - ramp(headTurn, 0, 0.12)));
    set(`earDetail${side}`, 'transform', `translate(${number((i ? 115 : -115) * (cos(angle) - 1))} 0)`);
    if (over > 0) {
      set(`earFill${side}`, 'd', `${path}Z`);
      set(`earLine${side}`, 'd', path);
      const crease = i ? mirrored(CREASE) : CREASE;
      set(`earCrease${side}`, 'd', smoothPath(turned(crease, CREASE_SIDE, mirrored(crease), angle)));
      set(`earCrease${side}`, 'opacity', number(ramp(headTurn, 0.5, 0.8)));
    }
  }
}

/* ---------- Body ---------- */

export const THIGH = {
  left: 'M170.4 606C172 560 192.8 540 218.4 554',
  right: 'M429.6 606C428 560 407.2 540 381.6 554',
};
const LEFT_THIGH = samplePath(THIGH.left, 15);
const RIGHT_THIGH = samplePath(THIGH.right, 15).reverse();
const HAUNCH = samplePath('M252 640C246 578 268 526 314 524C350 526 368 560 372 612', 15);

export const thighMarkup = () => line('thighFar') + line('thighNear');
/** Covers his front legs when his back comes round. */
export const thighOverMarkup = () => part('thighOver', line('thighFill', 'fur-fill') + line('thighLine'));

/** The same body from his left side: chest and front legs to our left, a round behind. */
export const SIDE = {
  front: 'M206 291.2C192 340 176 400 172 470C168 540 166 590 160 640C156 664 164 677 186 677',
  floor: [[186, 677], [414, 677]],
  back: 'M414 677C450 676 466 646 462 596C454 506 420 424 402 356C397 334 394 312 392 291.2',
  neck: [[392, 291.2], [206, 291.2]],
};

const BLADES = '<path class="stripe" d="M232 404Q216 440 220 478"/>';
const SPINE = '<path class="stripe" d="M300 398V438M300 462V494"/>';
export const backMarkup = () => part('blade0', BLADES) + part('spine', SPINE)
  + part('blade1', `<g transform="matrix(-1 0 0 1 600 0)">${BLADES}</g>`);
const BACK_MARKS = { blade0: 224, spine: 300, blade1: 376 };

/** Where his front legs go: around his chest, to the edge, and out of sight. */
const LEGS = { left: [-38, -76], right: [38, -66] };

export function bodyTurnFrame({ bodyTurn }, set) {
  const angle = bodyTurn * PI;
  const turning = bodyTurn > 0.001;
  const arc = turned(RIGHT_THIGH, HAUNCH, LEFT_THIGH, angle);
  const near = turning && bodyTurn < 0.999 ? smoothPath(arc) : THIGH[turning ? 'left' : 'right'];
  set('thighNear', 'd', near);
  // The far one leaves over the edge, and its other side arrives at the end.
  const arriving = bodyTurn > 0.5;
  const far = slide(arriving ? 405 : 195, 132, arriving ? PI - angle : -angle);
  set('thighFar', 'd', THIGH[arriving ? 'right' : 'left']);
  set('thighFar', 'transform', turning ? far.transform : 'translate(0 0)');
  set('thighFar', 'opacity', turning ? far.shown : '1');
  const over = bodyTurn > 0.45;
  set('thighOver', 'opacity', over ? '1' : '0');
  if (over) {
    set('thighFill', 'd', `${near}V670H${number(arc[0][0])}Z`);
    set('thighLine', 'd', near);
  }
  for (const [side, [x, away]] of Object.entries(LEGS)) {
    set(side, 'transform', `translate(${number(x * (cos(angle) - 1) + away * sin(angle))} 0)`);
    set(side, 'opacity', number(1 - ramp(bodyTurn, side === 'left' ? 0.5 : 0.56, side === 'left' ? 0.66 : 0.78)));
  }
  const chest = slide(300, 104, -angle);
  for (const name of ['chestFur', 'bell']) {
    set(name, 'transform', chest.transform);
    set(name, 'opacity', turning ? chest.shown : '1');
  }
  set('markFront', 'opacity', number(1 - ramp(bodyTurn, 0.04, 0.24)));
  set('markBack', 'opacity', number(ramp(bodyTurn, 0.8, 1)));
  for (const [name, x] of Object.entries(BACK_MARKS)) {
    const mark = slide(x, 114, PI - angle);
    set(name, 'transform', mark.transform);
    set(name, 'opacity', bodyTurn > 0.3 ? mark.shown : '0');
  }
}

/** How far his side view shows, from 0 to 1. */
export const sideways = (bodyTurn) => sin(clamp(bodyTurn) * PI);

/* ---------- Neck ---------- */

// His approved outline, with thick fur filling the dip between cheek and shoulder.
const NECK = 'M181.5 262C183 288 198 312 194 338C192.6 347 189.4 357.3 180.7 392.2';
// Two curves keep his head apart from his back, open in the middle.
const CHEEK = 'M196 303Q212 327 252 335';

/** From behind, his neck is in front of his head. */
const BAND = '<path class="cloth" d="M195 316Q300 350 405 316L403 338Q300 372 197 338Z"/>';
export const napeMarkup = (look) => part('nape', `${both(
  `<path class="fur-fill" d="${NECK}L312 392V262Z"/><path class="outline" d="${NECK}"/><path class="outline thin" d="${CHEEK}"/>`,
)}${look.accessory === 'collar' ? BAND : ''}`);
export const napeFrame = ({ headTurn, bodyTurn }, set) => set('nape', 'opacity',
  number(ramp(headTurn, 0.66, 0.92) * ramp(bodyTurn, 0.6, 0.9)));

/** His nose and cheeks stick out a little when we see him from the side. */
export const snoutAt = (headTurn) => mix(CENTRE, CENTRE - 146, sin(headTurn * PI));
