// Things around Tom. None of them are part of the cat himself.

// Keyboard and timer keep their approved design, resized for Tom's canvas.
const resize = (x, y, content) => `<g transform="translate(${x} ${y}) scale(1.45)">${content}</g>`;

export function keyboard() {
  const rows = [[399, 88], [410, 94], [421, 100]].map(([y, half], row) => {
    const count = 11 - row;
    const step = (half * 2) / count;
    return Array.from({ length: count }, (_, i) => (
      `<rect class="key" x="${(200 - half + i * step + 1.5).toFixed(1)}" y="${y}" width="${(step - 3).toFixed(1)}" height="8" rx="2.500"/>`
    )).join('');
  }).join('');
  return resize(10, 104, `<path class="keyboard" d="M112 392H288Q294 392 296 397L309 430Q311 437 303 437H97Q89 437 91 430L104 397Q106 392 112 392Z"/>${rows}`);
}

/** The pomodoro timer: a little fish that Tom keeps an eye on. */
export const fishTimer = () => resize(40, 696, `
  <path class="fish" d="M30 -2L52 -20Q57 -22 57 -16L54 0L57 18Q57 24 52 21L30 6Z"/>
  <path class="fish" d="M-46 2C-38 -20 -16 -27 4 -25C24 -23 36 -10 38 2C36 15 24 25 4 26C-16 27 -38 22 -46 2Z"/>
  <path class="fish-fin" d="M-8 -25Q2 -38 14 -36Q12 -30 14 -23Z"/>
  <circle class="fish-eye" cx="-34" cy="-2" r="2.800"/>
  <rect class="screen" x="-27" y="-12" width="55" height="25" rx="6"/>
  <text data-part="time" class="digits" x="0.500" y="6.500" text-anchor="middle">25:00</text>`);

/** The dripping tap he stares at. Drops hang from [46, 184] and fall to the puddle. */
export const tap = () => `<g transform="translate(-80 90) scale(1.45)">
  <path class="tap" d="M-20 118H14Q58 118 58 158V172H34V160Q34 142 16 142H-20Z"/>
  <path class="tap" d="M4 118V104H-10Q-14 104 -14 99T-10 94H30Q34 94 34 99T30 104H16V118Z"/>
  <path data-part="dropBig" class="water" d="M46 184C52 194 55 199 55 204A9 9 0 0 1 37 204C37 199 40 194 46 184Z"/>
  <path data-part="dropSmall" class="water" d="M46 262C51 270 53 274 53 278A7 7 0 0 1 39 278C39 274 41 270 46 262Z"/>
  <ellipse data-part="puddle" class="water" cx="46" cy="424" rx="42" ry="8"/>
</g>`;

/** The approved places for hearts: [x, y, size, angle]. */
export const HEARTS = [[492, 190, 2.2, 12], [544, 130, 1.5, -10], [476, 116, 1.2, 6]];
export const MOST_HEARTS = 6;
export const MOST_SPARKLES = 3;
export const MOST_FUR = 6;
const times = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('');
const RIPPLES = '<path class="ripple" d="M0 -22Q11 0 0 22M16 -15Q24 0 16 15M31 -8Q36 0 31 8"/>';

// Three short hairs, combed along the stroke or ruffled against it. Drawn from left to right.
const COMBED = 'M-15 -8Q-2 -11 11 -7M-11 0Q2 -2 15 0M-15 8Q-2 11 11 7';
const RUFFLED = 'M-13 -5Q-5 -8 1 -15M-6 2Q3 0 9 -8M2 9Q10 7 15 0';

/** Everything that appears where he is touched: fur, hearts, sparkles, purring and annoyed marks. */
export const marks = () => times(MOST_FUR, (i) => `<path data-part="fur${i}" class="stroked" opacity="0"/>`) + times(MOST_HEARTS, (i) => (
  `<path data-part="heart${i}" class="heart" opacity="0" d="M0 9C-14 0 -14 -12 -6 -13C-2 -13 0 -10 0 -7C0 -10 2 -13 6 -13C14 -12 14 0 0 9Z"/>`
)) + times(MOST_SPARKLES, (i) => (
  `<path data-part="sparkle${i}" class="sparkle" opacity="0" d="M0 -13Q2 -2 13 0Q2 2 0 13Q-2 2 -13 0Q-2 -2 0 -13Z"/>`
)) + `<g data-part="purrLeft" opacity="0"><g transform="scale(-1 1)">${RIPPLES}</g></g><g data-part="purrRight" opacity="0">${RIPPLES}</g>`
  + '<path data-part="cross" class="cross" opacity="0" d="M-20 -6L-32 -20M-2 -14L-4 -33M16 -9L28 -24"/>';

const place = ({ x, y, tilt = 0, size = 1 }) => (
  `translate(${x.toFixed(2)} ${y.toFixed(2)}) rotate(${tilt.toFixed(1)}) scale(${size.toFixed(3)})`
);
export function marksFrame({ fur = [], hearts = [], sparkles = [], purr, annoyed }, set) {
  const show = (name, mark) => {
    set(name, 'opacity', mark ? mark.shown.toFixed(2) : '0');
    if (mark) set(name, 'transform', place(mark));
  };
  for (let i = 0; i < MOST_FUR; i += 1) {
    show(`fur${i}`, fur[i]);
    if (fur[i]) set(`fur${i}`, 'd', fur[i].ruffled ? RUFFLED : COMBED);
  }
  for (let i = 0; i < MOST_HEARTS; i += 1) show(`heart${i}`, hearts[i]);
  for (let i = 0; i < MOST_SPARKLES; i += 1) show(`sparkle${i}`, sparkles[i]);
  show('purrLeft', purr?.[0]);
  show('purrRight', purr?.[1]);
  show('cross', annoyed);
}
