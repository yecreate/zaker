// How he feels about you: happy, neutral, annoyed or turned away. It is only
// kept while the app is open. Nothing here is ever saved.

const HAPPY = 1;
const ANNOYED = -0.9;
const AWAY = -2;
const FORGIVES = -1; // he turns around again from here
const PETTING = 4; // seconds of gentle petting for one step up
const PEACE = 30; // seconds of peace for one step up
const FADES = 60; // being happy wears off slowly

export function createTemper() {
  let level = 0;
  let away = false;

  const settle = () => {
    if (level <= AWAY) away = true;
    else if (away && level >= FORGIVES) {
      away = false;
      level = -0.5;
    }
  };
  return {
    get away() { return away; },
    get name() {
      if (away) return 'away';
      if (level >= HAPPY) return 'happy';
      return level <= ANNOYED ? 'annoyed' : 'neutral';
    },
    bother(steps) {
      level = Math.max(AWAY, level - steps);
      settle();
    },
    pet(seconds) {
      level = Math.min(1.3, level + seconds / PETTING);
      settle();
    },
    rest(seconds) {
      if (level < 0) level = Math.min(0, level + seconds / PEACE);
      else level = Math.max(0, level - seconds / FADES);
      settle();
    },
    reset() {
      level = 0;
      away = false;
    },
  };
}
