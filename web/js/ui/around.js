// What can be around him as a reward: a room behind him and a thing beside him.
// Plain pictures in soft colours, so he stays the one you look at.

import { drawWindow } from './art.js';

const times = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('');
const rect = (x, y, width, height, fill, more = '') => `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" ${more}/>`;
const BOOKS = ['#8a5a3c', '#55621f', '#3f8790', '#c98f5a', '#b5716a', '#4d6fa8', '#e0b04c'];

/** A row of books standing on a shelf at this height, every one a little different. */
function bookRow(from, to, bottom, seed) {
  let drawn = '';
  for (let x = from, i = seed; x < to - 10; i += 1) {
    const width = 9 + ((i * 7) % 8);
    const height = 34 + ((i * 11) % 15);
    if (i % 9 !== 8) drawn += rect(x, bottom - height, width, height, BOOKS[(i * 5) % BOOKS.length], 'rx="1.5"');
    x += width + 1.5;
  }
  return drawn;
}
const shelf = (x, width, seed) => rect(x, 14, width, 226, '#a9825a') + rect(x + 7, 21, width - 14, 219, '#8a6742')
  + [78, 138, 198].map((y, i) => bookRow(x + 11, x + width - 10, y, seed + i * 5) + rect(x + 4, y, width - 8, 7, '#b98f64')).join('');

const STARS = [[40, 40], [92, 22], [150, 62], [236, 30], [262, 84], [300, 18], [352, 46], [470, 26], [516, 66], [640, 24], [690, 70], [760, 36]];
const WINDOWS = [[228, 176], [240, 190], [254, 172], [536, 184], [548, 170], [562, 190], [600, 178], [40, 180], [66, 170], [700, 182], [742, 172], [780, 188]];
const bulb = (x, drop) => `<path d="M${x} 0V${drop}" stroke="#5f4a3a" stroke-width="2.5"/><circle cx="${x}" cy="${drop + 20}" r="26" fill="#ffe3a0" opacity="0.35"/><path d="M${x - 16} ${drop + 12}Q${x - 14} ${drop - 4} ${x} ${drop - 4}T${x + 16} ${drop + 12}Z" fill="#55621f"/><circle cx="${x}" cy="${drop + 15}" r="7" fill="#fff0c4"/>`;
const cup = (x, y, fill) => `<path d="M${x} ${y - 16}H${x + 20}V${y - 7}Q${x + 20} ${y} ${x + 12} ${y}H${x + 8}Q${x} ${y} ${x} ${y - 7}Z" fill="${fill}"/><path d="M${x + 20} ${y - 13}Q${x + 28} ${y - 12} ${x + 20} ${y - 5}" fill="none" stroke="${fill}" stroke-width="3"/>`;

const ROOMS = {
  study: rect(0, 0, 820, 240, '#e6d8bc') + times(21, (i) => rect(i * 40, 0, 1.5, 240, '#dbcaa8'))
    + shelf(28, 256, 1) + shelf(536, 256, 4)
    + '<circle cx="312" cy="58" r="19" fill="#fffaf0" stroke="#a9825a" stroke-width="5"/><path d="M312 47V58L320 63" fill="none" stroke="#5f4a3a" stroke-width="3" stroke-linecap="round"/>',
  balcony: rect(0, 0, 820, 240, '#2f3a5c') + rect(0, 110, 820, 130, '#46527a') + rect(0, 160, 820, 80, '#6d6f93')
    + STARS.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1.3 + (i % 3) * 0.5}" fill="#f3e9c8"/>`).join('')
    + '<circle cx="566" cy="48" r="23" fill="#f6ecc9"/><circle cx="576" cy="42" r="20" fill="#2f3a5c"/>'
    // The city: houses, a mosque and the Cairo Tower.
    + '<path d="M0 206V168H34V158H84V176H112V150H150V172H178V186H220V166H270V182H300V206ZM520 206V176H560V160H584V180H622V170H668V186H690V160H728V176H764V164H820V206Z" fill="#232b47"/>'
    + '<path d="M268 206V160Q268 138 292 134Q316 138 316 160V206ZM292 134V122M246 206V108H258V206ZM243 108H261L252 84Z" fill="#1d2440" stroke="#1d2440" stroke-width="2"/>'
    + '<path d="M512 206L516 104H524L528 206ZM508 104Q520 84 532 104ZM519 92H521V62H519Z" fill="#1d2440"/>'
    + WINDOWS.map(([x, y]) => rect(x, y, 5, 7, '#f0c766')).join('')
    + rect(0, 204, 820, 36, '#39446b') + '<path d="M230 214H300M330 222H420M500 214H590M60 218H150M660 220H760" stroke="#7f88b0" stroke-width="2.5" stroke-linecap="round"/>'
    + rect(0, 196, 820, 7, '#b9a58c') + times(42, (i) => rect(i * 20 + 4, 203, 4, 37, '#a08c74')),
  cafe: rect(0, 0, 820, 240, '#d9b896') + rect(0, 170, 820, 70, '#a8774f') + rect(0, 166, 820, 6, '#8a5f3e')
    + times(28, (i) => rect(i * 30, 172, 2, 68, '#946642'))
    + '<path d="M206 34H298V142H206Z" fill="#33403a" stroke="#8a5f3e" stroke-width="6"/><path d="M222 56H280M222 74H266M222 92H276M222 110H258" stroke="#e6ecdc" stroke-width="3.5" stroke-linecap="round"/>'
    + rect(524, 88, 150, 7, '#8a5f3e') + rect(524, 142, 150, 7, '#8a5f3e')
    + [['#fffaf0', 534], ['#3f8790', 570], ['#c2444c', 606], ['#fffaf0', 642]].map(([fill, x]) => cup(x, 88, fill)).join('')
    + [['#e0b04c', 534], ['#fffaf0', 570], ['#55621f', 606], ['#e0b04c', 642]].map(([fill, x]) => cup(x, 142, fill)).join('')
    + '<path d="M40 30H160V142H40Z" fill="#cfe0e0" stroke="#8a5f3e" stroke-width="6"/><path d="M100 30V142M40 86H160" stroke="#8a5f3e" stroke-width="5"/>'
    + bulb(180, 20) + bulb(336, 8) + bulb(490, 12) + bulb(730, 24),
};

const PROPS = {
  // Egyptian tea: in a glass, with mint.
  tea: '<ellipse cx="40" cy="85" rx="32" ry="5" fill="#fffaf0" stroke="#8d8177" stroke-width="2"/>'
    + '<path d="M22 36H58L54 82Q40 87 26 82Z" fill="#f4f8f6" stroke="#8d8177" stroke-width="2"/><path d="M24 46H56L53 80Q40 84 27 80Z" fill="#a8442a"/><path d="M29 50L31 76" stroke="#d98a5c" stroke-width="3" stroke-linecap="round"/>'
    + '<path d="M48 46C46 34 52 26 62 24C64 34 60 42 48 46Z" fill="#6f9a4a" stroke="#4d7030" stroke-width="1.5"/><path d="M46 46C40 38 40 30 46 22C52 30 52 38 46 46Z" fill="#82ad59" stroke="#4d7030" stroke-width="1.5"/>',
  cactus: '<path d="M30 62V30Q30 16 40 16T50 30V62Z" fill="#6f9a5a" stroke="#4d7040" stroke-width="2"/><path d="M30 48H24Q16 48 16 40V34Q16 29 20 29T24 34V39H30M50 42H56V30Q56 25 60 25T64 30V42Q64 51 56 51H50" fill="#6f9a5a" stroke="#4d7040" stroke-width="2"/>'
    + '<path d="M36 26V32M44 30V36M37 42V48M44 48V54" stroke="#dfe9cf" stroke-width="2" stroke-linecap="round"/><path d="M40 17C34 15 33 9 37 7C39 9 41 9 43 7C47 9 46 15 40 17Z" fill="#e8929b"/>'
    + '<path d="M20 60H60V68H57L53 89H27L23 68H20Z" fill="#c9774f" stroke="#94522f" stroke-width="2"/>',
  books: '<rect x="8" y="74" width="64" height="15" rx="2.500" fill="#3f8790" stroke="#2c646c" stroke-width="2"/><rect x="14" y="60" width="54" height="14" rx="2.500" fill="#c98f5a" stroke="#8a5a3c" stroke-width="2"/><rect x="10" y="47" width="52" height="13" rx="2.500" fill="#b5535c" stroke="#7e2830" stroke-width="2"/>'
    + '<path d="M18 78V85M22 78V85M58 64V70M20 51V56" stroke="#fffaf0" stroke-width="2.500"/><path d="M44 47V38L48 41L52 38V47" fill="#e0b04c"/>',
  lamp: '<path d="M34 50L64 34L78 78H26Z" fill="#ffe9a8" opacity="0.45"/><path d="M14 84V52L38 26" fill="none" stroke="#55621f" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="14" cy="52" r="4.500" fill="#3b451a"/>'
    + '<path d="M31 46L37 22Q46 14 55 20L66 33Z" fill="#6c7b2c" stroke="#3b451a" stroke-width="2"/><ellipse cx="18" cy="86" rx="17" ry="4" fill="#55621f"/>',
};

const picture = (viewBox, content, fit) => {
  const box = document.createElement('div');
  box.innerHTML = `<svg viewBox="${viewBox}" preserveAspectRatio="${fit}" aria-hidden="true">${content}</svg>`;
  return box.firstElementChild;
};
/** small shows only the most telling part, for a button. */
export const drawRoom = (name, small = false) => picture(small ? '150 0 240 240' : '0 0 820 240', ROOMS[name], 'xMidYMax slice');
export const drawProp = (name) => picture('0 0 80 90', PROPS[name], 'xMidYMax meet');

/** Puts them on the page: wall is what is behind him, and the prop goes beside him in his seat. */
export function createAround({ wall, seat }) {
  const prop = document.createElement('div');
  prop.className = 'prop';
  seat.append(prop);
  const shown = {};
  const show = (kind, name, draw) => {
    if (shown[kind] === name) return;
    shown[kind] = name;
    draw(name);
  };
  return {
    show(rewards) {
      show('room', rewards.room, (name) => {
        if (name === 'none') wall.innerHTML = drawWindow();
        else wall.replaceChildren(drawRoom(name));
      });
      show('prop', rewards.prop, (name) => {
        prop.hidden = name === 'none';
        prop.replaceChildren(...(name === 'none' ? [] : [drawProp(name)]));
      });
    },
  };
}
