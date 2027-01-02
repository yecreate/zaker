// The only script that runs before the page is drawn. It starts with the right theme, so a dark one never
// begins with a bright flash, and it draws the short opening. Every opening is one of the kinds below, never
// the same one twice in a row, and its look is in css/launch.css.
//
// It never keeps anyone waiting: every press goes through it, it opens up the moment the page is ready
// (data-ready), and it is gone by itself if that takes long. Everything else about what is saved is in core/store.js.
{
  const root = document.documentElement;
  const LONGEST = 2500; // after this the page is shown as it is
  const LEAVING = 300; // as in launch.css
  // How long each kind is worth looking at. Only what lies over the page stays for that, and it covers very little.
  const KINDS = { paws: 1000, drift: 1000, yarn: 950, shutters: 560, curtain: 660, dial: 900, name: 900 };
  const SHAPES = {
    garden: '<path d="M3 21C3 9 10 3 21 3c0 11-6 18-18 18Z"/><path class="vein" d="M4 20L16 8"/>',
    sea: '<circle cx="12" cy="12" r="9"/><path class="vein" d="M7 11a5 5 0 0 1 4-4"/>',
    bloom: '<path d="M12 2c7 5 9 11 0 20C3 13 5 7 12 2Z"/><path class="vein" d="M12 8v10"/>',
    sunset: '<path d="M12 1l2.600 8.400L23 12l-8.400 2.600L12 23l-2.600-8.400L1 12l8.400-2.600Z"/>',
    paper: '<path d="M2 11L22 3l-6 18-4.500-7.500Z"/><path class="vein" d="M11.500 13.500L21 4"/>',
    night: '<path d="M12 1.500l3 7 7.500.700-5.700 5 1.700 7.400L12 17.700l-6.500 3.900 1.700-7.400-5.700-5 7.500-.700Z"/>',
  };
  const PAW = '<ellipse cx="12" cy="16" rx="5.500" ry="4.500"/><circle cx="5" cy="10.500" r="2.200"/><circle cx="9.500" cy="6.500" r="2.300"/><circle cx="14.500" cy="6.500" r="2.300"/><circle cx="19" cy="10.500" r="2.200"/>';
  const picture = (shape) => `<svg viewBox="0 0 24 24">${shape}</svg>`;

  /** What is saved under a name, or nothing: the browser may not allow it. */
  const saved = (name) => {
    try {
      return JSON.parse(localStorage.getItem(`zaker:${name}`)) ?? {};
    } catch {
      return {};
    }
  };
  const before = saved('opening'); // the last kind, and the theme for the apps, which keep their settings elsewhere
  const theme = saved('settings').data?.theme ?? before.theme;
  if (theme) root.dataset.theme = theme;

  // What the settings allow, as js/ui/animations.js put it here the last time. All of it, until someone chooses.
  const openings = typeof before.openings === 'string' ? before.openings : Object.keys(KINDS).join(' ');
  root.dataset.openings = openings;
  if (before.still === true) root.setAttribute('data-still', '');

  const any = (low, high) => low + Math.random() * (high - low);
  const choose = (list) => list[Math.floor(Math.random() * list.length)];
  const moves = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const session = saved('session').data;
  const focusing = session?.kind === 'focus' && session.endsAt > Date.now();
  const mine = Object.keys(KINDS).filter((name) => openings.split(' ').includes(name));
  // Another one than the last time, unless only one is allowed.
  const first = choose(mine.length > 1 ? mine.filter((name) => name !== before.kind) : mine);

  /** Parts with their own place and moment, which launch.css uses. */
  function parts(count, inside, about) {
    return Array.from({ length: count }, (_, n) => {
      const part = document.createElement('i');
      part.innerHTML = inside;
      for (const [name, value] of Object.entries(about(n))) part.style.setProperty(`--${name}`, value);
      return part;
    });
  }
  const DRAW = {
    /** He walks over the page, from one side to the other. */
    paws() {
      const [from, to] = [any(60, 92), any(8, 40)];
      const way = choose([1, -1]);
      const turn = way * (90 - (Math.atan2(from - to, 90) * 180) / Math.PI);
      return parts(8, picture(PAW), (n) => ({
        x: `${way > 0 ? 6 + n * 12 : 90 - n * 12}vw`, y: `${from + ((to - from) * n) / 7 + (n % 2 ? 3 : -3)}vh`, turn: `${turn}deg`, wait: `${n * 75}ms`,
      }));
    },
    /** Leaves, bubbles, petals, sparks, paper planes or stars. */
    drift: () => parts(10, picture(SHAPES[root.dataset.theme] ?? SHAPES.garden), (n) => ({
      x: `${n * 10 + any(0, 7)}vw`, y: `${any(8, 78)}vh`, turn: `${any(-60, 60)}deg`, size: `${any(5, 10)}vmin`, side: `${any(-9, 9)}vw`, wait: `${-any(0, 500)}ms`,
    })),
    yarn: () => parts(1, '<u></u><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11"/><path class="vein" d="M3 8c6-4 13-3 18 2M1.500 13c7-4 14-3 20 2M4 19c5-4 11-4 15-1M8 2c-4 6-4 14 0 20M15 2c3 6 3 13 0 20"/></svg>', () => ({
      y: `${any(30, 62)}vh`, way: choose([1, -1]),
    })),
    shutters: () => [...parts(7, '', (n) => ({ n, wait: `${n * 35}ms` })), ...parts(1, picture(PAW), () => ({}))],
    curtain: () => parts(3, '', (n) => ({ n })).map((part, n) => { if (n === 2) part.innerHTML = picture(PAW); return part; }),
    /** Twelve moments around a clock. */
    dial: () => [...parts(12, '<b></b>', (n) => ({ turn: `${n * 30}deg`, wait: `${n * 42}ms` })), ...parts(1, picture(PAW), () => ({}))],
    name() {
      const words = parts(3, '', () => ({}));
      [words[0].textContent, words[1].textContent] = ['Zaker', 'ذاكر'];
      return words;
    },
  };

  /** One opening over the page. Without a kind it is only a calm fade. */
  function draw(kind) {
    const box = document.createElement('div');
    const started = performance.now();
    let leaving = 0;
    /** Away with it, in a moment. */
    function leave() {
      box.classList.add('open', 'gone');
      clearTimeout(leaving);
      leaving = setTimeout(() => box.remove(), LEAVING);
    }
    /** The page can be seen. What lies over it may finish first, but not while someone focuses. */
    function open() {
      if (box.classList.contains('open')) return;
      if (!kind || document.body?.classList.contains('dim')) {
        leave();
        return;
      }
      box.classList.add('open');
      const cover = kind === 'shutters' || kind === 'curtain'; // these still have to open
      leaving = setTimeout(leave, cover ? KINDS[kind] : Math.max(0, KINDS[kind] - (performance.now() - started)));
    }
    box.className = kind ? 'launch' : 'launch dim';
    box.setAttribute('aria-hidden', 'true');
    if (kind) {
      box.dataset.kind = kind;
      box.append(...DRAW[kind]());
    }
    root.append(box);
    setTimeout(open, LONGEST);
    for (const name of ['pointerdown', 'keydown', 'wheel']) addEventListener(name, leave, { once: true, passive: true, capture: true });
    return { open, leave };
  }
  let shown = moves() && first ? draw(focusing ? undefined : first) : null;
  // Someone switched one on in the settings, and sees at once what it is.
  document.addEventListener('opening', ({ detail }) => {
    if (!moves() || !Object.hasOwn(KINDS, detail)) return;
    shown?.leave();
    const next = draw(detail);
    shown = next;
    setTimeout(next.open, 350);
  });

  const remember = () => {
    try {
      localStorage.setItem('zaker:opening', JSON.stringify({
        kind: first ?? before.kind, theme: root.dataset.theme, openings: root.dataset.openings, still: root.hasAttribute('data-still'),
      }));
    } catch {
      // Then the next one may be the same again.
    }
  };
  new MutationObserver((changes) => {
    if (changes.some(({ attributeName }) => attributeName === 'data-ready')) shown?.open();
    remember();
  }).observe(root, { attributeFilter: ['data-ready', 'data-theme', 'data-openings', 'data-still'] });
}
