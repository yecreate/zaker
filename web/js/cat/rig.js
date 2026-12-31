// Tom as one SVG with moving parts. draw() takes the numbers for a pose, or for
// any moment between two poses.
import { TOM } from '../core/cat-config.js';
import { palette } from '../core/palette.js';
import { behindFace, coatOf } from './coat.js';
import {
  headFrame, headMarkup, headwearMarkup, tongueMarkup,
} from './head.js';
import {
  bodyFrame, bodyMarkup, chestMarkup, chestOverFrame, chestOverMarkup, hindFrame, legFrame, legMarkup, tailFrame, tailMarkup,
} from './parts.js';
import { pose as poseNumbers, VIEW_BOX, WINDOW_EDGE } from './poses.js';
import { fishTimer, HEARTS, keyboard, marks, marksFrame, tap } from './props.js';
import { curve, FLOOR, leanAt, ramp, uniqueId } from './shapes.js';
import { napeFrame, napeMarkup } from './turn.js';

const part = (name, content = '') => `<g data-part="${name}">${content}</g>`;

/** All layers, back to front. */
export function catMarkup(look) {
  const coat = uniqueId('coat');
  const clips = { body: uniqueId('window'), tail: uniqueId('window') };
  const behindWindow = (content, which = 'body') => `<g data-part="clipped" data-clip="${clips[which]}">${content}</g>`;
  const above = (which) => `<clipPath id="${clips[which]}"><rect data-part="${which}Shown" x="-900" y="-900" width="2400"/></clipPath>`;
  return `${above('body')}${above('tail')}
    ${part('tap', tap())}
    ${part('low', behindWindow(tailMarkup(look, 'tailBack'), 'tail') + behindWindow(bodyMarkup(look, coat)))}
    ${part('keyboard', keyboard())}
    ${part('low', part('legs', legMarkup(look, 'left') + legMarkup(look, 'right'))
      + legMarkup(look, 'hindLeft', true) + legMarkup(look, 'hindRight', true) + chestMarkup(look, coat))}
    ${part('fish', fishTimer())}
    ${part('low', part('tailUnder', behindWindow(tailMarkup(look, 'tailFront'), 'tail')) + headMarkup(look) + napeMarkup(look) + headwearMarkup(look)
      + part('tailOver') + part('legsOver') + chestOverMarkup(look, coat) + tongueMarkup())}
    ${part('marks', marks())}`;
}

// How far a paw rises while typing: nothing at the shoulder, most at the toes.
const LIFTED = curve([[0, 0], [0, -18], [0, -36]]);
const lifted = (line, amount) => (Math.abs(amount) < 0.001 ? line
  : line.map(([x, y], i) => [x, y + LIFTED[i][1] * amount]));

const shift = (x, y) => `translate(${x.toFixed(2)} ${y.toFixed(2)})`;
const visible = (value) => ramp(value, 0, 1).toFixed(2);

/**
 * Work out every attribute for these numbers. set(part, attribute, value) receives
 * them. detail(part, numbers) says how to draw a part: 'full', 'light' while it
 * moves, or nothing if it doesn't need to be drawn again.
 */
export function catFrame(look, state, set, detail = () => 'full') {
  const { sink, lean } = state;
  const slant = leanAt(lean, FLOOR - 1);
  set('low', 'transform', Math.abs(lean) < 0.01 ? shift(0, sink)
    : `matrix(1 0 ${(-slant).toFixed(5)} 1 ${(slant * FLOOR).toFixed(2)} ${sink.toFixed(2)})`);
  // Sitting, he reaches over the edge a little, so it hides him bit by bit. His tail lies in
  // front of the edge, and only goes behind it once it has moved out of the way.
  set('bodyShown', 'height', (900 + WINDOW_EDGE + 40 * (1 - ramp(sink, 0, 28)) - sink).toFixed(2));
  set('tailShown', 'height', (900 + WINDOW_EDGE + (sink < 10 ? 300 : 90 * (1 - ramp(sink, 10, 30))) - sink).toFixed(2));
  if (detail('body', [state.curl, state.thighs, state.bodyTurn, state.rise ?? 0])) bodyFrame(look, state, set);
  for (const [i, side] of ['left', 'right'].entries()) {
    const { line, stand, inner } = state[side];
    const how = detail(side, [stand, inner, state.lift[i]], line);
    if (how) legFrame(look, side, { stand, inner, line: lifted(line, state.lift[i]) }, set, how);
  }
  const hind = detail('hind', [state.hind, ...state.feet]);
  if (hind) hindFrame(look, state, set, hind);
  const tail = detail('tail', [state.wrap, state.tailTurn, ...state.tailBase, ...state.tailAngles, ...state.tailSteps]);
  if (tail) tailFrame(look, state, set, tail);
  headFrame(look, state, set, detail);
  napeFrame(look, state, set);
  chestOverFrame(look, state, set);
  set('keyboard', 'opacity', visible(state.keyboard));
  set('keyboard', 'transform', shift(0, 26 * (1 - state.keyboard)));
  set('fish', 'opacity', visible(state.fish));
  set('fish', 'transform', shift(-30 * (1 - state.fish), 0));
  set('tap', 'opacity', visible(state.tap));

  // Drops hang, let go and fall. Without a movement they stay where they were drawn.
  const { drip } = state;
  for (const [name, moved] of [['dropBig', drip?.big], ['dropSmall', drip?.small]]) {
    set(name, 'transform', shift(0, moved?.fall ?? 0));
    set(name, 'opacity', (moved?.shown ?? 1).toFixed(2));
  }
  marksFrame(state, set);
}

/** Which layer the parts that can change layers are in. They swap while they don't overlap. */
export const layers = (state) => ({
  tail: state.curl > 0.12 ? 'tailOver' : 'tailUnder',
  left: state.left.over > 0.02 ? 'legsOver' : 'legs',
  right: state.right.over > 0.02 ? 'legsOver' : 'legs',
});

export function createCat(chosen = {}) {
  const look = { ...TOM, ...chosen };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', VIEW_BOX);
  svg.setAttribute('class', 'cat');
  svg.setAttribute('aria-hidden', 'true');
  for (const [name, colour] of Object.entries(palette(look, behindFace(look)))) svg.style.setProperty(`--${name}`, colour);
  coatOf(look).ears.forEach((colour, i) => {
    if (colour !== 'fur') svg.style.setProperty(`--ear-${i ? 'right' : 'left'}`, `var(--fur-${colour})`);
  });
  svg.innerHTML = catMarkup(look);

  const parts = {};
  for (const element of svg.querySelectorAll('[data-part]')) (parts[element.dataset.part] ??= []).push(element);
  const tailGroup = parts.tailUnder[0].firstElementChild;

  // Only touch the page where something changed.
  const last = new Map();
  const set = (name, attribute, value) => {
    const id = `${name} ${attribute}`;
    if (last.get(id) === value) return;
    last.set(id, value);
    for (const element of parts[name]) {
      element.setAttribute(attribute, value);
      if (attribute === 'opacity') element.toggleAttribute('data-hidden', Number(value) === 0);
    }
  };
  // Parts that move are drawn lightly, and once in full detail when they stop.
  // After that they are left alone, which saves most of the work.
  const drawn = {};
  const detail = (name, numbers, points = []) => {
    const all = [...numbers, ...points.flat()];
    const before = drawn[name];
    const same = before?.all.every((value, i) => value === all[i]);
    if (same && before.how === 'full') return undefined;
    const how = !before || same ? 'full' : 'light';
    drawn[name] = { all, how };
    return how;
  };
  const place = (element, layer) => {
    if (element.parentNode !== parts[layer][0]) parts[layer][0].append(element);
  };

  return {
    svg,
    look,
    draw(state) {
      catFrame(look, state, set, detail);
      const turning = state.headTurn > 0.001;
      if (last.get('edge') !== turning) {
        last.set('edge', turning);
        parts.onSkull[0].setAttribute('clip-path', turning ? parts.onSkull[0].dataset.edge : 'none');
      }
      const clip = state.sink > 0.1;
      if (last.get('clip') !== clip) {
        last.set('clip', clip);
        for (const element of parts.clipped) {
          if (clip) element.setAttribute('clip-path', `url(#${element.dataset.clip})`);
          else element.removeAttribute('clip-path');
        }
      }
      const { tail, left, right } = layers(state);
      place(tailGroup, tail);
      place(parts.left[0], left);
      place(parts.right[0], right);
    },
    setTime(text) {
      if (parts.time[0].textContent !== text) parts.time[0].textContent = text;
    },
  };
}

/** Create a still picture of the cat in one pose. */
export function drawCat(name, { label = '', look = {} } = {}) {
  const cat = createCat(look);
  const state = { ...poseNumbers(name, cat.look), sink: 0 };
  if (name === 'petted') state.hearts = HEARTS.map(([x, y, size, tilt]) => ({ x, y, size, tilt, shown: 1 }));
  cat.draw(state);
  if (label) {
    cat.svg.removeAttribute('aria-hidden');
    cat.svg.setAttribute('role', 'img');
    cat.svg.setAttribute('aria-label', label);
  }
  return cat.svg;
}
