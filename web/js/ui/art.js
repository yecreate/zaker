// The pictures around Tom: his window, and the desk at night for signing in.
import { VIEWS } from './views.js';

const stars = [[30, 40], [70, 96], [120, 30], [166, 78], [214, 26], [246, 120], [352, 150], [372, 36], [22, 170], [316, 190], [190, 160], [96, 196]];
const lit = [[36, 338], [52, 350], [94, 330], [108, 346], [212, 340], [228, 326], [318, 344], [334, 330], [366, 348]];

let drawn = 0;
/**
 * The window that everyone has, from level 1, with the view of a theme. setTheme() draws it again.
 * Every copy has its own names inside, because a browser looks them up in the whole page.
 */
export function drawWindow(theme = document.documentElement.dataset.theme) {
  drawn += 1;
  const [sky, arch] = [`sky${drawn}`, `arch${drawn}`];
  const { wall, top, frame, colours, outside, curtains } = VIEWS[theme] ?? VIEWS.garden;
  return `<svg viewBox="0 0 820 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true" data-window>
  <defs><linearGradient id="${sky}" x2="0" y2="1">${colours.map((colour, i) => `<stop offset="${i / (colours.length - 1)}" stop-color="${colour}"/>`).join('')}</linearGradient>
  <clipPath id="${arch}"><path d="M262 320V168A148 148 0 0 1 558 168V320Z"/></clipPath></defs>
  <rect width="820" height="320" fill="${wall}"/>
  <path d="M0 0H820V16H0Z" fill="${top}"/>
  <path d="M246 320V168A164 164 0 0 1 574 168V320Z" fill="${frame}"/>
  <g clip-path="url(#${arch})"><rect x="262" y="20" width="296" height="300" fill="url(#${sky})"/>
    ${outside}</g>
  <path d="M410 22V320M262 168H558" stroke="${frame}" stroke-width="9"/>
  ${curtains}
</svg>`;
}

/** Night over the Nile, and a desk where the laptop and the phone show the same time. */
export const DESK = `<svg viewBox="0 0 400 560" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
  <defs><linearGradient id="night" x2="0" y2="1"><stop stop-color="#1f2a4d"/><stop offset=".62" stop-color="#5a5b86"/><stop offset=".78" stop-color="#d79a86"/></linearGradient></defs>
  <rect width="400" height="560" fill="url(#night)"/>
  ${stars.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1.2 + (i % 3) * 0.5}" fill="#f6ecc9"/>`).join('')}
  <circle cx="306" cy="84" r="30" fill="#f6ecc9"/><circle cx="319" cy="76" r="26" fill="#2a3457"/>
  <path d="M0 400V330H26V318H70V352H84V322H122V362H148V400ZM196 400V330H242V318H262V400ZM306 400V334H352V320H380V344H400V400Z" fill="#2b2f52"/>
  <path d="M140 400V340a26 26 0 0 1 52 0V400ZM164 314V300h4v14ZM126 400V276q0-4 5-18 5 14 5 18V400ZM276 400L281 258H291L296 400ZM272 258q14-26 28 0ZM284 238V206h4v32Z" fill="#20243f"/>
  ${lit.map(([x, y]) => `<path d="M${x} ${y}h5v8h-5Z" fill="#f4c76a"/>`).join('')}
  <rect y="384" width="400" height="70" fill="#4b5482"/><path d="M40 398H120M170 410H290M300 396H372M10 420H80M240 424H350" stroke="#98a0c8" stroke-width="3" stroke-linecap="round"/>
  <rect y="446" width="400" height="114" fill="#b67b4e"/><rect y="446" width="400" height="9" fill="#d79b68"/><path d="M0 500H400M90 455V500M300 455V500M190 500V560" stroke="#9c653c" stroke-width="2"/>
  <path d="M22 396q0-8 8-8H134q8 0 8 8v68H22Z" fill="#2f3526"/><rect x="29" y="395" width="106" height="62" rx="3" fill="#f7f9f3"/><path d="M10 464H154l-6 11H16Z" fill="#8d9781"/><path d="M10 464H154v4H10Z" fill="#c6cebb"/>
  <text x="82" y="431" text-anchor="middle" class="screen-time" font-size="25">25:00</text><rect x="52" y="441" width="60" height="6" rx="3" fill="#55621f"/>
  <rect x="322" y="384" width="56" height="94" rx="10" fill="#2f3526"/><rect x="327" y="390" width="46" height="82" rx="6" fill="#f7f9f3"/>
  <text x="350" y="429" text-anchor="middle" class="screen-time" font-size="15">25:00</text><rect x="335" y="440" width="30" height="5" rx="2.500" fill="#55621f"/>
</svg>`;

const line = (d, more = '') => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/>${more}</svg>`;
export const ICONS = {
  focus: line('M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM12 9v4l2.500 2M9.500 2h5'),
  friends: line('M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 4.500a3.300 3.300 0 0 1 0 6.200M18 14.500c2 .7 3.200 2.500 3.500 5.500'),
  cat: line('M5 20c-1.500-2-2-4-2-7L4 4l5 4h6l5-4 1 9c0 3-.5 5-2 7-2 1.500-4.500 2-7 2s-5-.5-7-2ZM9 13v1M15 13v1M11 17h2'),
  progress: line('M4 20V12M10 20V5M16 20v-6M22 20H2'),
  themes: line('M12 3a9 9 0 1 0 0 18c1.500 0 2-1 1.700-2.200-.5-1.800.5-2.800 2.300-2.800h2c2 0 3-1.500 3-3.500C21 7 17 3 12 3ZM7.500 12v.1M9.500 8v.1M14 7.500v.1M17.500 10.500v.1'),
  motion: line('M10 4l1.800 5.200L17 11l-5.200 1.800L10 18l-1.800-5.200L3 11l5.200-1.800ZM18.500 3v4M16.500 5h4M19 16v4M17 18h4'),
  settings: line('M4 7h9M19 7h1M4 17h1M11 17h9M16 4.500v5M8 14.500v5'),
  devices: line('M3 5h13v9H3ZM1.500 18H13M17 9h5v11h-5Z'),
  language: line('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM3 12h18M12 3c3 3 3.500 6 3.500 9s-.5 6-3.500 9c-3-3-3.500-6-3.500-9S9 6 12 3Z'),
  help: line('M4 5h16v11h-8l-4 4v-4H4ZM12 8v3M12 13.500v.1'),
  out: line('M14 4H5v16h9M10 12h11M18 9l3 3-3 3'),
  sound: line('M4 9v6h4l5 4V5L8 9ZM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11'),
  shield: line('M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6ZM8.500 12l2.500 2.500 4.500-5'),
  phone: line('M7 2.500h10v19H7ZM11 18.500h2'),
  laptop: line('M4 5h16v11H4ZM2 19.500h20'),
  tablet: line('M4 3h16v18H4ZM11 18h2'),
  close: line('M6 6l12 12M18 6L6 18'),
  next: line('M9 5l7 7-7 7'),
  down: line('M6 9l6 6 6-6'),
  flame: line('M12 21c-4 0-6.500-2.700-6.500-6.300 0-3.400 2.300-5 3.500-8 2 1 2.800 2.500 3 4 1-1 1.500-3.500.5-7.200 4 2 6 6.300 6 10.700 0 4-2.500 6.800-6.500 6.800Z'),
  book: line('M12 6c-2-1.500-5-2-9-2v14c4 0 7 .5 9 2 2-1.500 5-2 9-2V4c-4 0-7 .5-9 2ZM12 6v14'),
  copy: line('M9 9h11v11H9ZM15 9V4H4v11h5'),
  file: line('M6 3h8l5 5v13H6ZM14 3v5h5M9 13h7M9 17h5'),
  bell: line('M6 16V11a6 6 0 0 1 12 0v5l2 2H4ZM10 21h4'),
  link: line('M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.700-5.700l-1.500 1.500M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.700 5.700l1.500-1.500'),
  send: line('M4 12L20 4l-5 16-3.500-6.500ZM11.500 13.500L20 4'),
  clip: line('M19 11l-7.500 7.500a4.500 4.500 0 0 1-6.400-6.400L13 4.200a3 3 0 0 1 4.300 4.300l-7.700 7.600a1.500 1.500 0 0 1-2.100-2.100L14 7.500'),
  move: line('M3 5h9v9H3ZM5 18h5M14 9h7M18 6l3 3-3 3M14 15h7v5h-7Z'),
  lock: line('M6 11h12v9H6ZM8.500 11V8a3.500 3.500 0 0 1 7 0v3'),
};
export const GOOGLE = `<svg viewBox="0 0 18 18" width="20" height="20" aria-hidden="true"><path fill="#4285F4" d="M17.640 9.200c0-.637-.057-1.251-.164-1.840H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"/><path fill="#34A853" d="M9 18c2.430 0 4.467-.806 5.956-2.180l-2.908-2.259c-.806.540-1.837.860-3.048.860-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z"/><path fill="#FBBC05" d="M3.964 10.710A5.410 5.410 0 0 1 3.682 9c0-.593.102-1.170.282-1.710V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z"/><path fill="#EA4335" d="M9 3.580c1.321 0 2.508.454 3.440 1.345l2.582-2.580C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 7.290C4.672 5.163 6.656 3.580 9 3.580z"/></svg>`;

/** A paw print, for rounds and achievements. */
export const PAW = '<ellipse cx="12" cy="16" rx="5.500" ry="4.500"/><circle cx="5" cy="10.500" r="2.200"/><circle cx="9.500" cy="6.500" r="2.300"/><circle cx="14.500" cy="6.500" r="2.300"/><circle cx="19" cy="10.500" r="2.200"/>';
