import { poses, VIEW_BOX } from './poses.js';

/** Everything the cat maker can change. Colours are the variables in cat.css. */
export const TOM = {
  eyes: 'round', // round, almond
  ears: 'pointed', // pointed, rounded, folded
  tail: 'fluffy', // fluffy, slim, short
  pattern: 'solid', // solid, patches
  accessory: 'none', // none, collar, beanie
  colours: {}, // for example { fur: '#333', eye: '#c90' }
};

/** Create an SVG of the cat in one pose. */
export function drawCat(pose, { label = '', look = {} } = {}) {
  const cat = { ...TOM, ...look };
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', VIEW_BOX);
  svg.setAttribute('class', 'cat');
  for (const [name, colour] of Object.entries(cat.colours)) svg.style.setProperty(`--${name}`, colour);
  if (label) {
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', label);
  } else {
    svg.setAttribute('aria-hidden', 'true');
  }
  svg.innerHTML = poses[pose](cat);
  return svg;
}
