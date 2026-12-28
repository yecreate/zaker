// His markings. Every shape is drawn by hand for one place on him: his face, the
// back of his head, his front, his back, and lying down. Legs and tails get bands
// instead, which bend along with them.

import { reshape } from './build.js';
import { wholePoints } from './shapes.js';

const { max, min } = Math;
const mirrored = (d) => reshape(d, ([x, y]) => [600 - x, y]);
const both = (list) => [...list, ...list.map(([colour, d]) => [colour, d, true])];

/* ---------- Markings ----------
 * face and crown are on the grid of his head, the rest on that of his body. Shapes
 * at an edge go far past it, and front and back are equally high there, because they
 * meet at his side when he turns (his left side is on our right in front, left behind).
 * over lies on top of his shoulders and front legs, so it stays inside his outline.
 * Bands on legs are measured from the paw up, and on tails from 0 to 1.
 * behind: which colour is behind each eye and his mouth. */

const NOTHING = { face: [], crown: [], nape: [], front: [], over: [], back: [], lying: [], legs: [[], []], tail: [], ears: ['fur', 'fur'], eyes: ['fur', 'fur'], muzzle: 'fur' };

const TABBY = {
  ...NOTHING,
  noForehead: true,
  chest: 'pale',
  muzzle: 'pale',
  face: [
    ['pale', 'M300 292C322 292 338 302 348 318C376 322 396 344 392 372C388 402 342 420 300 420C258 420 212 402 208 372C204 344 224 322 252 318C262 302 278 292 300 292Z'],
    ['second', 'M289 110H311Q310 170 300 204Q290 170 289 110Z'],
    ...both([
      ['second', 'M240 110H266Q268 168 278 206Q250 178 240 110Z'],
      ['second', 'M178 110H214Q222 160 244 194Q200 176 178 110Z'],
      ['second', 'M40 236H130Q176 246 192 282Q164 273 130 272H40Z'],
      ['second', 'M40 312H130Q168 312 184 330Q168 343 132 344H40Z'],
    ]),
  ],
  crown: [
    ['second', 'M286 110H314Q314 210 300 262Q286 210 286 110Z'],
    ...both([
      ['second', 'M232 110H260Q260 190 272 236Q238 196 232 110Z'],
      ['second', 'M168 110H204Q206 176 230 218Q180 186 168 110Z'],
      ['second', 'M40 236H130Q184 241 214 268Q180 273 130 272H40Z'],
      ['second', 'M40 312H130Q150 314 160 328Q150 343 132 344H40Z'],
    ]),
  ],
  nape: [
    ['second', 'M291 262H309V394H291Z'],
    ...both([['second', 'M196 356Q240 352 268 370Q232 380 188 374Z']]),
  ],
  front: both([
    ['second', 'M60 392H188Q222 394 238 405Q222 417 184 418H60Z'],
    ['second', 'M60 453H174Q208 455 222 464Q208 478 168 480H60Z'],
    ['second', 'M60 514H160Q200 515 214 525Q200 540 154 541H60Z'],
    ['second', 'M60 581H150Q182 582 196 593Q182 608 148 609H60Z'],
    ['second', 'M60 632H148Q188 632 202 643Q188 655 150 656H60Z'],
  ]),
  back: [
    ['second', 'M290 380H310Q312 500 300 588Q288 500 290 380Z'],
    ...both([
      ['second', 'M60 392H188Q248 398 272 431Q236 419 184 418H60Z'],
      ['second', 'M60 453H174Q244 459 274 487Q234 481 168 480H60Z'],
      ['second', 'M60 514H160Q236 519 270 543Q228 543 154 541H60Z'],
      ['second', 'M60 581H150Q216 584 250 602Q212 611 148 609H60Z'],
      ['second', 'M60 632H148Q168 633 180 643Q168 655 150 656H60Z'],
    ]),
  ],
  lying: [
    ['second', 'M244 420H272Q292 480 288 540Q256 494 244 420Z'],
    ['second', 'M314 420H340Q356 492 346 560Q320 500 314 420Z'],
    ['second', 'M384 430L412 440Q418 516 398 580Q382 520 384 430Z'],
    ['second', 'M452 460L480 484Q474 552 444 600Q442 536 452 460Z'],
    ['second', 'M524 520L552 552Q530 590 490 622Q502 572 524 520Z'],
  ],
  legs: [[{ colour: 'second', from: 80, to: 95, every: 40 }], [{ colour: 'second', from: 80, to: 95, every: 40 }]],
  tail: [['second', 0.24, 0.33], ['second', 0.44, 0.53], ['second', 0.64, 0.73], ['second', 0.86, 1]],
};

const PATCHES = [{
  // A big patch over one ear and one flank.
  ...NOTHING,
  ears: ['fur', 'second'],
  eyes: ['fur', 'second'],
  face: [['second', 'M322 100C312 160 306 214 326 256C346 296 408 300 452 292C462 290 468 282 474 280H640V100Z'], ['second', 'M40 302H128C158 304 178 326 166 360C160 380 152 392 144 394H40Z']],
  crown: [['second', 'M278 100C288 160 270 214 222 250C190 270 160 280 126 280H-40V100Z'], ['second', 'M640 302H472C456 308 446 330 448 354C450 376 452 392 456 394H640Z']],
  front: [['second', 'M401 318C408 384 398 450 372 520C368 568 410 586 450 586H560V318Z'], ['second', 'M40 552H154C180 540 200 530 212 544C216 590 196 650 160 690H40Z']],
  back: [['second', 'M40 318H198C204 350 222 388 240 404C258 424 264 450 264 476C262 536 220 572 150 586H40Z'], ['second', 'M600 552H446C410 556 388 576 380 610C376 650 400 690 440 700H600Z']],
  lying: [['second', 'M330 400C326 480 350 552 420 560C480 562 520 520 600 500V400Z']],
  over: [['second', 'M326 396C350 384 370 404 368 440C366 484 352 530 334 534C316 530 322 494 316 466C308 436 306 410 326 396Z']],
  tail: [['second', 0.3, 0.62]],
}, {
  // A cap with a white blaze, and a saddle over his back.
  ...NOTHING,
  ears: ['second', 'second'],
  eyes: ['second', 'second'],
  face: [['second', 'M-40 100H280C292 160 288 204 274 240C262 288 214 306 160 302L126 306H-40Z'], ['second', 'M640 100H316C306 160 312 204 326 240C338 290 386 316 440 312L474 306H640Z']],
  crown: [['second', 'M-40 100H640V306H474C450 304 410 268 360 282C310 300 260 268 200 288C170 300 150 306 126 306H-40Z']],
  front: [['second', 'M40 330H214C226 400 220 470 196 520C186 540 170 552 153 552H40Z'], ['second', 'M560 330H386C374 400 380 456 400 500C414 528 430 552 447 552H560Z']],
  back: [['second', 'M40 330H560V552H447C424 550 408 544 366 560C300 584 250 548 190 562C176 564 164 554 153 552H40Z']],
  lying: [['second', 'M170 400H600V560C520 590 470 552 420 566C360 584 310 520 170 520Z']],
  tail: [['second', 0, 0.78]],
}, {
  // One eye patch, like a pirate, and a few spots.
  ...NOTHING,
  ears: ['second', 'fur'],
  eyes: ['fur', 'second'],
  face: [['second', 'M322 200C346 172 414 176 436 212C456 252 432 304 388 308C344 310 314 286 310 250C308 228 312 212 322 200Z']],
  crown: [['second', 'M326 150C370 140 424 160 430 202C434 246 398 268 356 262C318 254 296 226 300 194C302 172 310 156 326 150Z']],
  front: [['second', 'M40 421H178C204 426 213 446 212 470C210 504 190 519 158 519H40Z'], ['second', 'M560 590C440 572 412 590 408 622C408 660 440 690 560 690Z']],
  back: [['second', 'M330 420C352 408 392 412 424 421H560V519H438C410 534 384 540 356 532C318 520 300 490 304 456C306 438 316 426 330 420Z'], ['second', 'M40 590C160 566 212 564 216 608C214 654 170 690 40 690Z']],
  lying: [['second', 'M350 470C390 444 460 470 470 514C474 556 420 580 380 562C342 546 326 494 350 470Z']],
  legs: [[{ colour: 'second', from: 0, to: 44 }], []],
  tail: [['second', 0.72, 1]],
}];

const TUXEDO = [{
  // White round his mouth with a thin blaze, a bib and white paws.
  ...NOTHING,
  chest: 'white', belly: true, muzzle: 'white',
  face: [['white', 'M274 168C300 214 316 262 334 292C368 304 404 336 398 376C392 410 344 422 300 422C262 422 226 408 220 376C216 342 240 310 268 298C288 276 288 226 274 168Z']],
  legs: [[{ colour: 'white', from: 0, to: 58 }], [{ colour: 'white', from: 0, to: 88 }]],
}, {
  // A wide blaze from his forehead to his chin, and long socks.
  ...NOTHING,
  chest: 'white', belly: true, muzzle: 'white',
  face: [['white', 'M262 100C284 160 286 206 272 238C262 282 222 292 192 306C164 340 170 400 230 430H372C430 400 440 340 410 306C382 292 338 282 330 238C316 206 326 160 350 100Z']],
  crown: [['white', 'M262 100C276 130 288 160 300 190C314 160 330 130 350 100Z']],
  legs: [[{ colour: 'white', from: 0, to: 128 }], [{ colour: 'white', from: 0, to: 108 }]],
  tail: [['white', 0.82, 1]],
}, {
  // Half a mask: one side of his face is white.
  ...NOTHING,
  chest: 'white', belly: true, muzzle: 'white', eyes: ['fur', 'white'],
  face: [['white', 'M316 100C304 160 304 200 306 232C304 268 292 286 262 298C222 314 214 352 226 384C240 420 270 430 300 430H640V214C500 222 440 210 410 172C396 150 392 120 392 100Z']],
  crown: [['white', 'M-40 214H134C142 232 148 256 148 286C148 330 140 400 120 430H-40Z']],
  front: [['white', 'M560 440H423C396 452 384 480 380 520V700H560Z']],
  back: [['white', 'M40 440H177C200 462 208 510 210 560C212 620 190 680 170 700H40Z']],
  legs: [[{ colour: 'white', from: 0, to: 40 }], [{ colour: 'white', from: 0, to: 150 }]],
}];

const POINTS = {
  ...NOTHING,
  noForehead: true,
  ears: ['second', 'second'], eyes: ['second', 'second'], muzzle: 'second',
  face: [
    ['between', 'M300 168C362 168 422 194 430 248C434 312 392 400 340 424H260C208 400 166 312 170 248C178 194 238 168 300 168Z'],
    ['second', 'M300 186C334 178 406 200 416 246C422 300 380 376 334 404C318 412 282 412 266 404C220 376 178 300 184 246C194 200 266 178 300 186Z'],
  ],
  legs: [0, 1].map(() => [{ colour: 'between', from: 0, to: 122 }, { colour: 'second', from: 0, to: 92 }]),
  tail: [['between', 0, 0.14], ['second', 0.14, 1]],
};

const CALICO = [{
  // Orange on one side of his face, black on the other.
  ...NOTHING,
  ears: ['second', 'third'], eyes: ['second', 'fur'],
  face: [['second', 'M-40 100H288C296 160 288 206 276 240C262 290 220 312 170 306C110 300 -40 300 -40 300Z'], ['third', 'M640 100H336C338 146 362 178 402 192C424 200 444 226 472 226H640Z']],
  crown: [['third', 'M-40 100H262C268 160 236 220 180 236C160 240 146 228 128 226H-40Z'], ['second', 'M640 100H322C318 170 346 246 410 268C436 278 450 302 474 302H640Z']],
  front: [['third', 'M560 392H412C392 410 386 440 384 480C382 524 410 546 445 546H560Z'], ['second', 'M40 504H162C200 512 215 540 216 580C214 630 190 656 160 662H40Z']],
  back: [['third', 'M40 392H188C236 398 266 424 270 460C272 520 214 546 155 546H40Z'], ['second', 'M560 504H438C400 480 330 484 320 548C318 610 380 652 440 662H560Z'], ['third', 'M230 600C262 588 292 604 292 632C290 660 250 668 228 652C212 638 212 612 230 600Z']],
  lying: [['third', 'M190 400H340C356 470 330 520 280 530C230 534 190 520 190 520Z'], ['second', 'M390 400C376 480 400 556 470 566C530 566 600 540 600 540V400Z']],
  over: [['second', 'M238 398C262 382 296 396 298 426C298 462 280 484 276 520C272 552 248 556 242 528C234 490 236 470 230 446C224 424 226 408 238 398Z']],
  legs: [[], [{ colour: 'third', from: 0, to: 46 }]],
  tail: [['second', 0, 0.34], ['third', 0.34, 0.7]],
}, {
  // Dark and orange halves with a white blaze, and a coloured back.
  ...NOTHING,
  ears: ['third', 'second'], eyes: ['third', 'second'],
  face: [['third', 'M-40 100H286C296 170 288 220 274 254C262 300 226 330 176 336L132 342H-40Z'], ['second', 'M640 100H314C306 170 314 220 326 254C338 304 380 350 430 354C446 354 456 344 468 342H640Z']],
  crown: [['second', 'M-40 100H310C300 160 320 210 296 262C250 300 180 340 132 342H-40Z'], ['third', 'M640 100H310C300 160 320 210 296 262C350 300 420 340 468 342H640Z']],
  front: [['second', 'M40 330H216C226 420 216 480 200 530C186 556 170 572 150 572H40Z'], ['third', 'M560 330H384C374 420 384 500 404 560C414 580 430 592 452 592H560Z']],
  back: [['third', 'M40 330H330V380C340 440 290 470 300 520C290 560 210 560 176 586L148 592H40Z'], ['second', 'M560 330H330V380C340 440 290 470 300 520C320 570 390 560 424 574L450 572H560Z']],
  lying: [['third', 'M170 400H400C410 460 380 500 390 550C330 566 280 520 170 520Z'], ['second', 'M400 400C410 460 380 500 390 550C440 580 520 580 600 580V400Z']],
  over: [['second', 'M336 392C362 386 374 410 370 446C366 480 358 510 342 512C326 508 332 476 324 450C314 424 316 398 336 392Z']],
  legs: [[{ colour: 'second', from: 0, to: 52 }], []],
  tail: [['third', 0, 0.42], ['second', 0.42, 0.84]],
}, {
  // Mostly white, with a few round spots.
  ...NOTHING,
  ears: ['fur', 'second'], eyes: ['fur', 'fur'],
  face: [['second', 'M640 100H342C336 150 366 188 414 200C470 212 640 206 640 206Z'], ['third', 'M228 100C214 130 218 170 244 186C272 196 296 174 296 140C296 120 292 100 292 100Z'], ['third', 'M-40 296H128C156 298 176 312 176 336C174 362 160 376 136 378H-40Z']],
  crown: [['second', 'M-40 100H252C250 160 210 196 160 204C110 212 -40 206 -40 206Z'], ['third', 'M352 176C390 166 416 190 412 226C404 258 360 262 340 238C324 216 328 184 352 176Z'], ['third', 'M640 296H472C452 300 440 316 440 336C442 358 452 374 464 378H640Z']],
  front: [['second', 'M40 396C170 386 212 404 214 446C210 488 170 498 40 494Z'], ['third', 'M560 560C440 548 398 566 394 610C396 650 440 672 560 668Z']],
  back: [['second', 'M560 396C440 392 300 392 288 462C286 520 350 540 400 520C418 510 426 496 437 494H560Z'], ['third', 'M40 560C170 548 222 568 222 612C218 650 160 668 40 668Z']],
  lying: [['second', 'M300 400C300 470 330 510 380 508C420 500 430 450 426 400Z'], ['third', 'M600 490C520 484 468 510 466 556C470 600 520 616 600 610Z']],
  over: [['second', 'M330 470C348 460 364 474 362 500C360 528 350 548 336 546C320 540 322 520 318 502C314 486 318 476 330 470Z']],
  tail: [['third', 0.5, 1]],
}];

const COATS = {
  solid: [NOTHING], tabby: [TABBY], patches: PATCHES, tuxedo: TUXEDO, points: [POINTS], calico: CALICO,
};
const SOCK = { colour: 'white', from: 0, to: 62 };

function make({ pattern, layout, mirrored: flipped, socks, chest, tailTip, tail, fur, colours }) {
  const list = COATS[pattern];
  const drawn = list[layout - 1] ?? list[0];
  const flip = flipped && list.length > 1;
  const pair = ([left, right]) => (flip ? [right, left] : [left, right]);
  const coat = { ...drawn, flip, ears: pair(drawn.ears), eyes: pair(drawn.eyes), legs: pair(drawn.legs) };
  if (socks) coat.legs = coat.legs.map((bands) => [...bands, SOCK]);
  if (chest) Object.assign(coat, { chest: 'white', belly: true });
  if (tailTip) coat.tail = [...coat.tail, ['white', tail === 'short' ? 0.62 : 0.8, 1]];
  // Thick fur always has a collar of fur on his chest.
  coat.chest ??= fur === 'fluffy' ? 'fur' : undefined;
  coat.belly &&= pattern !== 'solid' || chest;
  coat.white = pattern === 'solid' && !colours.fur;
  return coat;
}

const saved = new WeakMap();
/** All markings for a design. */
export function coatOf(look) {
  if (!saved.has(look)) saved.set(look, make(look));
  return saved.get(look);
}
/** Which of the fur colours that can be chosen this design shows. */
export function coloursShown(look) {
  const { ears, legs, tail, ...coat } = coatOf(look);
  const places = ['face', 'crown', 'nape', 'front', 'over', 'back', 'lying'].flatMap((place) => coat[place]);
  const names = [...ears, ...legs.flat().map(({ colour }) => colour), ...[...places, ...tail].map(([colour]) => colour)];
  return ['fur', ...['second', 'third'].filter((name) => names.includes(name))];
}
/** Which colours are behind his face, for the lines that are drawn there. */
export const behindFace = (look) => coatOf(look);

/** Shapes of one place, as { d, name }. move() fits them to his build. */
export function marks(look, place, move = (point) => point) {
  const { [place]: shapes, flip } = coatOf(look);
  // Lying down, his head covers one side, so there his markings stay where they show.
  const flipped = flip && place !== 'lying';
  return shapes.map(([colour, d, other = false]) => {
    const whole = wholePoints(d);
    return { name: `mark-${colour}`, d: reshape(other === flipped ? whole : mirrored(whole), move) };
  });
}
export const drawn = (shapes) => shapes.map(({ d, name }) => `<path class="${name}" d="${d}"/>`).join('');

/* ---------- Bands on legs and tails ---------- */

/**
 * A band straight across a limb, between two places on its line. It is wider than
 * the limb, whose outline cuts it off. The edges bulge, so he looks round.
 */
function band(line, wide, from, to) {
  const last = line.length - 1;
  const across = (position) => {
    const i = max(0, min(last, position));
    const n = min(last - 1, Math.floor(i));
    const [[ax, ay], [bx, by]] = [line[n], line[n + 1]];
    const [cx, cy] = line[max(0, n - 1)];
    const [ex, ey] = line[min(last, n + 2)];
    const long = Math.hypot(ex - cx, ey - cy) || 1;
    const [dx, dy] = [(ex - cx) / long, (ey - cy) / long];
    const past = position > last ? 1.6 * wide : 0; // the round end of a paw or tail
    const [x, y] = [ax + (bx - ax) * (i - n) + dx * past, ay + (by - ay) * (i - n) + dy * past];
    return { one: [x - dy * wide, y + dx * wide], other: [x + dy * wide, y - dx * wide], middle: [x + dx * wide * 0.36, y + dy * wide * 0.36] };
  };
  const text = ([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  const places = [across(from)];
  for (let i = Math.ceil(from + 0.5); i < min(to, last) - 0.4; i += 2) places.push(across(i));
  places.push(across(to));
  const [start, end] = [places[0], places.at(-1)];
  return `M${places.map(({ one }) => text(one)).join('L')}Q${text(end.middle)} ${text(end.other)}${
    places.slice(0, -1).reverse().map(({ other }) => `L${text(other)}`).join('')}Q${text(start.middle)} ${text(start.one)}Z`;
}

/** Bands on a leg. They are measured from the paw, so a long paw keeps its sock the same size. */
export function legBands(bands, line, wide) {
  const steps = line.length - 1;
  let length = 0;
  for (let i = 1; i <= steps; i += 1) length += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
  const place = (distance) => (1 - min(1, distance / length)) * steps;
  return bands.map(({ from, to, every }) => {
    let path = '';
    for (let low = from; low < length * (every ? 0.72 : 1); low += every ?? Infinity) {
      path += band(line, wide, place(low + to - from), low === 0 ? steps + 1 : place(low));
    }
    return path;
  });
}
export const tailBands = (bands, line, wide) => bands.map(([, from, to]) => (
  band(line, wide, from * (line.length - 1), to >= 1 ? line.length : to * (line.length - 1))));
