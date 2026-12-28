// Review page for Tom's drawing. Not part of the published site.
import { drawCat } from '../web/js/cat/rig.js';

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
    ...Object.keys(names).map((pose) => drawCat(pose, { label: names[pose] })),
  ));
}

for (const [pose, name] of Object.entries(names)) {
  document.querySelector('#large').append(
    heading(name),
    box('row', ...backgrounds.map((background) => box(`panel ${background}`, drawCat(pose, { label: name })))),
  );
}
