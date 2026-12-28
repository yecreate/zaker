// Tom's approved head. Shapes are drawn on their own grid, centred on x = 300,
// then placed on the body at one fixed size that is the same in every pose.

const SCALE = 0.69;
const PLACE = [93, 40.9];
const CENTRE = 300;

const SKULL = 'M300 132C352 131 400 140 432 172C462 204 474 252 473 302C472 352 446 384 408 398C372 410 336 412 300 412C264 412 228 410 192 398C154 384 128 352 127 302C126 252 138 204 168 172C200 140 248 131 300 132Z';
const CHIN_SHADE = 'M150 356C190 394 250 398 300 398C350 398 410 394 450 356C436 384 420 392 404 396C370 407 336 409 300 409C264 409 230 407 196 396C180 392 164 384 150 356Z';

// Drawn for the left side; the right side is mirrored.
const EARS = {
  pointed: '<path class="fur" d="M136 226C128 170 129 110 141 76C146 64 155 64 164 71C194 94 220 122 240 150Z"/>'
    + '<path class="ear-inner" d="M153 196C146 158 147 122 154 95C178 113 198 134 212 153C190 160 168 174 153 196Z"/>'
    + '<path class="ear-fur" d="M160 190C168 172 184 160 205 154L196 176Z"/>',
  rounded: '<path class="fur" d="M136 226C122 172 122 128 138 104C154 82 184 86 206 106C222 121 234 136 240 150Z"/>'
    + '<path class="ear-inner" d="M153 196C143 160 144 132 155 118C168 106 186 114 198 128C206 137 210 146 212 153C190 160 168 174 153 196Z"/>'
    + '<path class="ear-fur" d="M160 190C168 172 184 160 205 154L196 176Z"/>',
  folded: '<path class="fur" d="M136 226C126 180 128 142 146 122C164 106 208 118 240 150Z"/>'
    + '<path class="fur" d="M146 122C164 106 208 118 240 150C216 160 186 172 158 184C146 166 140 142 146 122Z"/>',
};

const OPEN = 'M-31 0C-30 -21 -14 -30 3 -28C20 -26 30 -12 33 13C25 26 10 30 -4 28C-21 26 -31 14 -31 0Z';
const ALMOND = 'M-34 -3C-24 -18 -10 -23 4 -21C19 -18 29 -7 34 13C24 23 10 26 -4 24C-20 21 -31 11 -34 -3Z';
const HALF = 'M-32 -8C-14 -9 10 -3 33 13C25 23 11 26 -3 24C-19 22 -30 9 -32 -8Z';
const EYES = {
  round: { shape: OPEN, lid: 'M-31 -3C-28 -21 -13 -30 3 -28C19 -26 29 -13 33 12', glint: -11 },
  almond: { shape: ALMOND, lid: 'M-34 -4C-24 -18 -10 -23 4 -21C19 -18 29 -7 34 13', glint: -6 },
  glare: { shape: HALF, lid: 'M-33 -9C-14 -10 10 -4 34 13', glint: 2 },
};
const CLOSED = '<path class="closed" d="M-29 2Q0 20 28 5"/>';

const NOSE = 'M276 303C284 296 316 296 324 303C327 312 312 328 300 330C288 328 273 312 276 303Z';
const MOUTH = 'M300 330V345M300 345C292 353 272 355 252 356M300 345C308 353 328 355 348 356';
const TONGUE = 'M283 353C290 349 296 348 300 347C304 348 310 349 317 353C321 372 315 394 300 394C285 394 279 372 283 353Z';
const FRECKLES = [[246, 330], [234, 341], [252, 345]];
const WHISKERS = ['M212 330Q150 318 92 326', 'M210 341Q150 342 94 362', 'M214 352Q165 368 118 398'];

let nextId = 0;
const uniqueId = (name) => `cat-${name}-${nextId += 1}`;
const radians = (degrees) => (degrees * Math.PI) / 180;
const mirror = (content) => `<g transform="matrix(-1 0 0 1 600 0)">${content}</g>`;

/**
 * Slide a feature around the round head, as if the head turned sideways.
 * x is where the feature sits; features on the far side also get narrower.
 */
function around(x, yaw, content, radius = 176) {
  if (!yaw) return content;
  const rest = Math.asin((x - CENTRE) / radius);
  const angle = rest + radians(yaw);
  const moved = CENTRE + radius * Math.sin(angle);
  const width = Math.cos(angle) / Math.cos(rest);
  return `<g transform="translate(${moved.toFixed(1)} 0) scale(${width.toFixed(3)} 1) translate(${-x} 0)">${content}</g>`;
}

function eye(side, state, [gazeX, gazeY]) {
  const at = `translate(${CENTRE + 62 * side} 250) scale(${-side} 1)`;
  if (state === 'closed') return `<g transform="${at}">${CLOSED}</g>`;
  const { shape, lid, glint } = EYES[state];
  const id = uniqueId('eye');
  // The eye is mirrored, but both pupils look the same way and share one light.
  return `<g transform="${at}">
    <clipPath id="${id}"><path d="${shape}"/></clipPath>
    <g clip-path="url(#${id})">
      <path class="iris" d="M-40 -40H40V40H-40Z"/>
      <g data-part="pupil" transform="translate(${gazeX * -side} ${gazeY})">
        <ellipse class="pupil" cx="0" cy="-1" rx="25" ry="25"/>
        <circle class="glint" cx="${8 * side}" cy="${glint}" r="5.5"/>
      </g>
    </g>
    <path class="rim" d="${shape}"/><path class="lid ${state}" d="${lid}"/>
  </g>`;
}

function patches(look) {
  if (look.pattern !== 'patches') return '';
  const id = uniqueId('skull');
  return `<clipPath id="${id}"><path d="${SKULL}"/></clipPath><g clip-path="url(#${id})">
    <path class="marking" d="M330 120C322 160 344 196 384 204C424 212 452 240 490 250V110Z"/>
    <path class="marking" d="M110 290C150 292 172 324 160 356C152 380 130 392 110 400Z"/></g>
    <path class="outline" d="${SKULL}"/>`;
}

const HATS = {
  beanie: '<path class="cloth" d="M160 182C164 108 220 74 300 74C380 74 436 108 440 182C400 164 350 158 300 158C250 158 200 164 160 182Z"/>'
    + '<path class="cloth-band" d="M152 196C150 176 156 168 168 164C250 142 350 142 432 164C444 168 450 176 448 196C350 172 250 172 152 196Z"/>',
};

const placed = ({ at: [x, y], tilt, drop }, content) => (
  `<g transform="translate(${PLACE[0] + x} ${PLACE[1] + y}) scale(${SCALE})">`
  + `<g transform="translate(0 ${drop})${tilt ? ` rotate(${tilt} ${CENTRE} 300)` : ''}">${content}</g></g>`
);

const DEFAULTS = {
  at: [0, 0], tilt: 0, drop: 0, yaw: 0, nod: 0, eyes: 'open', gaze: [0, 0], ears: 0,
};

/**
 * at moves the head, tilt rotates it, yaw turns it sideways (minus is left),
 * nod slides the face down, ears folds the ears outwards. Size never changes.
 */
export function head(look, options = {}) {
  const pose = { ...DEFAULTS, ...options };
  const { yaw, nod, gaze } = pose;
  const eyes = pose.eyes === 'open' ? look.eyes : pose.eyes;
  const oneEar = `<g data-part="ear"${pose.ears ? ` transform="rotate(${pose.ears} 185 180)"` : ''}>${EARS[look.ears]}</g>`;
  // Only the ear on the near side visibly moves.
  const ears = around(CENTRE, yaw > 0 ? yaw * 0.3 : 0, oneEar)
    + around(CENTRE, yaw < 0 ? yaw * 0.3 : 0, mirror(oneEar));
  const freckles = FRECKLES.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6"/>`).join('');
  const whiskers = `<g class="whiskers">${WHISKERS.map((d) => `<path d="${d}"/>`).join('')}</g>`;
  const face = around(CENTRE, yaw, '<path class="stripe" d="M284 150V174M300 146V178M316 150V174"/>')
    + around(238, yaw, eye(-1, eyes, gaze)) + around(362, yaw, eye(1, eyes, gaze))
    + around(CENTRE, yaw, '<path class="stripe" d="M281 268Q276 288 279 300M319 268Q324 288 321 300"/>'
      + `<path class="nose" d="${NOSE}"/><path class="mouth" d="${MOUTH}"/>`
      + '<path class="stripe" d="M282 372Q300 380 318 372"/>', 196)
    + around(244, yaw, `<g class="freckles">${freckles}</g>`, 190)
    + around(356, yaw, `<g class="freckles">${mirror(freckles)}</g>`, 190)
    + around(212, yaw, whiskers) + around(388, yaw, mirror(whiskers));
  return `<g class="head" data-part="head">${placed(pose, `${ears}
    <path class="fur" d="${SKULL}"/>${patches(look)}<path class="shade" d="${CHIN_SHADE}"/>
    <g data-part="face"${nod ? ` transform="translate(0 ${nod})"` : ''}>${face}</g>${HATS[look.accessory] ?? ''}`)}</g>`;
}

/** Drawn separately so it can lie on top of the paw he is washing. */
export function tongue(options) {
  const pose = { ...DEFAULTS, ...options };
  return placed(pose, `<path class="tongue" transform="translate(0 ${pose.nod})" d="${TONGUE}"/>`);
}
