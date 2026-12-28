// Puts Tom on the page: listens to what happens around him, chooses what he
// does, and runs his animation only while something moves.
import { createAnimator } from '../cat/animate.js';
import { partAt } from '../cat/areas.js';
import { onCanvas } from '../cat/head.js';
import { createCat } from '../cat/rig.js';
import { createGestures } from '../core/gestures.js';
import { mood } from '../core/mood.js';
import { createReactions } from '../core/reactions.js';

const LOOKS_FOR = 2500; // how long he watches a mouse that stopped moving
const DEMO = 9000;
const LONGEST_STEP = 1 / 20; // after a pause he carries on instead of jumping ahead
const CALM = ['sitting', 'hanging', 'licking', 'sleeping'];

/** place is the element he sits in, head the button over his head for the keyboard. */
export function createTom({ place, head, look, reducedMotion, now = () => performance.now() }) {
  const cat = createCat(look);
  place.prepend(cat.svg);
  const animator = createAnimator({ look: cat.look, draw: cat.draw });
  const reactions = createReactions();

  const signals = { activeAt: now() };
  let pointer = null; // { x, y, at } on the screen
  let session = false;
  let distraction = null; // { button, onTap }
  let demo = null;
  let reacting = false;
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

  const find = (x, y, finger) => {
    const { at, scale } = canvas();
    return partAt(cat.look, animator.state, at(x, y), { finger, scale });
  };
  const gestures = createGestures({
    partAt: find, onTap: reactions.tap, onHold: reactions.hold, onStroke: reactions.stroke,
  });

  function currentMood(time) {
    const name = mood(signals, time);
    if (demo && time < demo.until && CALM.includes(name)) return demo.name;
    return name;
  }

  /** Reactions don't use up the time of what he was doing, so he goes back to it. */
  function pause(length) {
    for (const name of ['activeAt', 'typedAt', 'breakSince']) if (signals[name] !== undefined) signals[name] += length;
    if (demo) demo.until += length;
  }

  function scene(time, { scale, at }) {
    const name = currentMood(time);
    gestures.tick(time);
    reactions.update({ activity: name, session, distracted: distraction !== null }, time);
    const { reaction, awake, away, feeling } = reactions.view(time);
    const held = Boolean(reaction) || awake;
    if (held && reacting) pause(time - last);
    reacting = held;
    const looking = pointer && time - pointer.at < LOOKS_FOR;
    let button;
    if (distraction) {
      const box = distraction.button.getBoundingClientRect();
      button = { at: at(box.left + box.width / 2, box.top + box.height / 2), radius: box.width / 2 / scale };
    }
    return {
      mood: awake ? 'sitting' : name,
      session,
      button,
      lookAt: button?.at ?? (looking ? at(pointer.x, pointer.y) : undefined),
      onTap: distraction?.onTap,
      hand: pointer ? at(pointer.x, pointer.y) : undefined,
      reaction,
      feeling,
      away: away && !(demo && time < demo.until),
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
    // Measure first and change things afterwards, so the page is laid out only once.
    const where = canvas();
    const next = scene(time, where);
    last = time;
    animator.rest(passed - step);
    const wait = animator.step(step, next);
    followHead(where);
    const settled = wait > 0 && !moving && !gestures.pressed;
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
      reactions.stop();
      animator.strike();
      active();
    },
    /** A mouse that moves keeps him from dozing off, but doesn't wake him up. */
    watch(x, y) {
      pointer = { x, y, at: now() };
      if (currentMood(now()) === 'sitting') active();
      else wake();
    },
    lookAway() {
      pointer = null;
      gestures.leave();
    },
    /** Something was clicked that isn't him. */
    clicked: active,

    /* Touching him. Every place is in screen pixels. */
    find,
    get busy() { return distraction !== null; },
    down(touch) {
      const on = gestures.down({ ...touch, time: now() });
      if (on) wake();
      return on;
    },
    move(touch) { gestures.move({ ...touch, time: now() }); },
    up(touch) {
      gestures.up({ ...touch, time: now() });
      wake();
    },
    /** One gentle stroke, for the keyboard. */
    pet() {
      reactions.stroke({ part: 'head', side: 1, rough: false, lasting: 0, time: now() });
      wake();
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
      reactions.stop();
      wake();
    },
    setTime: cat.setTime,
  };
}
