// Where the close button of a tab probably is. Browsers don't tell, so this is worked out from the
// sizes of the window and the page, and from the tabs. It only decides where Tom's paw points: the tab
// itself is closed by its ID. All numbers are measured in Chrome 159 and Firefox 162.

/** What a window has around it that can't be seen, such as its shadow. The browser counts it as the window. */
const AROUND = {
  win: { normal: [8, 0, 8], maximized: [8, 8, 8] }, // at each side, above, below
  linux: { normal: [16, 10, 32], maximized: [0, 0, 0] },
};
const ROW = 20; // the middle of a row of tabs, from its top
const CROSS = 20; // from the end of a tab to the middle of its button
const PITCH = 32; // from one tab to the next when they are below each other
const NARROW = 56; // the tab in front never gets narrower than this in Chrome, and the others do
const PINNED = 40;
const LOOKS = {
  // before and after: what else is in the row. first: the first tab in a list, from the top of the list.
  chrome: { widest: 238, narrowest: 0, before: 38, after: { win: 220, linux: 180 }, cross: 28, first: 70, small: 136, pins: 41 },
  firefox: { widest: 225, narrowest: 76, before: 6, after: { win: 240, linux: 95 }, cross: 26, first: 22, small: 22, pins: 44 },
};
const SMALL = 40; // a list this narrow or narrower is not a list of tabs
const ICONS = 100; // a narrower list only shows icons
const PANEL = 300; // anything wider can also be a panel beside the page
const TOOLS = 84; // without a row of tabs, less than this is above the page

/**
 * window and tabs come from the browser. ratio is how many pixels of the screen make one of its own, and
 * origin is where the page starts on the screen, which only Firefox knows. Gives the pixels of the screen.
 */
export function tabButton(window, tabs, tab, { system = 'linux', firefox = false, mirrored = false, ratio = 1, origin } = {}) {
  const look = LOOKS[firefox ? 'firefox' : 'chrome'];
  const state = window.state === 'normal' || !window.state ? 'normal' : 'maximized';
  let [side, above, below] = AROUND[system]?.[state] ?? [0, 0, 0];
  // Firefox on Linux leaves out its shadow.
  if (firefox && system !== 'win') [side, above, below] = [0, 0, 0];
  const left = window.left + side;
  const top = window.top + above;
  const width = window.width - 2 * side;
  const height = window.height - above - below;

  const shown = tabs.filter(({ hidden }) => !hidden).sort((a, b) => a.index - b.index);
  const pinned = shown.filter((one) => one.pinned).length;
  const at = Math.max(0, shown.findIndex(({ id }) => id === tab.id));
  const beside = tab.width ? width - tab.width : 0;
  const over = origin ? origin[1] - top : height - (tab.height ?? height);
  const list = beside > SMALL && (origin && !mirrored ? origin[0] - left > SMALL : beside <= PANEL || over < TOOLS);

  let along;
  let down;
  if (list) {
    const small = beside < ICONS;
    const columns = small ? 1 : Math.max(1, Math.floor((beside - 20) / 36));
    const rows = Math.ceil(pinned / columns);
    const row = tab.pinned ? Math.floor(at / columns) : at - pinned;
    // A group has its name above it.
    const groups = new Set(shown.slice(0, at + 1).map(({ groupId }) => groupId).filter((id) => id > -1)).size;
    along = small ? beside / 2 : beside - look.cross;
    down = (firefox ? over : 0) + look[small ? 'small' : 'first'] + (tab.pinned || !rows ? 0 : look.pins + (rows - 1) * 36) + row * PITCH + groups * 35;
    down = Math.min(down, height - 68); // a long list scrolls to the tab in front
  } else {
    const room = width - look.before - (look.after[system] ?? look.after.linux) - pinned * PINNED;
    const others = shown.length - pinned - 1;
    const even = Math.min(look.widest, Math.max(look.narrowest, room / (others + 1)));
    const narrow = even < NARROW;
    const wide = narrow ? Math.max(0, room - NARROW) / others : even;
    const start = look.before + pinned * PINNED + (at - pinned) * wide;
    along = tab.pinned ? look.before + (at + 0.5) * PINNED : start + (narrow ? NARROW - CROSS : wide - CROSS);
    along = Math.min(width - 24, Math.max(24, along));
    // In Firefox a title of the system can be above the tabs, so count from the page.
    down = origin ? Math.max(ROW, over - 55) : ROW;
  }
  return [left + (mirrored ? width - along : along), top + down].map((value) => Math.round(value * ratio));
}
