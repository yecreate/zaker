// The cat that is being made, with every step back since the maker was opened.
import { cleanCat, TOM } from './cat-config.js';

const STEPS = 300;
export const sameCat = (one, other) => JSON.stringify(cleanCat(one)) === JSON.stringify(cleanCat(other));

export function createDraft(saved) {
  const start = cleanCat(saved ?? TOM);
  let cat = start;
  let before = [];
  let group; // changes that belong together, like dragging one colour, are one step
  return {
    get cat() { return cat; },
    get changed() { return !sameCat(cat, start); },
    get canUndo() { return before.length > 0; },
    /** Take over a new design. Changes in a row with the same name are undone together. */
    change(next, name) {
      const clean = cleanCat(next);
      if (sameCat(clean, cat)) return;
      if (!name || name !== group) before = [...before, cat].slice(-STEPS);
      group = name;
      cat = clean;
    },
    /** The next change starts a new step, whatever it is. */
    settle() { group = undefined; },
    undo() {
      cat = before.at(-1) ?? cat;
      before = before.slice(0, -1);
      group = undefined;
    },
  };
}
