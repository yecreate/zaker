// A fingerprint of everything that is drawn for Tom, to check that he never changes.
import { createHash } from 'node:crypto';
import { catFrame } from '../web/js/cat/rig.js';
import { pose, POSE_NAMES } from '../web/js/cat/poses.js';

const TURNS = [0.08, 0.2, 0.35, 0.5, 0.62, 0.78, 0.92];

/** Every pose, some moments of the turn, and halfway lying down. */
export function moments(look) {
  const still = (name) => ({ ...pose(name, look) });
  return {
    ...Object.fromEntries(POSE_NAMES.map((name) => [name, still(name)])),
    ...Object.fromEntries(TURNS.map((turn) => [`turn ${turn}`, { ...still('away'), headTurn: turn, bodyTurn: turn, tailTurn: turn }])),
    'lying down': { ...still('sitting'), curl: 0.5 },
    leaning: { ...still('sitting'), lean: 14, yaw: 9, tilt: 5, ears: [12, -8], closed: 0.5 },
  };
}

export function fingerprints(look, known) {
  const seen = new Set();
  const prints = Object.fromEntries(Object.entries(moments(look)).map(([name, state]) => {
    const values = {};
    catFrame(look, state, (part, attribute, value) => {
      const id = `${part} ${attribute}`;
      if (known && !known.includes(id)) return;
      seen.add(id);
      values[id] = String(value);
    });
    const text = Object.keys(values).sort().map((id) => `${id}=${values[id]}`).join('\n');
    return [name, createHash('sha256').update(text).digest('hex').slice(0, 16)];
  }));
  return { parts: known ?? [...seen].sort(), prints };
}
