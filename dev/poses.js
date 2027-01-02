// Review page for Tom's drawing. Not part of the published site.
import { drawCat } from '../web/js/cat/rig.js';

// The page has real windows. Here a drawn one stands in for them.
const windowEdge = `<path class="window" d="M-58 538Q-58 520 -40 520H640Q658 520 658 538V743H-58Z"/>
  <path class="window-bar" d="M-58 564V538Q-58 520 -40 520H640Q658 520 658 538V564Z"/>`;
const distraction = `<path class="window" d="M488 76H746V290H506Q488 290 488 272Z"/>
  <path class="window-bar" d="M488 76H746V134H488Z"/>
  <circle class="close" cx="710" cy="105" r="19"/><path class="close-x" d="M703 98L717 112M717 98L703 112"/>`;

const drawn = (content) => {
  const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
  group.innerHTML = content;
  return group;
};

function picture(pose, label) {
  const svg = drawCat(pose, { label });
  if (pose === 'hanging') svg.querySelector('[data-part="legs"]').before(drawn(windowEdge));
  if (pose === 'longPaw') {
    svg.prepend(drawn(distraction));
    svg.setAttribute('viewBox', '28 72 720 673');
  }
  if (pose === 'tapStare') svg.setAttribute('viewBox', '-110 72 720 673');
  return svg;
}

const names = {
  sitting: 'Sitting',
  typing: 'Typing',
  glare: 'Glare',
  longPaw: 'Long paw',
  petted: 'Being petted',
  hanging: 'Paws hanging',
  licking: 'Licking',
  sleeping: 'Sleeping',
  tapStare: 'Tap stare',
  stretching: 'Stretching',
};
const backgrounds = ['white', 'dark', 'orange'];

const box = (className, ...children) => {
  const element = document.createElement('div');
  element.className = className;
  element.append(...children);
  return element;
};

const heading = (text) => {
  const title = document.createElement('h2');
  title.textContent = text;
  return title;
};

const sizes = document.querySelector('#sizes');
sizes.append(heading('Real size: 190px tall'));
for (const background of backgrounds) {
  sizes.append(box(
    `strip ${background}`,
    ...Object.keys(names).map((pose) => picture(pose, names[pose])),
  ));
}

for (const [pose, name] of Object.entries(names)) {
  document.querySelector('#large').append(
    heading(name),
    box('row', ...backgrounds.map((background) => box(`panel ${background}`, picture(pose, name)))),
  );
}
