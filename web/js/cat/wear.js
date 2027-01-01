// What he can wear. Each has a part on his head, on his chest, at the back of his
// neck, and one that can be seen while he lies down.
import { mix, ramp } from './shapes.js';
import { slide } from './turn.js';

const { cos, max, PI, abs, sin } = Math;
const NOTHING = { head: '', chest: '', hanging: '', nape: '', lying: '' };

const CUP = '<ellipse class="cloth-band" cx="0" cy="0" rx="27" ry="46"/><ellipse class="cloth-dark" cx="0" cy="0" rx="13" ry="29"/>';
const ARC = 'M126 250C120 78 480 78 474 250';

/** A band around his neck, with something hanging from it. */
const BAND = {
  ...NOTHING,
  chest: '<path class="cloth" d="M205 312Q300 366 395 312L399 332Q300 390 201 332Z"/>',
  nape: '<path class="cloth" d="M195 316Q300 350 405 316L403 338Q300 372 197 338Z"/>',
  lying: '<path class="cloth" d="M282 532C314 566 328 620 322 696L342 696C350 620 334 556 300 520Z"/>',
};
const LENS = '<circle class="glass" r="45"/>';

const WEAR = {
  none: NOTHING,
  collar: {
    ...BAND,
    hanging: '<circle class="bell" cx="300" cy="374" r="15"/><path class="bell-slot" d="M293 378H307"/>',
  },
  scarf: {
    ...NOTHING,
    chest: '<path class="cloth" d="M198 312Q300 366 402 312C410 324 412 342 406 354Q300 416 194 354C188 342 190 324 198 312Z"/><path class="cloth-line" d="M226 366Q230 352 226 334M374 366Q370 352 374 334"/>',
    hanging: '<path class="cloth" d="M314 372L356 366C368 402 372 436 370 474L324 480C328 444 324 408 314 372Z"/><path class="cloth-line" d="M327 452Q348 454 370 447M325 464Q348 466 370 459"/>'
      + '<path class="cloth" d="M308 366C318 358 346 356 356 362C362 372 360 386 352 392C338 398 320 396 312 390C304 382 304 372 308 366Z"/>',
    nape: '<path class="cloth" d="M190 312Q300 350 410 312C416 324 416 340 410 350Q300 392 190 350C184 340 184 324 190 312Z"/><path class="cloth-line" d="M236 370Q240 352 236 332M364 370Q360 352 364 332"/>',
    lying: '<path class="cloth" d="M262 522C306 556 322 620 312 702L356 704C370 620 350 544 298 504Z"/><path class="cloth-line" d="M324 590Q344 586 356 578M328 640Q348 638 362 632"/>',
  },
  headphones: {
    ...NOTHING,
    head: `<g data-part="arc"><path class="arc-edge" d="${ARC}"/><path class="arc" d="${ARC}"/></g>`
      + `<g data-part="cupLeft">${CUP}</g><g data-part="cupRight">${CUP}</g>`,
  },
  beanie: {
    ...NOTHING,
    head: '<path class="cloth" d="M160 182C164 108 220 74 300 74C380 74 436 108 440 182C400 164 350 158 300 158C250 158 200 164 160 182Z"/>'
      + '<path class="cloth-band" d="M152 196C150 176 156 168 168 164C250 142 350 142 432 164C444 168 450 176 448 196C350 172 250 172 152 196Z"/>',
  },
  // From here on they are rewards, see core/rewards.js.
  bowtie: {
    ...BAND,
    hanging: '<path class="cloth" d="M294 362C272 338 244 332 232 342C226 360 228 382 236 396C252 402 276 392 294 374Z"/>'
      + '<path class="cloth" d="M306 362C328 338 356 332 368 342C374 360 372 382 364 396C348 402 324 392 306 374Z"/>'
      + '<path class="cloth-line" d="M250 360Q266 362 278 367M250 380Q266 378 278 372M350 360Q334 362 322 367M350 380Q334 378 322 372"/>'
      + '<rect class="cloth" x="286" y="352" width="28" height="32" rx="9"/>',
  },
  glasses: {
    ...NOTHING,
    head: `<g data-part="bridge"><path class="frame" d="M281 244Q300 232 319 244"/></g>
      <g data-part="lensLeft"><g transform="translate(238 250)"><path class="frame" d="M-44 -6L-92 -14"/>${LENS}</g></g>
      <g data-part="lensRight"><g transform="translate(362 250)"><path class="frame" d="M44 -6L92 -14"/>${LENS}</g></g>`,
  },
  tarboosh: {
    ...NOTHING,
    head: '<path class="cloth-band" d="M206 156L226 66C262 54 338 54 374 66L394 156C340 138 260 138 206 156Z"/>'
      + '<path class="cloth-line" d="M226 67C262 80 338 80 374 67"/>'
      + '<path class="tassel" d="M300 66C340 62 378 70 390 92V122"/><path class="tassel-end" d="M382 118H398L402 156H378Z"/>',
  },
  graduate: {
    ...NOTHING,
    head: '<path class="cloth-band" d="M196 166L204 104H396L404 166C340 146 260 146 196 166Z"/>'
      + '<path class="cloth-band" d="M300 50L462 92L300 132L138 92Z"/>'
      + '<path class="tassel" d="M300 90L416 104V138"/><path class="tassel-end" d="M408 134H424L428 174H404Z"/>',
  },
  crown: {
    ...NOTHING,
    head: '<path class="cloth-band" d="M198 164L182 84L238 118L300 58L362 118L418 84L402 164C340 144 260 144 198 164Z"/>'
      + '<path class="cloth-line" d="M206 146C264 128 336 128 394 146"/>'
      + '<circle class="cloth-band" cx="182" cy="80" r="11"/><circle class="cloth-band" cx="300" cy="54" r="12"/><circle class="cloth-band" cx="418" cy="80" r="11"/>'
      + '<circle class="jewel" cx="300" cy="112" r="10"/>',
  },
};
export const wear = ({ accessory }) => WEAR[accessory];

/** Glasses sit on his face, so they slide around with his eyes and can't be seen from behind. */
function glassesFrame({ yaw, headTurn }, set) {
  for (const [name, x, out] of [['lensLeft', 238, 176], ['lensRight', 362, 176], ['bridge', 300, 186]]) {
    const { transform, shown } = slide(x, out, (yaw * PI) / 180 - headTurn * PI);
    set(name, 'transform', transform);
    set(name, 'opacity', headTurn > 0.001 ? shown : '1');
  }
}

/** Headphones go around with his head: one side disappears behind it, the other passes in front. */
export function wearFrame(look, state, set) {
  if (look.accessory === 'glasses') glassesFrame(state, set);
  if (look.accessory !== 'headphones') return;
  const { yaw, headTurn } = state;
  const angle = headTurn * PI;
  const small = (yaw * PI) / 180;
  const reach = look.face === 'slim' ? 166 : 174;
  const across = cos(angle);
  set('arc', 'transform', `translate(300 0) scale(${(Math.sign(across || 1) * max(0.1, abs(across)) * (reach / 174)).toFixed(4)} 1) translate(-300 0)`);
  for (const [name, side] of [['cupLeft', -1], ['cupRight', 1]]) {
    // How far it is turned towards us: 0 at the edge of his head, 1 right in front of us.
    const facing = side * sin(angle) - side * sin(small);
    const x = 300 + side * reach * cos(angle);
    set(name, 'transform', `translate(${x.toFixed(2)} 262) scale(${mix(0.8, 1.55, max(0, facing)).toFixed(3)} 1)`);
    set(name, 'opacity', (1 - ramp(-facing, 0.25, 0.5)).toFixed(2));
  }
}
