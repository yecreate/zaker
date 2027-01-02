// The opening and the small movements: light for weak devices, never in the way, and off for who wants that.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { cleanSettings, OPENINGS, THEMES } from '../web/js/core/settings.js';
import { allowed } from '../web/js/ui/animations.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const script = read('web/js/early.js');
const css = { launch: read('web/css/launch.css'), motion: read('web/css/motion.css') };

/** Just enough of a page to run early.js in. */
function start({ saved = {}, still = false, blocked = false, random = Math.random } = {}) {
  const heard = new Map();
  let watch;
  const element = () => {
    const names = new Set();
    const attributes = new Set();
    return {
      dataset: {}, children: [], gone: false, style: { setProperty() {} },
      classList: { add: (...more) => more.forEach((name) => names.add(name)), contains: (name) => names.has(name) },
      setAttribute(name) { attributes.add(name); }, hasAttribute: (name) => attributes.has(name), append(...more) { this.children.push(...more); }, remove() { this.gone = true; },
      set className(text) { names.clear(); text.split(' ').forEach((name) => names.add(name)); },
    };
  };
  const timers = [];
  const root = element();
  const body = element();
  vm.runInNewContext(script, {
    document: { documentElement: root, body, createElement: element, addEventListener: (name, listener) => heard.set(name, listener) },
    get localStorage() {
      if (blocked) throw new Error('not allowed');
      return { getItem: (name) => saved[name] ?? null, setItem: (name, text) => { saved[name] = text; } };
    },
    matchMedia: () => ({ matches: still }),
    MutationObserver: class { constructor(listener) { watch = listener; } observe() {} },
    performance: { now: () => 0 },
    Math: Object.assign(Object.create(Math), { random }),
    addEventListener: (name, listener) => heard.set(name, listener),
    setTimeout: (run, time) => timers.push({ run, time }),
    clearTimeout: (id) => { if (id) timers[id - 1].run = () => {}; },
  });
  return {
    root, body, saved, heard, timers, get box() { return root.children.at(-1); },
    ready() { root.dataset.ready = ''; watch([{ attributeName: 'data-ready' }]); },
  };
}

test('there are several openings, and never the same one twice in a row', () => {
  const saved = {};
  const seen = [];
  for (let n = 0; n < 200; n += 1) {
    const page = start({ saved });
    page.ready();
    seen.push(page.box.dataset.kind);
  }
  assert.deepEqual([...new Set(seen)].sort(), [...OPENINGS].sort());
  assert.ok(seen.every((kind, n) => kind !== seen[n - 1]));
  for (const kind of new Set(seen)) assert.ok(css.launch.includes(`[data-kind="${kind}"]`), kind);
});

test('nothing is drawn for who wants less movement, and a session gets a calm one', () => {
  assert.equal(start({ still: true }).box, undefined);
  const session = JSON.stringify({ version: 1, data: { kind: 'focus', endsAt: Date.now() + 60_000 } });
  const { box } = start({ saved: { 'zaker:session': session } });
  assert.equal(box.children.length, 0);
  assert.ok(box.classList.contains('dim'));
});

test('it opens the moment the page is ready, and a press sends it away', () => {
  const page = start();
  assert.ok(!page.box.classList.contains('open'));
  page.ready();
  assert.ok(page.box.classList.contains('open'));
  const other = start();
  other.heard.get('pointerdown')();
  assert.ok(other.box.classList.contains('gone'));
  other.timers.at(-1).run();
  assert.ok(other.box.gone);
});

test('it opens by itself when a page takes long, and leaves at once when that page is in focus', () => {
  const slow = start();
  const [{ run, time }] = slow.timers;
  assert.ok(time <= 2500);
  run();
  assert.ok(slow.box.classList.contains('open'));
  const focusing = start();
  focusing.body.classList.add('dim');
  focusing.ready();
  assert.ok(focusing.box.classList.contains('gone'));
});

test('it works without storage, with damaged data, and starts with the saved theme', () => {
  assert.ok(start({ blocked: true }).box);
  assert.ok(start({ saved: { 'zaker:settings': '{', 'zaker:opening': 'null', 'zaker:session': '[]' } }).box);
  assert.equal(start({ saved: { 'zaker:settings': '{"data":{"theme":"night"}}' } }).root.dataset.theme, 'night');
  assert.equal(start({ saved: { 'zaker:opening': '{"theme":"sea"}' } }).root.dataset.theme, 'sea'); // the apps
  for (const theme of THEMES) assert.match(script, new RegExp(`^ {4}${theme}: '<`, 'm'));
});

test('only what is cheap to draw moves', () => {
  const cheap = ['opacity', 'transform', 'translate', 'scale', 'rotate', 'visibility', 'animation-timing-function'];
  for (const [name, text] of Object.entries(css)) {
    const frames = [...text.matchAll(/@keyframes [\w-]+ \{((?:[^{}]*\{[^{}]*\})+)\s*\}/g)].map(([, inside]) => inside);
    assert.equal(frames.length, text.split('@keyframes').length - 1, name);
    for (const inside of frames) for (const [, body] of inside.matchAll(/\{([^}]*)\}/g)) {
      for (const [, property] of body.matchAll(/([\w-]+):/g)) if (!property.startsWith('--')) assert.ok(cheap.includes(property), `${name}: ${property}`);
    }
    assert.doesNotMatch(text, /filter:|will-change/, name);
  }
  assert.match(css.launch, /^\.launch \{[^}]*pointer-events: none/m);
  assert.match(css.motion, /^@media \(prefers-reduced-motion: no-preference\) \{/m);
});

test('the website and the apps all have it', () => {
  for (const [page, web] of [['web/index.html', ''], ['android/page/home.html', 'web/'], ['desktop/page/home.html', 'web/']]) {
    const text = read(page);
    for (const part of [`src="${web}js/early.js"`, `href="${web}css/launch.css"`, `href="${web}css/motion.css"`]) assert.ok(text.includes(part), `${page}: ${part}`);
  }
});

test('all, some or none of it, as someone chose', () => {
  assert.deepEqual(allowed(cleanSettings({})), { openings: OPENINGS, touches: true });
  const some = cleanSettings({ animations: 'some', openings: ['yarn', 'paws', 'bad'], touches: false });
  assert.deepEqual(allowed(some), { openings: ['paws', 'yarn'], touches: false });
  assert.deepEqual(allowed({ ...some, animations: 'none' }), { openings: [], touches: false });
  assert.deepEqual(allowed({ ...some, animations: 'all' }), { openings: OPENINGS, touches: true });
  assert.deepEqual(cleanSettings({ animations: 'x', openings: 'paws', touches: 0 }).openings, OPENINGS);

  const opening = (about) => start({ saved: { 'zaker:opening': JSON.stringify(about) } });
  assert.equal(opening({ kind: 'yarn', openings: '', still: true }).box, undefined);
  assert.ok(opening({ still: true, openings: '' }).root.hasAttribute('data-still'));
  assert.equal(opening({ kind: 'yarn', openings: 'yarn' }).box.dataset.kind, 'yarn'); // the only one may come again
  const seen = new Set(Array.from({ length: 60 }, () => opening({ openings: 'paws dial' }).box.dataset.kind));
  assert.deepEqual([...seen].sort(), ['dial', 'paws']);
});

test('switching one on in the settings shows it, and takes the last one away', () => {
  const page = start({ saved: { 'zaker:opening': '{"openings":""}' } });
  page.ready();
  page.heard.get('opening')({ detail: 'curtain' });
  const first = page.box;
  assert.equal(first.dataset.kind, 'curtain');
  page.heard.get('opening')({ detail: 'toString' });
  assert.equal(page.box, first);
  page.heard.get('opening')({ detail: 'paws' });
  assert.ok(first.classList.contains('gone'));
  assert.equal(page.box.dataset.kind, 'paws');
});
