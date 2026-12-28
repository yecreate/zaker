// Moves a set of numbers towards a target the way something heavy moves: it
// starts gently, slows down and never overshoots. The target can change at any
// time, even halfway, and the movement stays smooth.

const copy = (value) => {
  if (typeof value === 'number') return value;
  if (Array.isArray(value)) return value.map(copy);
  return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, copy(inner)]));
};
const still = (value) => {
  if (typeof value === 'number') return 0;
  if (Array.isArray(value)) return value.map(still);
  return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, still(inner)]));
};

const CLOSE = 0.004;

export function createMotion(start) {
  const state = copy(start);
  const velocity = still(start);
  let moving = false;

  // Many numbers share a speed, so the slow part is only worked out once for each.
  let lastSpeed;
  let lastTime;
  let fade;

  /** One number: a critically damped spring, solved exactly, so any frame rate gives the same path. */
  function follow(at, speeds, name, goal, speed, dt) {
    const away = at[name] - goal;
    const pace = speeds[name];
    if (away === 0 && pace === 0) return;
    if (speed !== lastSpeed || dt !== lastTime) {
      lastSpeed = speed;
      lastTime = dt;
      fade = Math.exp(-speed * dt);
    }
    const push = (pace + speed * away) * dt;
    const left = (away + push) * fade;
    const slower = (pace - speed * push) * fade;
    if (left < CLOSE && left > -CLOSE && slower < CLOSE * 10 && slower > -CLOSE * 10) {
      at[name] = goal;
      speeds[name] = 0;
    } else {
      at[name] = goal + left;
      speeds[name] = slower;
      moving = true;
    }
  }

  /** A list of speeds lets one end of something lead and the other follow. */
  function move(at, speeds, goal, speed, dt) {
    const many = typeof speed !== 'number';
    if (Array.isArray(goal)) {
      for (let i = 0; i < goal.length; i += 1) {
        if (typeof goal[i] === 'number') follow(at, speeds, i, goal[i], many ? speed[i] : speed, dt);
        else move(at[i], speeds[i], goal[i], speed, dt);
      }
      return;
    }
    for (const name of Object.keys(goal)) {
      if (typeof goal[name] === 'number') follow(at, speeds, name, goal[name], speed, dt);
      else move(at[name], speeds[name], goal[name], speed, dt);
    }
  }

  return {
    state,
    /** speedOf(name) says how quickly each number follows. Returns whether anything still moves. */
    step(target, speedOf, dt) {
      moving = false;
      for (const name of Object.keys(state)) {
        if (typeof target[name] === 'number') follow(state, velocity, name, target[name], speedOf(name), dt);
        else move(state[name], velocity[name], target[name], speedOf(name), dt);
      }
      return moving;
    },
    /** Go straight to the target, for people who prefer less motion. */
    jump(target) {
      Object.assign(state, copy(target));
      Object.assign(velocity, still(target));
    },
  };
}
