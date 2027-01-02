// What is behind his window in every theme, and what hangs beside it. Nothing behind him is white,
// so a white cat stands out. He sits in the middle, so what is worth seeing is beside or above him.
const many = (list, draw) => list.map(draw).join('');

/** Two curtains, and their folds in a darker colour. */
const curtains = (colour, fold) => `<path d="M150 0C176 110 168 220 140 320H60C96 210 92 90 80 0ZM670 0C644 110 652 220 680 320H760C724 210 728 90 740 0Z" fill="${colour}"/>
  <path d="M150 0C176 110 168 220 140 320H122C146 220 150 110 128 0ZM670 0C644 110 652 220 680 320H698C674 220 670 110 692 0Z" fill="${fold}"/>`;

/* Bougainvillea: branches that hang down, with leaves and flowers along them. */
const BRANCHES = [[40, 236], [84, 168], [126, 262], [172, 118], [214, 58], [606, 64], [648, 128], [694, 250], [736, 176], [780, 228]];
const FLOWERS = ['#c8356f', '#dd5a8c', '#b02a63', '#e27da4'];
const branch = ([x, long], i) => {
  const count = Math.round(long / 15);
  const along = Array.from({ length: count }, (_, j) => [x + Math.sin((j + i * 2) * 0.9) * 10, (j + 1) * (long / count), i * 3 + j]);
  return `<path d="M${x} 0q12 ${long / 2} 0 ${long}" fill="none" stroke="#6f7f45" stroke-width="3"/>`
    + many(along, ([left, top, n]) => `<ellipse cx="${(left + (n % 2 ? 11 : -11)).toFixed(1)}" cy="${(top - 6).toFixed(1)}" rx="8" ry="4.500" fill="${n % 3 ? '#7f9650' : '#6b8243'}"/>`)
    + many(along, ([left, top, n]) => `<circle cx="${left.toFixed(1)}" cy="${top.toFixed(1)}" r="${8 + (n % 3) * 1.5}" fill="${FLOWERS[n % 4]}"/><circle cx="${left.toFixed(1)}" cy="${top.toFixed(1)}" r="2" fill="#fbe9c0"/>`);
};

/* A lantern of Ramadan, on its chain. */
const lantern = (x, drop, glass) => `<path d="M${x} 0V${drop}" stroke="#8a6a2c" stroke-width="2.500"/><circle cx="${x}" cy="${drop + 44}" r="52" fill="#ffd98a" opacity=".13"/>
  <path d="M${x - 7} ${drop}H${x + 7}L${x + 19} ${drop + 20}H${x - 19}Z" fill="#c8973c"/><path d="M${x - 19} ${drop + 20}H${x + 19}L${x + 13} ${drop + 66}H${x - 13}Z" fill="${glass}"/>
  <path d="M${x} ${drop + 20}V${drop + 66}M${x - 16} ${drop + 43}H${x + 16}" stroke="#c8973c" stroke-width="3"/><path d="M${x - 15} ${drop + 66}H${x + 15}L${x + 9} ${drop + 76}H${x - 9}Z" fill="#c8973c"/>`;

const STARS = [[284, 130], [300, 92], [330, 60], [352, 118], [372, 40], [396, 84], [430, 52], [452, 108], [520, 150], [536, 112], [318, 158], [500, 42]];
const LIGHTS = [[282, 232], [296, 242], [312, 228], [338, 238], [500, 234], [520, 226], [538, 240], [548, 230]];
const boat = (x, y, size, sail) => `<path d="M${x} ${y}l${size} ${-size * 1.9}q${size * 0.35} ${size} ${size * 0.1} ${size * 1.9}Z" fill="${sail}"/><path d="M${x - size * 0.5} ${y + 3}h${size * 2.1}l${-size * 0.4} ${size * 0.34}h${-size * 1.35}Z" fill="#7a4a2e"/>`;

export const VIEWS = {
  garden: {
    wall: '#cfdabf',
    top: '#c2cfb0',
    frame: '#fbf8ec',
    colours: ['#9fcbd6', '#f6e3bd'],
    outside: `<circle cx="488" cy="116" r="30" fill="#fff3cf"/>
    <path d="M276 108q12-16 28-6 12-18 32-4 18-2 18 14h-78ZM500 176q8-12 20-5 10-12 24 0 12 0 12 9h-56Z" fill="#fff" opacity=".85"/>
    <path d="M262 262q60-30 120-8t110-6 66 4v70H262Z" fill="#b9c79a"/>
    <path d="M284 258V214h22v-10h16v54ZM338 258V176q0-4 4-12 4 8 4 12v82ZM500 256V218h20v38ZM528 256V200h18v56Z" fill="#bda886"/>
    <path d="M354 258V232a22 22 0 0 1 44 0v26ZM374 210v-10h3v10Z" fill="#bda886"/>
    <path d="M262 280q80-20 150-6t146-8v54H262Z" fill="#93a866"/>`,
    curtains: curtains('#e7a7a4', '#d68f8f'),
  },
  sea: {
    wall: '#bfdbe1',
    top: '#aecfd6',
    frame: '#f7fbfa',
    colours: ['#6db6cc', '#cfe9e6'],
    outside: `<circle cx="324" cy="98" r="27" fill="#fff0c4"/>
    <path d="M446 92q12-16 28-6 12-18 32-4 18-2 18 14h-78Z" fill="#fff" opacity=".85"/>
    <path d="M466 138q7-7 12 0 5-7 12 0M352 62q6-6 10 0 4-6 10 0" fill="none" stroke="#3e7d90" stroke-width="2.500" stroke-linecap="round"/>
    <rect x="262" y="196" width="296" height="130" fill="#3f9db5"/><rect x="262" y="236" width="296" height="90" fill="#338ca5"/>
    <path d="M262 198h34v-16h20v-12h12v12h20v16h20v4H262Z" fill="#c9b08a"/><path d="M319 170l3-10 3 10Z" fill="#c9b08a"/>
    ${boat(506, 226, 27, '#fdf3dc')}${boat(284, 246, 15, '#f4c9a8')}
    <path d="M276 272h30M322 262h22M468 266h26M520 276h28M288 300h40M486 300h34" stroke="#a6dbe2" stroke-width="3" stroke-linecap="round"/>`,
    curtains: `${curtains('#eef4f2', '#d6e5e6')}<path d="M104 0C121 100 118 220 92 320H78C108 212 106 92 92 0ZM716 0C699 100 702 220 728 320H742C712 212 714 92 728 0Z" fill="#4f9fb3"/>`,
  },
  bloom: {
    wall: '#efcdd8',
    top: '#e6bccb',
    frame: '#fff7f3',
    colours: ['#a9cfe0', '#fbdcd6'],
    outside: `<circle cx="490" cy="104" r="26" fill="#fff1cc"/>
    <path d="M278 120q12-16 28-6 12-18 32-4 18-2 18 14h-78Z" fill="#fff" opacity=".8"/>
    <path d="M262 320V204h48v-18h40v40h34v94ZM476 320V214h36v-26h46v132Z" fill="#e3b39a"/>
    <path d="M262 204h48v8h-48ZM310 186h40v8h-40ZM512 188h46v8h-46ZM476 214h36v8h-36Z" fill="#cf977c"/>
    <path d="M276 232a8 8 0 0 1 16 0v22h-16ZM322 212a8 8 0 0 1 16 0v22h-16ZM526 216a9 9 0 0 1 18 0v24h-18Z" fill="#8a6070"/>
    <path d="M262 290q70-22 150-8t146-8v50H262Z" fill="#9aae72"/>`,
    curtains: many(BRANCHES, branch),
  },
  sunset: {
    wall: '#ecc59c',
    top: '#dfb387',
    frame: '#fff3e0',
    colours: ['#7f5a86', '#e8805a', '#ffd08a'],
    outside: `<circle cx="474" cy="196" r="42" fill="#fff0b8" opacity=".35"/><circle cx="474" cy="196" r="30" fill="#ffedb5"/>
    <path d="M280 92h60M300 104h72M478 84h48M456 96h40" stroke="#f7b692" stroke-width="5" stroke-linecap="round" opacity=".8"/>
    <path d="M254 270L322 158L390 270Z" fill="#b5653c"/><path d="M322 158L390 270H346Z" fill="#8f4a2c"/>
    <path d="M484 270L526 200L568 270Z" fill="#a95b37"/><path d="M526 200L568 270H542Z" fill="#874528"/>
    <path d="M262 262q80-14 160 0t136-4v66H262Z" fill="#d98e52"/><path d="M262 290q90-20 170-6t126-10v50H262Z" fill="#c2733f"/>
    <path d="M540 262q-3-22 3-40" fill="none" stroke="#5c2f1e" stroke-width="4"/><path d="M543 222q-14-8-22 4M543 222q-8-14-20-10M543 222q2-14 14-14M543 222q12-6 18 6" fill="none" stroke="#5c2f1e" stroke-width="4" stroke-linecap="round"/>`,
    curtains: `${curtains('#b5482a', '#933619')}<path d="M90 60q40 10 76-2M92 110q40 10 79-2M730 60q-40 10-76-2M728 110q-40 10-79-2" fill="none" stroke="#f0bd6a" stroke-width="6"/>`,
  },
  paper: {
    wall: '#e3e3de',
    top: '#d8d8d2',
    frame: '#fbfbf8',
    colours: ['#b9c2c5', '#d3d7d6'],
    outside: '<path d="M262 276q70-18 150-6t146-8v60H262Z" fill="#bfc4bf"/>',
    curtains: '<path transform="translate(-76)" d="M700 320V262H752V320M712 262q-22-44-6-78M726 262V160M740 262q24-36 10-66M706 210q-18-4-22-22M750 220q18-6 20-24M726 196q-14-8-14-24M726 184q14-6 16-20" fill="none" stroke="#8b8b85" stroke-width="3.500" stroke-linecap="round" stroke-linejoin="round"/>',
  },
  night: {
    wall: '#232d52',
    top: '#1b2444',
    frame: '#52618f',
    colours: ['#0d1430', '#2c376a', '#6a6390'],
    outside: `${many(STARS, ([x, y], i) => `<circle cx="${x}" cy="${y}" r="${1.3 + (i % 3) * 0.6}" fill="#f6ecc9"/>`)}
    <path d="M500 84a29 29 0 1 0 22 46 25 25 0 0 1-22-46Z" fill="#f6ecc9"/>
    <path d="M262 252V226h26v-10h18v22h22v-14h22v28ZM486 252V230h22v-14h24v10h26v26ZM356 252l4-74h-4q7-16 14 0h-4l4 74Z" fill="#161d3b"/>
    ${many(LIGHTS, ([x, y]) => `<rect x="${x}" y="${y}" width="4" height="6" fill="#f4c76a"/>`)}
    <rect x="262" y="252" width="296" height="70" fill="#27346a"/>${boat(508, 276, 22, '#c9cbe2')}
    <path d="M276 268h36M300 284h46M476 292h40M284 304h28M524 306h26" stroke="#6f7fb8" stroke-width="2.500" stroke-linecap="round"/>`,
    curtains: `${curtains('#3b3567', '#2d2851')}${lantern(204, 40, '#e9a63c')}${lantern(618, 74, '#d9634f')}`,
  },
};
