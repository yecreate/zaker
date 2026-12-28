// Tom's approved head. Shapes are drawn on their own grid, centred on x = 300,
// then placed on the body at one fixed size that is the same in every pose.
import { between, FLOOR, leanAt, mix, ramp, samplePath, smoothPath } from './shapes.js';
import { earOutlineAt, earsBehind, earsFrame, earsInFront, slide, snoutAt } from './turn.js';

const SCALE = 0.69;
const PLACE = [93, 40.9];
const CENTRE = 300;

const SKULL = 'M300 132C352 131 400 140 432 172C462 204 474 252 473 302C472 352 446 384 408 398C372 410 336 412 300 412C264 412 228 410 192 398C154 384 128 352 127 302C126 252 138 204 168 172C200 140 248 131 300 132Z';
const CHIN_SHADE = 'M150 356C190 394 250 398 300 398C350 398 410 394 450 356C436 384 420 392 404 396C370 407 336 409 300 409C264 409 230 407 196 396C180 392 164 384 150 356Z';

// Drawn for the left side; the right side is mirrored.
const TUFT = '<path class="ear-fur" d="M160 190C168 172 184 160 205 154L196 176Z"/>';
const EARS = {
  pointed: {
    fur: 'M136 226C128 170 129 110 141 76C146 64 155 64 164 71C194 94 220 122 240 150',
    inner: 'M153 196C146 158 147 122 154 95C178 113 198 134 212 153C190 160 168 174 153 196',
    detail: TUFT,
  },
  rounded: {
    fur: 'M136 226C122 172 122 128 138 104C154 82 184 86 206 106C222 121 234 136 240 150',
    inner: 'M153 196C143 160 144 132 155 118C168 106 186 114 198 128C206 137 210 146 212 153C190 160 168 174 153 196',
    detail: TUFT,
  },
  folded: {
    fur: 'M136 226C126 180 128 142 146 122C164 106 208 118 240 150',
    detail: '<path class="fur" d="M146 122C164 106 208 118 240 150C216 160 186 172 158 184C146 166 140 142 146 122Z"/>',
  },
};
const earMarkup = ({ fur, inner, detail }) => `<path class="fur" d="${fur}Z"/>${
  inner ? `<path class="ear-inner" d="${inner}Z"/>` : ''}${detail}`;

/* ---------- Eyes ---------- */

// Every eye has an upper and a lower edge that run from corner to corner, and a
// lid line. That lets one shape turn into another when he blinks or glares.
const eyeShape = (upper, lower, lid, glint) => ({
  shape: `${upper}${lower}Z`,
  lid,
  glint,
  upper: samplePath(upper, 13),
  lower: samplePath(`M${upper.split(' ').slice(-2).join(' ')}${lower}`, 13),
  line: samplePath(lid, 13),
});
const EYES = {
  round: eyeShape('M-31 0C-30 -21 -14 -30 3 -28C20 -26 30 -12 33 13', 'C25 26 10 30 -4 28C-21 26 -31 14 -31 0', 'M-31 -3C-28 -21 -13 -30 3 -28C19 -26 29 -13 33 12', -11),
  almond: eyeShape('M-34 -3C-24 -18 -10 -23 4 -21C19 -18 29 -7 34 13', 'C24 23 10 26 -4 24C-20 21 -31 11 -34 -3', 'M-34 -4C-24 -18 -10 -23 4 -21C19 -18 29 -7 34 13', -6),
  glare: eyeShape('M-32 -8C-14 -9 10 -3 33 13', 'C25 23 11 26 -3 24C-19 22 -30 9 -32 -8', 'M-33 -9C-14 -10 10 -4 34 13', 2),
};
const CLOSED = 'M-29 2Q0 20 28 5';
const CLOSED_LINE = samplePath(CLOSED, 13);
const LID_WIDTH = [8.02, 9.36]; // open, glaring

/** What both eyes look like. glare and closed go from 0 to 1. */
function eyes(style, glare, closed) {
  const open = EYES[style];
  const lidWidth = mix(...LID_WIDTH, glare).toFixed(2);
  const glint = mix(open.glint, EYES.glare.glint, glare).toFixed(1);
  if (closed < 0.001 && (glare < 0.001 || glare > 0.999)) {
    const { shape, lid } = glare > 0.5 ? EYES.glare : open;
    return { shape, lid, lidWidth, glint, shown: 1, shut: 0 };
  }
  const part = (name) => between(between(open[name], EYES.glare[name], glare), CLOSED_LINE, closed);
  return {
    shape: `${smoothPath(part('upper'))}${smoothPath(part('lower')).replace('M', 'L')}Z`,
    lid: smoothPath(part('line')),
    lidWidth,
    glint,
    shown: (1 - ramp(closed, 0.85, 1)).toFixed(2),
    shut: ramp(closed, 0.7, 0.95).toFixed(2),
  };
}

const NOSE = 'M276 303C284 296 316 296 324 303C327 312 312 328 300 330C288 328 273 312 276 303Z';
const MOUTH = 'M300 330V345M300 345C292 353 272 355 252 356M300 345C308 353 328 355 348 356';
const TONGUE = 'M283 353C290 349 296 348 300 347C304 348 310 349 317 353C321 372 315 394 300 394C285 394 279 372 283 353Z';
const FRECKLES = [[246, 330], [234, 341], [252, 345]];
const WHISKERS = ['M212 330Q150 318 92 326', 'M210 341Q150 342 94 362', 'M214 352Q165 368 118 398'];

let nextId = 0;
export const uniqueId = (name) => `cat-${name}-${nextId += 1}`;
const mirror = (content) => `<g transform="matrix(-1 0 0 1 600 0)">${content}</g>`;
const part = (name, content = '') => `<g data-part="${name}">${content}</g>`;

/* ---------- Turning his head ---------- */

// Features that slide around the round head: [where it sits, how far out].
const TURNING = {
  forehead: [CENTRE, 176],
  eyeLeft: [238, 176],
  eyeRight: [362, 176],
  muzzle: [CENTRE, 196],
  frecklesLeft: [244, 190],
  frecklesRight: [356, 190],
  whiskersLeft: [212, 176],
  whiskersRight: [388, 176],
};

/** How far his ears follow a small turn of the head. */
const around = ([x, radius], yaw) => slide(x, radius, (yaw * Math.PI) / 180).transform;

const HEIGHT = 250; // his head moves along with a lean as much as its middle does
/** His body slants a little when he leans, but his head never does. */
function upright(lean) {
  if (Math.abs(lean) < 0.01) return '';
  const slant = leanAt(lean, FLOOR - 1);
  return `matrix(1 0 ${slant.toFixed(5)} 1 ${(leanAt(lean, HEIGHT) - slant * FLOOR).toFixed(2)} 0) `;
}

const placed = ({ head: [x, y], tilt, drop, lean }) => (
  `${upright(lean)}translate(${(PLACE[0] + x).toFixed(2)} ${(PLACE[1] + y).toFixed(2)}) scale(${SCALE}) `
  + `translate(0 ${drop.toFixed(2)}) rotate(${tilt.toFixed(2)} ${CENTRE} 300)`
);

/** Where a point of the head is on Tom's canvas. */
export const onCanvas = ({ head: [x, y], drop, lean }, [hx, hy]) => [
  PLACE[0] + x + leanAt(lean, HEIGHT) + hx * SCALE, PLACE[1] + y + (hy + drop) * SCALE,
];

/* ---------- Where things are, for touching them ---------- */

/** A point of the head on Tom's canvas, exactly where it is drawn. */
export function headPoint({ head: [x, y], tilt, drop, sink, lean }, [hx, hy]) {
  const angle = (tilt * Math.PI) / 180;
  const [dx, dy] = [hx - CENTRE, hy - 300];
  return [
    PLACE[0] + x + leanAt(lean, HEIGHT) + SCALE * (CENTRE + dx * Math.cos(angle) - dy * Math.sin(angle)),
    PLACE[1] + y + sink + SCALE * (300 + drop + dx * Math.sin(angle) + dy * Math.cos(angle)),
  ];
}
/** The other way around: where a place on his canvas is on the grid of his head. */
export function headLocal(state, [x, y]) {
  const [ox, oy] = headPoint(state, [CENTRE, 300]);
  const angle = (-state.tilt * Math.PI) / 180;
  const [dx, dy] = [(x - ox) / SCALE, (y - oy) / SCALE];
  return [CENTRE + dx * Math.cos(angle) - dy * Math.sin(angle), 300 + dx * Math.sin(angle) + dy * Math.cos(angle)];
}
const SKULL_POINTS = samplePath(SKULL, 25).slice(1);
export const skullOutline = (state) => SKULL_POINTS.map((point) => headPoint(state, point));
export const earOutline = (look, state, side) => (
  earOutlineAt(look.ears, EARS[look.ears], side, state.headTurn).map((point) => headPoint(state, point))
);
export const noseAt = (state) => headPoint(state, [
  CENTRE + 190 * Math.sin((state.yaw * Math.PI) / 180 - state.headTurn * Math.PI), 316 + state.nod,
]);

/* ---------- Drawing ---------- */

function eye(side) {
  const id = uniqueId('eye');
  // The eye is mirrored, but both pupils look the same way and share one light.
  return `<g transform="translate(${CENTRE + 62 * side} 250) scale(${-side} 1)">
    <clipPath id="${id}"><path data-part="eyeShape"/></clipPath>
    <g data-part="eyeOpen">
      <g clip-path="url(#${id})">
        <path class="iris" d="M-40 -40H40V40H-40Z"/>
        <g data-part="pupil${side < 0 ? 'Left' : 'Right'}">
          <ellipse class="pupil" cx="0" cy="-1" rx="25" ry="25"/>
          <circle data-part="glint" class="glint" cx="${8 * side}" r="5.5"/>
        </g>
      </g>
      <path data-part="eyeShape" class="rim"/><path data-part="lid" class="lid"/>
    </g>
    <path data-part="eyeShut" class="closed" d="${CLOSED}"/>
  </g>`;
}

function patches(look) {
  if (look.pattern !== 'patches') return '';
  const id = uniqueId('skull');
  return `<clipPath id="${id}"><path d="${SKULL}"/></clipPath><g clip-path="url(#${id})">
    <g data-part="patchFront"><path class="marking" d="M330 120C322 160 344 196 384 204C424 212 452 240 490 250V110Z"/>
    <path class="marking" d="M110 290C150 292 172 324 160 356C152 380 130 392 110 400Z"/></g>
    <path data-part="patchBack" class="marking" d="M270 120C278 160 256 196 216 204C176 212 148 240 110 250V110Z"/></g>
    <path class="outline" d="${SKULL}"/>`;
}

const HATS = {
  beanie: '<path class="cloth" d="M160 182C164 108 220 74 300 74C380 74 436 108 440 182C400 164 350 158 300 158C250 158 200 164 160 182Z"/>'
    + '<path class="cloth-band" d="M152 196C150 176 156 168 168 164C250 142 350 142 432 164C444 168 450 176 448 196C350 172 250 172 152 196Z"/>',
};

export function headMarkup(look) {
  const ear = (side) => part(`ear${side}`, earMarkup(EARS[look.ears]));
  const edge = uniqueId('edge');
  const freckles = `<g class="freckles">${FRECKLES.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6"/>`).join('')}</g>`;
  const whiskers = `<g class="whiskers">${WHISKERS.map((d) => `<path d="${d}"/>`).join('')}</g>`;
  return `<g class="head" data-part="head">
    ${part('earTurnLeft', ear('Left'))}${part('earTurnRight', mirror(ear('Right')))}
    ${earsBehind(EARS[look.ears])}<ellipse data-part="snout" class="fur" cy="330" rx="60" ry="50"/>
    <path class="fur" d="${SKULL}"/>${patches(look)}<path data-part="chinShade" class="shade" d="${CHIN_SHADE}"/>
    <clipPath id="${edge}"><path d="${SKULL}"/></clipPath>
    ${part('face', `<g data-part="onSkull" data-edge="url(#${edge})">${
      part('forehead', '<path class="stripe" d="M284 150V174M300 146V178M316 150V174"/>')
      + part('eyeLeft', eye(-1)) + part('eyeRight', eye(1))}</g>`
      + part('muzzle', '<path class="stripe" d="M281 268Q276 288 279 300M319 268Q324 288 321 300"/>'
        + `<path class="nose" d="${NOSE}"/><path class="mouth" d="${MOUTH}"/>`
        + '<path class="stripe" d="M282 372Q300 380 318 372"/>')
      + part('frecklesLeft', freckles) + part('frecklesRight', mirror(freckles))
      + part('whiskersLeft', whiskers) + part('whiskersRight', mirror(whiskers)))}
    ${earsInFront()}${HATS[look.accessory] ?? ''}</g>`;
}

/** Drawn separately so it can lie on top of the paw he is washing. */
export const tongueMarkup = () => part('tongue', `<path data-part="tongueShape" class="tongue" d="${TONGUE}"/>`);

/**
 * head moves the whole head, tilt rotates it, yaw turns it sideways (minus is
 * left), nod slides the face down, ears folds each ear outwards. The size of
 * the head never changes.
 */
export function headFrame(look, state, set, detail = () => 'full') {
  const {
    yaw, nod, gaze: [gazeX, gazeY], ears: [left, right], whiskers, glare, closed, tongue, headTurn, cross,
  } = state;
  const place = placed(state);
  set('head', 'transform', place);
  if (detail('turn', [yaw, headTurn, ...whiskers])) {
    // Only the ear on the near side visibly moves.
    set('earTurnLeft', 'transform', around(TURNING.forehead, Math.max(0, yaw) * 0.3));
    set('earTurnRight', 'transform', around(TURNING.forehead, Math.min(0, yaw) * 0.3));
    for (const [name, [x, radius]] of Object.entries(TURNING)) {
      const { transform, shown } = slide(x, name === 'muzzle' ? mix(radius, 180, ramp(headTurn, 0, 0.3)) : radius, (yaw * Math.PI) / 180 - headTurn * Math.PI);
      const twitch = { whiskersLeft: whiskers[0], whiskersRight: -whiskers[1] }[name];
      set(name, 'transform', twitch ? `${transform} rotate(${twitch.toFixed(1)} ${x} 342)` : transform);
      set(name, 'opacity', headTurn > 0.001 ? shown : '1');
    }
    set('snout', 'opacity', headTurn > 0.01 && headTurn < 0.99 ? '1' : '0');
    set('snout', 'cx', snoutAt(headTurn).toFixed(2));
    set('chinShade', 'opacity', (1 - ramp(headTurn, 0.3, 0.6)).toFixed(2));
    if (look.pattern === 'patches') {
      set('patchFront', 'opacity', (1 - ramp(headTurn, 0.25, 0.6)).toFixed(2));
      set('patchBack', 'opacity', ramp(headTurn, 0.4, 0.75).toFixed(2));
    }
  }
  set('earLeft', 'transform', `rotate(${left.toFixed(2)} 185 180)`);
  set('earRight', 'transform', `rotate(${right.toFixed(2)} 185 180)`);
  if (detail('ears', [headTurn, left, right])) earsFrame(look.ears, EARS[look.ears], state, set);
  set('face', 'transform', `translate(0 ${nod.toFixed(2)})`);

  if (detail('eyes', [glare, closed])) {
    const { shape, lid, lidWidth, glint, shown, shut } = eyes(look.eyes, glare, closed);
    set('eyeShape', 'd', shape);
    set('lid', 'd', lid);
    set('lid', 'stroke-width', lidWidth);
    set('glint', 'cy', glint);
    set('eyeOpen', 'opacity', shown);
    set('eyeShut', 'opacity', shut);
  }
  set('pupilLeft', 'transform', `translate(${(gazeX + cross * 11).toFixed(2)} ${(gazeY + cross * 5).toFixed(2)})`);
  set('pupilRight', 'transform', `translate(${(cross * 11 - gazeX).toFixed(2)} ${(gazeY + cross * 5).toFixed(2)})`);

  set('tongue', 'transform', place);
  set('tongue', 'opacity', ramp(tongue, 0, 0.2).toFixed(2));
  set('tongueShape', 'transform', `translate(300 ${(347 + nod).toFixed(2)}) scale(1 ${Math.max(0.01, tongue).toFixed(3)}) translate(-300 -347)`);
}
