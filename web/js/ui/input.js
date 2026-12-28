// Typing, mouse and touch. It only ever learns that a key was pressed, never which
// one, and it only passes on where Tom is touched. Nothing is saved.

const SAME_PRESS = 40; // a key press and the text it changes arrive together
const CONTROLS = 'button, a, input, select, textarea, label, summary';

/**
 * area is the part of the page he lives in, head the button that pets him with the
 * keyboard. typing says whether he types along.
 */
export function listen({ tom, area, head, typing = true }) {
  let lastPress = -Infinity;
  let lastKey = -Infinity;
  const pressed = () => {
    const time = performance.now();
    if (time - lastPress < SAME_PRESS) return;
    lastPress = time;
    tom.typed();
  };
  if (typing) document.addEventListener('keydown', (event) => {
    lastKey = performance.now();
    if (!event.repeat && event.target !== head) pressed(); // petting him is not typing
  });
  // Phone keyboards often only report that the text changed.
  if (typing) document.addEventListener('input', (event) => {
    if (event.target.matches('textarea') && performance.now() - lastKey > SAME_PRESS) pressed();
  });

  document.addEventListener('pointermove', (event) => {
    tom.watch(event.clientX, event.clientY);
    if (event.pointerType === 'mouse') area.classList.toggle('on-tom', area.contains(event.target) && onTom(event, false));
    tom.move(place(event));
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse') tom.lookAway();
  });

  const place = (event) => ({
    id: event.pointerId, x: event.clientX, y: event.clientY, finger: event.pointerType !== 'mouse',
  });
  /** Whether a touch is meant for him. Buttons next to him, or while he works, come first. */
  function onTom({ target, clientX, clientY }, finger) {
    const found = tom.find(clientX, clientY, finger);
    if (!found) return false;
    const control = target.closest?.(CONTROLS);
    return !control || control === head || (found.exact && !(tom.busy && control.matches('button')));
  }

  // He has no element of his own that catches touches, so the page scrolls and
  // works normally everywhere around him. Only a touch that starts on him is kept
  // from scrolling, selecting text or opening the long-press menu.
  area.addEventListener('touchstart', (event) => {
    const [touch] = event.changedTouches;
    if (event.touches.length === 1 && event.cancelable && onTom(touch, true)) event.preventDefault();
  }, { passive: false });
  area.addEventListener('mousedown', (event) => {
    if (event.button === 0 && onTom(event, false)) event.preventDefault();
  });
  let touching = false;
  area.addEventListener('contextmenu', (event) => { if (touching) event.preventDefault(); });

  document.addEventListener('pointerdown', (event) => {
    tom.watch(event.clientX, event.clientY);
    const at = place(event);
    if (event.button !== 0 || !area.contains(event.target) || !onTom(event, at.finger)) tom.clicked();
    else if (tom.down(at)) touching = at.finger;
  }, { passive: true });
  for (const name of ['pointerup', 'pointercancel']) {
    document.addEventListener(name, (event) => {
      tom.up({ id: event.pointerId, cancelled: name === 'pointercancel' });
      touching = false;
    });
  }
  // A click on him doesn't belong to what is behind him.
  area.addEventListener('click', (event) => {
    if (event.detail > 0 && event.target.closest(CONTROLS) && onTom(event, false)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);
  head.addEventListener('click', () => tom.pet());
}
