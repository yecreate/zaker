// Only in the version for measuring: counts frames, and plays what is measured.
// The commands arrive through a local socket, see app/src/measure.rs.

let drawn = 0;
let presses = 0;
let frames; // when each frame was drawn, while recording
let ahead = 0; // time that was skipped, so he can doze off without waiting two minutes
export const now = () => performance.now() + ahead;

const realFrame = window.requestAnimationFrame.bind(window);
window.requestAnimationFrame = (callback) => realFrame((time) => {
  drawn += 1;
  frames?.push(performance.now());
  callback(time);
});

const wait = (time) => new Promise((done) => { setTimeout(done, time); });

function summary(list) {
  const gaps = list.slice(1).map((time, i) => time - list[i]).sort((a, b) => a - b);
  if (!gaps.length) return { fps: 0, slow: 0, worst: 0, frames: 0 };
  const total = gaps.reduce((a, b) => a + b, 0);
  return {
    fps: Number(((gaps.length * 1000) / total).toFixed(1)),
    slow: Number(((100 * gaps.filter((gap) => gap > 33.4).length) / gaps.length).toFixed(1)),
    worst: Math.round(gaps.at(-1)),
    frames: gaps.length,
  };
}

export function start({ tom, place, invoke, focus }) {
  const { typed } = window;
  window.typed = () => { presses += 1; typed(); };
  function pet() {
    const { left, top, width } = place.getBoundingClientRect();
    const at = (t) => ({ id: 1, finger: false, x: left + width / 2 + 28 * Math.sin(t / 260), y: top + 40 + 8 * Math.sin(t / 410) });
    const since = performance.now();
    tom.down(at(0));
    const strokes = setInterval(() => tom.move(at(performance.now() - since)), 16);
    return () => { clearInterval(strokes); tom.up({ id: 1 }); };
  }
  function turn() {
    tom.turnAround();
    const turns = setInterval(() => tom.turnAround(), 3000);
    return () => { clearInterval(turns); tom.faceForward(); };
  }
  const actions = { pet, turn, idle: () => () => {} };

  const commands = {
    /** Do one thing for some seconds and say how smooth it was. */
    async record({ what, seconds }) {
      const stop = actions[what]();
      await wait(300);
      frames = [];
      await wait(seconds * 1000);
      const result = summary(frames);
      frames = undefined;
      stop();
      return result;
    },
    skip({ seconds }) {
      ahead += seconds * 1000;
      tom.lookAway();
      tom.turnAround(); // wakes him up to notice the time, and back again
      tom.faceForward();
      return true;
    },
    show({ pose }) {
      tom.show(pose);
      return true;
    },
    session: async ({ kind, seconds }) => (await focus.start(kind, seconds * 1000, { demo: true })).id,
    state: () => ({ session: focus.state().session?.kind ?? null, time: focus.state().timeLeft, drawnFrames: drawn, presses, asleep: tom.asleep, settling: tom.settling, width: innerWidth, height: innerHeight }),
  };

  window.measure = async (id, name, about) => {
    const result = commands[name] ? await commands[name](about) : false;
    invoke('answer', { id, result });
  };
}
