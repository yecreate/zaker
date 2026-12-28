// Puts Tom on the page: listens to what happens around him, chooses his mood,
// and runs his animation only while something moves.
import { createAnimator } from '../cat/animate.js';
import { onCanvas } from '../cat/head.js';
import { createCat } from '../cat/rig.js';
import { mood } from '../core/mood.js';

const LOOKS_FOR = 2500; // how long he watches a mouse that stopped moving
const DEMO = 9000;
const LONGEST_STEP = 1 / 20; // after a pause he carries on instead of jumping ahead
const CALM = ['sitting', 'hanging', 'licking', 'sleeping'];

/** place is the element he sits in, head the button over his head. */
export function createTom({ place, head, look, reducedMotion, now = () => performance.now() }) {
  const cat = createCat(look);
  place.prepend(cat.svg);
  const animator = createAnimator({ look: cat.look, draw: cat.draw });

  const signals = { activeAt: now() };
  let pointer = null; // { x, y, at } on the screen
  let session = false;
  let distraction = null; // { button, onTap }
  let demo = null;
  let frame = 0;
  let timer = 0;
  let last = now();
  let moving = true;
  let headAt = '';

  /** Where things on the screen are on Tom's canvas. */
  function canvas() {
    const box = cat.svg.getBoundingClientRect();
    const { x, y, height } = cat.svg.viewBox.baseVal;
    const scale = box.height / height;
    return { scale, left: -x, top: -y, at: (px, py) => [(px - box.left) / scale + x, (py - box.top) / scale + y] };
  }

  function currentMood(time) {
    const name = mood(signals, time);
    if (demo && time < demo.until && CALM.includes(name)) return demo.name;
    return name;
  }

  function scene(time, { scale, at }) {
    const name = currentMood(time);
    const looking = pointer && time - pointer.at < LOOKS_FOR;
    const here = looking ? at(pointer.x, pointer.y) : undefined;
    let button;
    if (distraction) {
      const box = distraction.button.getBoundingClientRect();
      button = { at: at(box.left + box.width / 2, box.top + box.height / 2), radius: box.width / 2 / scale };
    }
    return {
      mood: name,
      session,
      button,
      lookAt: button?.at ?? here,
      onTap: distraction?.onTap,
      stroking: name === 'petted',
      pointerSide: here ? Math.max(-1, Math.min(1, (here[0] - 300) / 150)) : 0,
      still: reducedMotion.matches,
    };
  }

  /** Keep the petting button over his head. */
  function followHead({ scale, left, top }) {
    const [x, y] = onCanvas(animator.state, [300, 262]);
    const next = `translate(-50%, -50%) translate(${Math.round((x + left) * scale)}px, ${
      Math.round((y + animator.state.sink + top) * scale)}px)`;
    if (next !== headAt) {
      headAt = next;
      head.style.transform = next;
    }
  }

  function tick() {
    frame = 0;
    const time = now();
    const passed = Math.max(0, (time - last) / 1000);
    const step = Math.min(passed, LONGEST_STEP);
    last = time;
    animator.rest(passed - step);
    // Measure first and change things afterwards, so the page is laid out only once.
    const where = canvas();
    const wait = animator.step(step, scene(time, where));
    followHead(where);
    const settled = wait > 0 && !moving;
    moving = wait === 0;
    // His mood also changes with time, so look again at least every second.
    if (!settled) frame = requestAnimationFrame(tick);
    else timer = setTimeout(wake, Math.min(wait * 1000, 1000));
  }

  function wake() {
    clearTimeout(timer);
    if (!frame) frame = requestAnimationFrame(tick);
  }

  const active = () => {
    signals.activeAt = now();
    wake();
  };

  reducedMotion.addEventListener('change', wake);
  wake();

  return {
    /** A key was pressed. Which one is never passed on. */
    typed() {
      demo = null;
      signals.typedAt = now();
      animator.strike();
      active();
    },
    watch(x, y) {
      pointer = { x, y, at: now() };
      active();
    },
    lookAway() { pointer = null; },
    pet() {
      signals.pettedAt = now();
      active();
    },
    /** The close button of the window he has to deal with, or nothing. */
    setDistraction(next) {
      if (next?.button === distraction?.button) return;
      distraction = next ?? null;
      signals.distractionSince = distraction ? now() : undefined;
      active();
    },
    setSession(running) {
      if (running !== session) active();
      session = running;
    },
    /** A break makes him stare at the tap: time to drink some water. */
    setBreak(startedAgo) {
      const since = startedAgo === undefined ? undefined : now() - startedAgo;
      if ((since === undefined) === (signals.breakSince === undefined)) return;
      signals.breakSince = since;
      if (since !== undefined) signals.typedAt = undefined; // the keyboard goes away at once
      active();
    },
    show(name) {
      demo = { name, until: now() + DEMO };
      signals.typedAt = undefined;
      signals.pettedAt = undefined;
      wake();
    },
    setTime: cat.setTime,
  };
}
