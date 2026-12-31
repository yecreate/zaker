// The page in Tom's window: puts him there and tells the program where he can be clicked.
import { TOM } from './web/js/core/cat-config.js';
import { listen } from './web/js/ui/input.js';
import { createTom } from './web/js/ui/tom.js';
import { carryAlong } from './carry.js';
import { watchOutline } from './outline.js';

const options = new URLSearchParams(location.search);
const { invoke } = window.__TAURI__.core;
let edge = options.get('edge');
const measure = options.has('measure') ? await import('./measure.js') : undefined;

const place = document.querySelector('.tom');
const head = document.querySelector('.pet');
const tom = createTom({
  place,
  head,
  look: TOM,
  restful: { hardEdge: () => edge === 'hard' },
  staysSitting: options.has('sits'),
  reducedMotion: matchMedia('(prefers-reduced-motion: reduce)'),
  now: measure?.now,
});
tom.setTime('25:00');

// The program calls these. Tom rests completely while nobody can see him.
window.setEdge = (name) => { edge = name; };
window.setShown = (shown) => tom.rest(!shown);
// A key was pressed somewhere, or the mouse is nearby. Which key is not known, not even to the program.
window.typed = () => tom.typed();
window.mouseAt = (x, y) => tom.watch(x, y);
listen({ tom, area: document.querySelector('.scene'), head, typing: false });
carryAlong({ tom, area: document.querySelector('.scene'), onCarry: (x, y, dropped) => invoke('carry', { x, y, dropped }) });
watchOutline({ tom, place, onChange: (rows) => invoke('touchable', { rows }) });
measure?.start({ tom, place, invoke });

await document.fonts.load('700 17px Inter');
requestAnimationFrame(() => requestAnimationFrame(() => invoke('ready')));
