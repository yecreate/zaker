// Tom as one SVG with moving parts. draw() takes the numbers for a pose, or for
// any moment between two poses.
import { TOM } from '../core/cat-config.js';
import { headFrame, headMarkup, tongueMarkup, uniqueId } from './head.js';
import {
  bodyFrame, bodyMarkup, chestMarkup, hindFrame, legFrame, legMarkup, tailFrame, tailMarkup,
} from './parts.js';
import { pose as poseNumbers, VIEW_BOX } from './poses.js';
import { fishTimer, hearts, HEARTS, keyboard, MOST_HEARTS, tap } from './props.js';
import { curve, ramp } from './shapes.js';

const part = (name, content = '') => `<g data-part="${name}">${content}</g>`;

/** All layers, back to front. */
export function catMarkup(look) {
  const clips = { body: uniqueId('window'), tail: uniqueId('window') };
  const behindWindow = (content, which = 'body') => `<g data-part="clipped" data-clip="${clips[which]}">${content}</g>`;
  const above = (which) => `<clipPath id="${clips[which]}"><rect data-part="${which}Shown" x="-900" y="-900" width="2400"/></clipPath>`;
  return `${above('body')}${above('tail')}
    ${part('tap', tap())}
    ${part('low', behindWindow(tailMarkup('tailBack') + bodyMarkup(look)))}
    ${part('keyboard', keyboard())}
    ${part('low', part('legs', legMarkup('left') + legMarkup('right'))
      + legMarkup('hindLeft', true) + legMarkup('hindRight', true) + chestMarkup(look))}
    ${part('fish', fishTimer())}
    ${part('low', part('tailUnder', behindWindow(tailMarkup('tailFront'), 'tail')) + headMarkup(look)
      + part('tailOver') + part('legsOver') + tongueMarkup())}
    ${part('hearts', hearts())}`;
}

// How far a paw rises while typing: nothing at the shoulder, most at the toes.
const LIFTED = curve([[0, 0], [0, -18], [0, -36]]);
const lifted = (line, amount) => (Math.abs(amount) < 0.001 ? line
  : line.map(([x, y], i) => [x, y + LIFTED[i][1] * amount]));

/** The window he sits on starts here; what sinks below it is hidden behind it. */
export const WINDOW_EDGE = 690;

const shift = (x, y) => `translate(${x.toFixed(2)} ${y.toFixed(2)})`;
const visible = (value) => ramp(value, 0, 1).toFixed(2);

/**
 * Work out every attribute for these numbers. set(part, attribute, value) receives
 * them. detail(part, numbers) says how to draw a part: 'full', 'light' while it
 * moves, or nothing if it doesn't need to be drawn again.
 */
export function catFrame(look, state, set, detail = () => 'full') {
  const { sink } = state;
  set('low', 'transform', shift(0, sink));
  // Sitting, he and his tail reach over the edge a little, so it hides them bit by bit.
  set('bodyShown', 'height', (900 + WINDOW_EDGE + 40 * (1 - ramp(sink, 0, 28)) - sink).toFixed(2));
  set('tailShown', 'height', (900 + WINDOW_EDGE + 90 * (1 - ramp(sink, 0, 110)) - sink).toFixed(2));
  if (detail('body', [state.curl, state.thighs, state.rise ?? 0])) bodyFrame(state, set);
  for (const [i, side] of ['left', 'right'].entries()) {
    const { line, stand, inner } = state[side];
    const how = detail(side, [stand, inner, state.lift[i]], line);
    if (how) legFrame(side, { stand, inner, line: lifted(line, state.lift[i]) }, set, how);
  }
  const hind = detail('hind', [state.hind]);
  if (hind) hindFrame(state.hind, set, hind);
  const tail = detail('tail', [state.wrap, ...state.tailBase, ...state.tailAngles, ...state.tailSteps]);
  if (tail) tailFrame(look, state, set, tail);
  headFrame(look, state, set, detail);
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
  const floating = state.hearts ?? [];
  for (let i = 0; i < MOST_HEARTS; i += 1) {
    const heart = floating[i];
    set(`heart${i}`, 'opacity', heart ? heart.shown.toFixed(2) : '0');
    if (heart) set(`heart${i}`, 'transform', `${shift(heart.x, heart.y)} rotate(${heart.tilt.toFixed(1)}) scale(${heart.size.toFixed(3)})`);
  }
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
  for (const [name, colour] of Object.entries(look.colours)) svg.style.setProperty(`--${name}`, colour);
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
