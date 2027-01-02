// Puts Tom on the page: listens to what happens around him, chooses what he
// does, and runs his animation only while something moves.
import { createAnimator } from '../cat/animate.js';
import { finder } from '../cat/areas.js';
import { headPoint, onCanvas } from '../cat/head.js';
import { createCat } from '../cat/rig.js';
import { createGestures } from '../core/gestures.js';
import { mood, untilNextMood } from '../core/mood.js';
import { createReactions } from '../core/reactions.js';

const LOOKS_FOR = 2500; // how long he watches a mouse that stopped moving
const DEMO = 9000;
const LONGEST_STEP = 1 / 20; // after a pause he carries on instead of jumping ahead
const SAME_FRAME = 14;
const KEEPS_KEYS = 4000; // a key pressed while he is petted still counts for this long
const ROOM = { finger: 26, mouse: 10 }; // pixels between your hand and the purring lines
const CALM = ['sitting', 'hanging', 'licking', 'sleeping', 'working', 'stretching'];
// When restful, slow movements are drawn less often: milliseconds between two frames.
const SLOW = { settling: 1000 / 30, typing: 1000 / 20, following: 1000 / 15, licking: 1000 / 15, habit: 1000 / 15, asleep: 1000 / 6 };
const SETTLES = 1500; // by then a new pose is reached, and only his eyes or paws still move
const LONGEST_REST = 600_000;
const HURRY = 4000; // how long he keeps his full speed after something happened
const FETCH = 1200; // and after the first key, while he takes his keyboard

/**
 * place is the element he sits in, head the button over his head for the keyboard.
 * With staysSitting he never gets bored, for the cat maker. With restful he draws as
 * little as possible, for a desktop where he stays all day. onPurr(strength) hears when he
 * purrs, and onMoment(name) about the moments in core/reactions.js.
 */
export function createTom({ place, head, look, reducedMotion, staysSitting = false, restful = false, onMoment, onPurr, now = () => performance.now() }) {
  let cat = createCat(look);
  place.prepend(cat.svg);
  const animator = createAnimator({ look: cat.look, restful, draw: (state) => cat.draw(state) });
  const reactions = createReactions({ onMoment });

  const signals = { activeAt: now(), working: false };
  let pointer = null; // { x, y, at } on the screen
  let movedTo = null; // where the last move was
  let finger = false; // whether he was last touched by one
  let session = false;
  let calm = false; // the setting for focus
  let ledge = true; // whether there is something under him to hang over
  let wantsToType; // when a key was pressed while he was being petted
  let distraction = null; // { button, onTap }
  let demo = null;
  let reacting = false;
  let frame = 0;
  let timer = 0;
  let last = now();
  let drawnAt = -Infinity;
  let hurryUntil = -Infinity;
  let doing = { name: 'sitting', since: -Infinity };
  let moving = true;
  let headAt = '';
  let restingSince; // while he is out of sight
  let turned = false; // asked to show his back
  let clock = '';
  let purring = 0;

  /** Where things on the screen are on Tom's canvas. */
  function canvas() {
    const box = cat.svg.getBoundingClientRect();
    const { x, y, height } = cat.svg.viewBox.baseVal;
    const scale = box.height / height;
    return { scale, left: -x, top: -y, at: (px, py) => [(px - box.left) / scale + x, (py - box.top) / scale + y] };
  }

  // A mouse can move many times between two frames, but he only moves once.
  let looked = null; // { until, where, finders }
  function find(x, y, byFinger) {
    if (restingSince !== undefined) return undefined;
    const time = now();
    if (!looked || time > looked.until) looked = { until: time + SAME_FRAME, where: canvas(), finders: {} };
    const { where: { at, scale }, finders } = looked;
    const hand = byFinger ? 'finger' : 'mouse';
    finders[hand] ??= finder(cat.look, animator.state, { finger: byFinger, scale });
    return finders[hand](at(x, y));
  }
  const gestures = createGestures({
    partAt: find, onTap: reactions.tap, onHold: reactions.hold,
    onStroke: (stroke) => { reactions.stroke(stroke); wake(); },
  });

  function currentMood(time) {
    if (staysSitting) return 'sitting';
    const name = mood(signals, time);
    const chosen = demo && time < demo.until && CALM.includes(name) ? demo.name : name;
    return chosen === 'hanging' && !ledge ? 'sitting' : chosen;
  }

  /** Reactions don't use up the time of what he was doing, so he goes back to it. */
  function pause(length) {
    const latest = now();
    for (const name of ['activeAt', 'typedAt', 'breakSince']) {
      if (signals[name] !== undefined) signals[name] = Math.min(latest, signals[name] + length);
    }
    if (demo) demo.until += length;
  }

  function scene(time, { scale, at }) {
    const name = currentMood(time);
    gestures.tick(time);
    reactions.update({ activity: name, session, distracted: distraction !== null, calm, pressed: gestures.pressed }, time);
    const { reaction, petting, mark, awake, away, feeling } = reactions.view(time);
    const fading = !petting || petting.areas.every(({ strength }) => strength < 0.3);
    if (wantsToType !== undefined && !reaction && fading) {
      if (time - wantsToType < KEEPS_KEYS) startTyping(time);
      wantsToType = undefined;
    }
    const held = Boolean(reaction || petting) || awake;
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
      petting,
      mark,
      room: ROOM[finger ? 'finger' : 'mouse'] / scale,
      feeling,
      away: (away || turned) && !(demo && time < demo.until),
      still: reducedMotion.matches,
    };
  }

  function startTyping(time) {
    signals.typedAt = time;
    signals.activeAt = time;
    reactions.typed(time);
    animator.strike();
  }
  /** He finishes what you are doing with him before he types along. */
  function inYourHands(time) {
    const { reaction, petting } = reactions.view(time);
    return (gestures.pressed || reactions.touched(time)) && Boolean(reaction || petting);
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

  /** Milliseconds until time alone can change what he does. Asking every second would wake the computer. */
  function untilChange(time) {
    const { feeling, away, petting, reaction } = reactions.view(time);
    if (petting || reaction) return 100;
    const moments = [pointer && pointer.at + LOOKS_FOR, demo?.until, feeling !== 'neutral' || away ? time + 3000 : undefined];
    const soonest = Math.min(...moments.filter((at) => at > time)) - time;
    return Math.min(soonest, untilNextMood(signals, time), LONGEST_REST) + 5;
  }

  /** The next frame, or a later one while he only moves slowly. */
  function nextFrame() {
    const time = now();
    const gap = !restful || time < hurryUntil ? 0 : SLOW[speed(time)];
    const early = gap - (time - drawnAt);
    if (early > 4) timer = setTimeout(wake, early - 4);
    else frame = requestAnimationFrame(tick);
  }
  function speed(time) {
    const settled = time - doing.since > SETTLES;
    if (settled && (doing.name === 'typing' || doing.name === 'licking')) return doing.name; // these go on for long
    if (settled && doing.name === 'working') return 'typing';
    if (animator.settling) return settled && doing.name === 'sitting' ? 'following' : 'settling';
    return animator.state.curl > 0.95 ? 'asleep' : 'habit';
  }
  const hurry = (length = HURRY) => { hurryUntil = Math.max(hurryUntil, now() + length); };

  function purr(strength) {
    if (Math.abs(strength - purring) < 0.1 && (strength > 0 || purring === 0)) return;
    purring = strength;
    onPurr?.(strength);
  }

  function tick() {
    frame = 0;
    const time = now();
    drawnAt = time;
    const passed = Math.max(0, (time - last) / 1000);
    const step = Math.min(passed, LONGEST_STEP);
    // Measure first and change things afterwards, so the page is laid out only once.
    const where = canvas();
    const next = scene(time, where);
    last = time;
    if (next.mood !== doing.name) doing = { name: next.mood, since: time };
    animator.rest(passed - step);
    const wait = animator.step(step, next);
    looked = null;
    purr(animator.purring);
    followHead(where);
    const settled = wait > 0 && !moving && !gestures.pressed;
    moving = wait === 0;
    // His mood also changes with time, so look again when it can, or at least every second.
    if (!settled) nextFrame();
    else timer = setTimeout(wake, Math.max(16, Math.min(wait * 1000, restful ? untilChange(time) : 1000)));
  }

  function wake() {
    clearTimeout(timer);
    if (restingSince !== undefined) return;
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
      if (restingSince !== undefined) return;
      const time = now();
      if (doing.name !== 'typing') hurry(FETCH); // typing goes on for hours, so it has to be cheap
      demo = null;
      if (!distraction && inYourHands(time)) wantsToType = time;
      else startTyping(time);
      wake();
    },
    /** A mouse that moves keeps him from dozing off, but doesn't wake him up. */
    watch(x, y) {
      if (restingSince !== undefined || (restful && pointer?.x === x && pointer.y === y)) return;
      // With closed eyes there is nothing to follow, so on a desktop he sleeps on.
      if (restful && currentMood(now()) === 'sleeping' && animator.state.curl > 0.95) {
        pointer = { x, y, at: -Infinity };
        return;
      }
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
    /** On his way to another pose, and curled up. */
    get settling() { return animator.settling; },
    /** While his long paw is out. */
    get reaching() { return animator.reaching !== undefined; },
    get asleep() { return animator.state.curl > 0.95; },
    down(touch) {
      finger = Boolean(touch.finger);
      const on = gestures.down({ ...touch, time: now() });
      if (on) {
        hurry();
        wake();
      }
      return on;
    },
    move(touch) {
      // Browsers also report a move when he moves under a mouse that lies still.
      if (touch.x !== movedTo?.x || touch.y !== movedTo.y) hurry();
      movedTo = touch;
      finger = Boolean(touch.finger);
      gestures.move({ ...touch, time: now() });
    },
    up(touch) {
      hurry();
      gestures.up({ ...touch, time: now() });
      wake();
    },
    /** One gentle stroke, for the keyboard. */
    pet() {
      hurry();
      const at = headPoint(animator.state, [300, 180]);
      reactions.stroke({ area: 'crown', side: 1, at, fur: [0, -1], way: [0, -12], rough: false, lasting: 0, time: now() });
      wake();
    },

    /** The close button of the window he has to deal with, or nothing. */
    setDistraction(next) {
      if (next?.button === distraction?.button) return;
      hurry();
      distraction = next ?? null;
      signals.distractionSince = distraction ? now() : undefined;
      active();
    },
    setSession(running) {
      if (running !== session) active();
      session = running;
      signals.working = running;
    },
    /** Whether he hardly reacts to touch during focus. */
    setCalm(value) { calm = value; },
    /** Whether he sits on an edge. Without one he keeps his paws in, so they never hang over nothing. */
    setLedge(value) {
      if (value === ledge) return;
      ledge = value;
      wake();
    },
    /**
     * A break makes him stare at the tap: time to drink some water. Then he stretches now and
     * then, or naps if it is a long one. about is what breakFor() in core/rounds.js says.
     */
    setBreak(about) {
      const time = now();
      if (about) signals.warnAt = about.warnsIn === undefined ? undefined : time + about.warnsIn;
      if ((about === undefined) === (signals.breakSince === undefined)) return;
      signals.breakSince = about && time - about.ago;
      signals.breakKind = about && (about.long ? 'long' : 'short');
      if (about) signals.typedAt = undefined; // the keyboard goes away at once
      active();
    },
    show(name) {
      hurry();
      demo = { name, until: now() + DEMO };
      signals.typedAt = undefined;
      reactions.stop();
      wake();
    },
    setTime(text) {
      clock = text;
      cat.setTime(text);
    },

    /** Another design, without interrupting him. */
    setLook(next) {
      const old = cat;
      cat = createCat(next);
      if (clock) cat.setTime(clock);
      animator.setLook(cat.look);
      old.svg.replaceWith(cat.svg);
      looked = null;
      cat.draw(animator.state);
      wake();
    },
    /** Stop while nobody can see him. Afterwards he goes on where he was. */
    rest(value) {
      if (value === (restingSince !== undefined)) return;
      const time = now();
      if (value) {
        gestures.leave();
        reactions.stop();
        purr(0);
        pointer = null;
        wantsToType = undefined;
        restingSince = time;
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        frame = 0;
      } else {
        pause(time - restingSince);
        restingSince = undefined;
        last = time;
        wake();
      }
    },
    /** Show his back, or his face again, even when he turned away himself. */
    turnAround() {
      hurry();
      const away = turned || reactions.view(now()).away;
      turned = !away;
      if (away) reactions.forgive();
      wake();
    },
    faceForward() {
      turned = false;
      reactions.forgive();
    },
  };
}
