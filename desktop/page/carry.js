// Hold Tom and pull, and he comes along. Rubbing him with the button held is still petting,
// so he only comes along when the mouse leaves him while it holds him. The strip under him is a handle:
// pulling that moves him at once.

const PULLED = 14; // pixels away from him
const PULLED_HANDLE = 6;

export function carryAlong({ tom, area, handle, onCarry }) {
  let held = null; // { id, x, y, left, handle, carried } in screen pixels
  let dropped = false;
  area.addEventListener('click', (event) => { if (dropped) event.stopPropagation(); }, true);

  /** How far the mouse is from where it was last on him. */
  function pulled(event) {
    if (held.handle) return Math.hypot(event.screenX - held.x, event.screenY - held.y) - PULLED_HANDLE + PULLED;
    if (tom.find(event.clientX, event.clientY, false)) held.left = undefined;
    else held.left ??= [event.screenX, event.screenY];
    return held.left ? Math.hypot(event.screenX - held.left[0], event.screenY - held.left[1]) : 0;
  }

  // On the way down, so this knows about a press before the rest of the page does.
  area.addEventListener('pointerdown', (event) => {
    if (event.button !== 0) return;
    const on = Boolean(tom.find(event.clientX, event.clientY, false));
    if (!on && !handle.contains(event.target)) return;
    held = { id: event.pointerId, x: event.screenX, y: event.screenY, handle: !on, carried: false };
    (on ? area : handle).setPointerCapture(event.pointerId);
  }, true);
  document.addEventListener('pointermove', (event) => {
    if (!held || event.pointerId !== held.id) return;
    if (!held.carried) {
      if (pulled(event) < PULLED) return;
      held.carried = true;
      tom.up({ id: held.id, cancelled: true }); // this isn't petting any more
    }
    onCarry(Math.round(event.screenX - held.x), Math.round(event.screenY - held.y), false);
    event.stopImmediatePropagation();
  }, true);
  for (const name of ['pointerup', 'pointercancel']) {
    document.addEventListener(name, (event) => {
      if (!held || event.pointerId !== held.id) return;
      const { x, y, carried } = held;
      held = null;
      if (!carried) return;
      // Letting go of the strip after pulling it is not a click.
      dropped = true;
      setTimeout(() => { dropped = false; });
      onCarry(Math.round(event.screenX - x), Math.round(event.screenY - y), true);
    }, true);
  }
}
