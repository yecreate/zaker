// Tom's long paw: raise it, stretch slowly to a button, tap it, pull back.
import { clamp, mix } from './shapes.js';

const SHOULDER = { right: [346, 462], left: [254, 462] };
const RAISED = { right: [452, 452], left: [148, 452] };
const PAW = 34; // from the middle of the paw to its tip

const RAISE = 0.35;
const PRESS = 0.2;
const REST_ON_BUTTON = 0.12;
const gentle = (t) => t * t * t * (t * (6 * t - 15) + 10);

/** button is { at: [x, y], radius } on Tom's canvas. */
export function createReach(button, { still = false } = {}) {
  const side = button.at[0] < 300 ? 'left' : 'right';
  const shoulder = SHOULDER[side];
  let stage = still ? 'press' : 'raise';
  let since = 0;
  let stretched = still ? 1 : 0;
  let target = button;
  let tapped = false;

  const next = (name) => {
    stage = name;
    since = 0;
  };

  return {
    side,
    get stage() { return stage; },
    /** Whether he still means it. Afterwards his face relaxes. */
    get angry() { return stage !== 'back' && stage !== 'done'; },

    /**
     * now is the button, or undefined when it is gone, and paw is where the paw
     * is drawn. Returns where the paw should go and whether it taps right now.
     */
    step(dt, now, paw) {
      since += dt;
      if (now) target = now;
      else if (stage !== 'back' && stage !== 'done') next('back');

      const [dx, dy] = [target.at[0] - shoulder[0], target.at[1] - shoulder[1]];
      const length = Math.hypot(dx, dy) || 1;
      const time = clamp(length / 900, 1, 1.8);
      const before = (gap) => [target.at[0] - (dx / length) * gap, target.at[1] - (dy / length) * gap];
      const touching = before(target.radius + PAW + 6);
      const pressing = before(PAW);
      let tap = false;

      if (stage === 'raise' && since >= RAISE) next('stretch');
      if (stage === 'stretch') {
        stretched = Math.min(1, stretched + dt / time);
        if (stretched === 1 && Math.hypot(paw[0] - touching[0], paw[1] - touching[1]) < 6) next('press');
      }
      if (stage === 'press') {
        const arrived = still ? since > 0.5 : Math.hypot(paw[0] - pressing[0], paw[1] - pressing[1]) < 6;
        if (!tapped && arrived && since >= PRESS) {
          tapped = true;
          tap = true;
          since = 0;
        } else if (tapped && since >= REST_ON_BUTTON) next('back');
      }
      if (stage === 'back') {
        stretched = still ? 0 : Math.max(0, stretched - dt / (time * 0.7));
        if (stretched === 0) next('done');
      }

      const goal = stage === 'press' ? pressing : touching;
      const far = gentle(stretched);
      return { paw: goal.map((value, axis) => mix(RAISED[side][axis], value, far)), tap };
    },
  };
}
