import { TOM } from '../core/cat-config.js';
import { poses, VIEW_BOX } from './poses.js';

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
