// Works out where Tom is, as rows of rectangles, so clicks beside him reach the window behind.

const CELL = 7; // pixels
const AROUND = { side: 14, below: 54 };
const SETTLED = 250; // looking is slow, so wait until he comes to rest
const LONGEST_WAIT = 2500; // or look anyway during a long movement
const REMEMBERED = 40;

export function rowsOf(tom, { left, top, width, height }) {
  const rows = [];
  for (let y = 0; y < height + AROUND.below; y += CELL) {
    let start;
    for (let x = -AROUND.side; x <= width + AROUND.side; x += CELL) {
      const inside = x + CELL <= width + AROUND.side;
      if (inside && tom.find(left + x + CELL / 2, top + y + CELL / 2, false)?.exact) start ??= x;
      else if (start !== undefined) {
        rows.push([Math.round(left + start), Math.round(top + y), x - start, CELL]);
        start = undefined;
      }
    }
  }
  return rows;
}

/** more() gives other rectangles that can be touched. Call the result when those changed. */
export function watchOutline({ tom, place, more, onChange }) {
  const known = new Map(); // drawing → its rows, because he always comes back to the same few
  let shown = '';
  let timer = 0;
  let lookedAt = 0;
  let sawAsleep = false;

  function look() {
    timer = 0;
    lookedAt = performance.now();
    const box = place.getBoundingClientRect();
    const drawing = `${box.left} ${box.top} ${place.querySelector('svg').innerHTML}`;
    let rows = known.get(drawing);
    if (!rows) {
      rows = rowsOf(tom, box);
      if (known.size >= REMEMBERED) known.clear();
      known.set(drawing, rows);
    }
    const all = [...rows, ...more()];
    const next = JSON.stringify(all);
    if (next === shown) return;
    shown = next;
    onChange(all);
  }

  function soon() {
    // Breathing moves him by a pixel or two, so where he can be clicked stays the same.
    const asleep = tom.asleep && !tom.settling;
    if (asleep && sawAsleep) return;
    sawAsleep = asleep;
    if (timer && performance.now() - lookedAt > LONGEST_WAIT) return;
    clearTimeout(timer);
    timer = setTimeout(look, SETTLED);
  }
  new MutationObserver(soon).observe(place, {
    subtree: true, attributes: true, childList: true, attributeFilter: ['d', 'transform', 'opacity', 'style'],
  });
  soon();
  return look;
}
