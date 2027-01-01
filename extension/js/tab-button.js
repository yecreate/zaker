// Where the close button of a tab probably is. Browsers don't tell, so this is worked out from the
// window and the tabs in it. It only decides where Tom's paw points: the tab itself is closed by its ID.
const WIDEST = { chrome: 240, firefox: 225 };
const NARROWEST = 76;
const PINNED = 40;
const BEFORE = 44; // what comes before the first tab
const AFTER = 170; // the new tab button and the buttons of the window
const MIDDLE = 20; // of the row of tabs, from the top

export function tabButton({ left, top, width }, tabs, tab, { firefox = false, mirrored = false } = {}) {
  const shown = tabs.filter(({ hidden }) => !hidden).sort((a, b) => a.index - b.index);
  const pinned = shown.filter((one) => one.pinned).length;
  const room = width - BEFORE - AFTER - pinned * PINNED;
  const wide = Math.min(WIDEST[firefox ? 'firefox' : 'chrome'], Math.max(NARROWEST, room / Math.max(1, shown.length - pinned)));
  const before = shown.findIndex(({ id }) => id === tab.id) - pinned;
  const along = Math.min(width - 24, Math.max(24, BEFORE + pinned * PINNED + (before + 1) * wide - 18));
  return [Math.round(left + (mirrored ? width - along : along)), Math.round(top + MIDDLE)];
}
