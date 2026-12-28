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
export function fishTimer(time = '25:00') {
  return resize(40, 696, `<g data-part="timer">
    <path class="fish" d="M30 -2L52 -20Q57 -22 57 -16L54 0L57 18Q57 24 52 21L30 6Z"/>
    <path class="fish" d="M-46 2C-38 -20 -16 -27 4 -25C24 -23 36 -10 38 2C36 15 24 25 4 26C-16 27 -38 22 -46 2Z"/>
    <path class="fish-fin" d="M-8 -25Q2 -38 14 -36Q12 -30 14 -23Z"/>
    <circle class="fish-eye" cx="-34" cy="-2" r="2.800"/>
    <rect class="screen" x="-27" y="-12" width="55" height="25" rx="6"/>
    <text class="digits" x="0.500" y="6.500" text-anchor="middle">${time}</text>
  </g>`);
}

export const windowEdge = (y) => `<g data-part="window">
  <path class="window" d="M-58 ${y + 18}Q-58 ${y} -40 ${y}H640Q658 ${y} 658 ${y + 18}V743H-58Z"/>
  <path class="window-bar" d="M-58 ${y + 44}V${y + 18}Q-58 ${y} -40 ${y}H640Q658 ${y} 658 ${y + 18}V${y + 44}Z"/>
</g>`;

/** The corner of a distracting window, with the close button Tom goes for. */
export const distraction = () => `<g data-part="distraction">
  <path class="window" d="M400 76H658V290H418Q400 290 400 272Z"/>
  <path class="window-bar" d="M400 76H658V134H400Z"/>
  <circle class="close" cx="622" cy="105" r="19"/><path class="close-x" d="M615 98L629 112M629 98L615 112"/>
</g>`;

export const tap = () => `<g data-part="tap" transform="translate(-30 90) scale(1.45)">
  <path class="tap" d="M-20 118H14Q58 118 58 158V172H34V160Q34 142 16 142H-20Z"/>
  <path class="tap" d="M4 118V104H-10Q-14 104 -14 99T-10 94H30Q34 94 34 99T30 104H16V118Z"/>
  <path class="water" d="M46 184C52 194 55 199 55 204A9 9 0 0 1 37 204C37 199 40 194 46 184Z"/>
  <path class="water" d="M46 262C51 270 53 274 53 278A7 7 0 0 1 39 278C39 274 41 270 46 262Z"/>
  <ellipse class="water" cx="46" cy="424" rx="42" ry="8"/>
</g>`;

const HEART = 'M0 9C-14 0 -14 -12 -6 -13C-2 -13 0 -10 0 -7C0 -10 2 -13 6 -13C14 -12 14 0 0 9Z';
export const hearts = () => [[492, 190, 2.2, 12], [544, 130, 1.5, -10], [476, 116, 1.2, 6]]
  .map(([x, y, scale, tilt]) => `<path class="heart" transform="translate(${x} ${y}) rotate(${tilt}) scale(${scale})" d="${HEART}"/>`)
  .join('');
