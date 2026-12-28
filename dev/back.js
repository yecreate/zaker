// Review page for Tom's back view. Not part of the published site.
import { drawCat } from '../web/js/cat/rig.js';

for (const size of ['large', 'real']) {
  for (const background of ['white', 'dark']) {
    const pair = document.createElement('div');
    pair.className = `pair ${size} ${background}`;
    pair.append(drawCat('sitting', { label: 'Sitting' }), drawCat('away', { label: 'Back view' }));
    // Large, without the empty space that other poses need.
    if (size === 'large') for (const svg of pair.children) svg.setAttribute('viewBox', '130 72 480 673');
    document.querySelector('#views').append(pair);
  }
}
