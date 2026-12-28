// Review page for the places where Tom can be touched. Not part of the published site.
import { finder } from '../web/js/cat/areas.js';
import { pose, POSE_NAMES } from '../web/js/cat/poses.js';
import { createCat } from '../web/js/cat/rig.js';
import { TOM } from '../web/js/core/cat-config.js';

const VIEW = [-80, 40, 760, 850]; // a little more than his canvas, for the paws that hang down
const STEP = 4;
const HANDS = { mouse: { scale: 190 / 673 }, finger: { scale: 240 / 673, finger: true } };
const NAMES = {
  forehead: 'Forehead', crown: 'Between the ears', cheek: 'Cheek', chin: 'Chin', whiskers: 'Whiskers', nose: 'Nose',
  earTip: 'Ear tip', earBase: 'Ear base', chest: 'Chest', belly: 'Belly', flank: 'Side', back: 'Back',
  leg: 'Upper front leg', paw: 'Front paw', foot: 'Hind foot',
  tailBase: 'Tail base', tailMiddle: 'Tail middle', tailTip: 'Tail tip',
};
const PAIRS = ['cheek', 'whiskers', 'earTip', 'earBase', 'flank', 'leg', 'paw', 'foot'];
const COLOURS = {
  forehead: 210, crown: 265, cheek: 340, chin: 30, whiskers: 60, nose: 0, earTip: 15, earBase: 285, chest: 190, belly: 45,
  flank: 130, back: 220, leg: 85, paw: 320, foot: 20, tailBase: 165, tailMiddle: 235, tailTip: 350,
};
const label = document.querySelector('#name');
const poses = document.querySelector('#poses');

const sideOf = ({ area, side }) => (PAIRS.includes(area) ? `${side ? 'right' : 'left'} on screen` : '');
function describe(found) {
  if (!found) return 'Nothing under the pointer';
  const { area, stroked, fur, exact } = found;
  const what = stroked === area ? NAMES[area] : `tap: ${NAMES[area]}, stroke: ${NAMES[stroked]}`;
  const way = fur ? `fur lies ${compass(fur)}` : 'no fur direction';
  return [what, sideOf(found), way, exact ? '' : 'just beside him'].filter(Boolean).join(' · ');
}
const compass = ([x, y]) => {
  const words = [y < -0.4 ? 'up' : y > 0.4 ? 'down' : '', x < -0.4 ? 'to the left' : x > 0.4 ? 'to the right' : ''];
  return words.filter(Boolean).join(' and ');
};

function show(name, hand) {
  const figure = document.createElement('figure');
  figure.innerHTML = `<figcaption>${name}</figcaption><div class="stand"></div>`;
  const stand = figure.querySelector('.stand');
  const cat = createCat();
  const state = pose(name, TOM);
  cat.svg.setAttribute('viewBox', VIEW.join(' '));
  cat.draw(state);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [VIEW[2] * 1.5, VIEW[3] * 1.5];
  stand.append(cat.svg, canvas);
  const find = finder(cat.look, state, HANDS[hand]);

  const [columns, rows] = [VIEW[2] / STEP, Math.floor(VIEW[3] / STEP)];
  const place = (column, row) => [VIEW[0] + (column + 0.5) * STEP, VIEW[1] + (row + 0.5) * STEP];
  const map = Array.from({ length: rows }, (_, row) => Array.from({ length: columns }, (_, column) => find(place(column, row))));
  const id = (found) => (found ? `${found.area} ${sideOf(found)}` : '');
  const pen = canvas.getContext('2d');
  pen.scale(1.5, 1.5);

  function draw(chosen = '') {
    pen.clearRect(0, 0, VIEW[2], VIEW[3]);
    const edges = new Path2D();
    map.forEach((line, row) => line.forEach((found, column) => {
      const [x, y] = [column * STEP, row * STEP];
      const here = id(found);
      if (found) {
        pen.fillStyle = `hsl(${COLOURS[found.area]} 75% 55% / ${here === chosen ? 0.6 : 0.2})`;
        pen.fillRect(x, y, STEP, STEP);
      }
      if (column && here !== id(line[column - 1])) { edges.moveTo(x, y); edges.lineTo(x, y + STEP); }
      if (row && here !== id(map[row - 1][column])) { edges.moveTo(x, y); edges.lineTo(x + STEP, y); }
    }));
    pen.strokeStyle = '#262b20';
    pen.lineWidth = 1.6;
    pen.stroke(edges);
    for (let row = 5; row < rows; row += 10) {
      for (let column = 5; column < columns; column += 10) {
        const { fur } = map[row][column] ?? {};
        if (fur) arrow([(column + 0.5) * STEP, (row + 0.5) * STEP], fur);
      }
    }
  }
  function arrow([x, y], [dx, dy]) {
    pen.beginPath();
    pen.moveTo(x - 7 * dx, y - 7 * dy);
    pen.lineTo(x + 7 * dx, y + 7 * dy);
    pen.moveTo(x + 7 * dx - 5 * dx - 4 * dy, y + 7 * dy - 5 * dy + 4 * dx);
    pen.lineTo(x + 7 * dx, y + 7 * dy);
    pen.lineTo(x + 7 * dx - 5 * dx + 4 * dy, y + 7 * dy - 5 * dy - 4 * dx);
    pen.stroke();
  }
  draw();
  let before = '';
  const pointAt = (event) => {
    const box = canvas.getBoundingClientRect();
    const found = find([
      VIEW[0] + ((event.clientX - box.left) / box.width) * VIEW[2], VIEW[1] + ((event.clientY - box.top) / box.height) * VIEW[3],
    ]);
    label.textContent = describe(found);
    if (id(found) !== before) draw(before = id(found));
  };
  canvas.addEventListener('pointermove', pointAt);
  canvas.addEventListener('pointerdown', pointAt);
  canvas.addEventListener('pointerleave', () => draw(before = ''));
  return figure;
}

/** One pose at a time, so the page appears at once. */
let latest = 0;
async function showAll() {
  const mine = latest += 1;
  const hand = document.querySelector('[name="hand"]:checked').value;
  poses.replaceChildren();
  for (const name of POSE_NAMES) {
    if (mine !== latest) return;
    poses.append(show(name, hand));
    await new Promise((done) => { requestAnimationFrame(done); });
  }
  poses.dataset.ready = '';
}
document.querySelector('fieldset').addEventListener('change', () => { delete poses.dataset.ready; showAll(); });
showAll();
