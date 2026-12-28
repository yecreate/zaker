// Typing, mouse, touch and petting. It only ever learns that a key was pressed,
// never which one.

const SAME_PRESS = 40; // a key press and the text it changes arrive together
const STROKE = 110; // pixels moved over his head before it counts as petting
const STROKE_WINDOW = 700;

export function listen({ tom, head }) {
  let lastPress = -Infinity;
  let lastKey = -Infinity;
  const pressed = () => {
    const time = performance.now();
    if (time - lastPress < SAME_PRESS) return;
    lastPress = time;
    tom.typed();
  };
  document.addEventListener('keydown', (event) => {
    lastKey = performance.now();
    if (!event.repeat) pressed();
  });
  // Phone keyboards often only report that the text changed.
  document.addEventListener('input', (event) => {
    if (event.target.matches('textarea') && performance.now() - lastKey > SAME_PRESS) pressed();
  });

  const watch = (event) => tom.watch(event.clientX, event.clientY);
  document.addEventListener('pointermove', watch, { passive: true });
  document.addEventListener('pointerdown', watch, { passive: true });
  document.documentElement.addEventListener('pointerleave', () => tom.lookAway());

  let stroke = [];
  let previous = null;
  head.addEventListener('pointermove', (event) => {
    const time = performance.now();
    const from = previous ?? event;
    stroke.push({ time, moved: Math.hypot(event.clientX - from.clientX, event.clientY - from.clientY) });
    previous = { clientX: event.clientX, clientY: event.clientY };
    stroke = stroke.filter((part) => time - part.time < STROKE_WINDOW);
    if (stroke.reduce((sum, part) => sum + part.moved, 0) > STROKE) tom.pet();
  });
  head.addEventListener('pointerleave', () => {
    stroke = [];
    previous = null;
  });
  head.addEventListener('click', () => tom.pet());
}
