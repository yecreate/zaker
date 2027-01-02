// The parts of the browser extension that don't need a browser.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { nameOf, READY, siteItem, STARTING_RULES, typedRule, wholeSite } from '../extension/js/addresses.js';
import { tabButton } from '../extension/js/tab-button.js';
import { WORDS } from '../extension/js/words.js';
import { cleanRules, isBlocked } from '../web/js/core/blocker.js';
import en from '../web/js/lang/en.js';

const focus = { kind: 'focus' };
const read = (path) => readFileSync(new URL(`../extension/${path}`, import.meta.url), 'utf8');

test('addresses of tabs', () => {
  assert.equal(siteItem('https://www.Example.com/Shorts/abc/?a=1#b'), 'site:example.com/shorts/abc');
  assert.equal(siteItem('http://m.example.com:8080/'), 'site:m.example.com');
  const never = ['about:blank', 'chrome://settings', 'moz-extension://abc/page/blocked.html', 'file:///home/a.html',
    'http://localhost:3000/', 'http://192.168.1.1/', 'http://[::1]/', 'http://printer.local/', 'not an address', ''];
  for (const address of never) assert.equal(siteItem(address), undefined, address);
  assert.equal(wholeSite('site:example.com/a/b'), 'site:example.com');
  assert.equal(nameOf('site:example.com/a'), 'example.com/a');
});

test('what someone types', () => {
  assert.equal(typedRule(' example.com '), 'site:example.com');
  assert.equal(typedRule('www.example.com/Shorts/'), 'site:example.com/shorts');
  assert.equal(typedRule('https://www.example.com/watch?v=1'), 'site:example.com', 'a pasted address means the website');
  for (const text of ['', 'hello', 'two words']) assert.equal(typedRule(text), undefined, text);
});

test('the starting list blocks Shorts, not lessons', () => {
  assert.deepEqual(cleanRules(STARTING_RULES), STARTING_RULES, 'every rule is a real one');
  const blocked = (address, mode = 'default') => isBlocked(siteItem(address), { ...STARTING_RULES, mode }, focus);
  for (const address of ['https://www.youtube.com/shorts/abc', 'https://m.youtube.com/shorts/abc', 'https://www.instagram.com/', 'https://x.com/home']) {
    assert.ok(blocked(address), address);
  }
  for (const address of ['https://www.youtube.com/watch?v=1', 'https://netbox.com/', 'https://en.wikipedia.org/wiki/Cat']) assert.ok(!blocked(address), address);
  assert.ok(!blocked('https://ar.wikipedia.org/wiki/Cat', 'strict'));
  assert.ok(blocked('https://www.youtube.com/watch?v=1', 'strict'));
  assert.equal(new Set(READY.flatMap(({ items }) => items)).size, READY.flatMap(({ items }) => items).length);
});

test('where the paw points', () => {
  // The sizes that Chrome 159 and Firefox 162 gave, and where the button was on the screen.
  const near = ([x, y], [wantedX, wantedY], what) => assert.ok(Math.abs(x - wantedX) <= 8 && Math.abs(y - wantedY) <= 8, `${what}: ${x},${y}`);
  const window = { left: 100, top: 60, width: 1100, height: 650, state: 'normal' };
  const point = (count, index, page, options = {}, pinned = 0) => tabButton(
    { ...window, ...options.window },
    Array.from({ length: count }, (_, at) => ({ id: at, index: at, pinned: at < pinned, groupId: options.groups?.[at] ?? -1 })),
    { id: index, ...page }, options,
  );
  const row = { width: 1068, height: 521 };
  near(point(5, 0, row), [304, 90], 'first in a row');
  near(point(5, 4, row), [984, 90], 'last in a row');
  near(point(15, 13, row), [929, 90], 'many in a row');
  near(point(33, 31, row), [960, 90], 'very many in a row');

  const list = { width: 828, height: 561 };
  near(point(7, 5, list), [328, 300], 'in a list');
  near(point(5, 4, { width: 828, height: 527 }), [328, 268], 'in a list, with bookmarks');
  near(point(6, 4, { width: 1012, height: 561 }), [144, 334], 'in a list of icons');
  near(point(10, 8, list, {}, 4), [328, 309], 'below pinned tabs');
  near(point(13, 11, list, {}, 7), [328, 345], 'below two rows of pinned tabs');
  near(point(7, 5, list, { groups: [-1, -1, 7, 7] }), [328, 336], 'below a group');
  near(point(27, 25, list), [328, 610], 'in a long list');
  assert.deepEqual(point(7, 5, list, { ratio: 1.25 }), point(7, 5, list).map((value) => Math.round(value * 1.25)), 'larger pixels');
  assert.equal(point(7, 5, list, { mirrored: true })[0] - window.left, window.left + window.width - point(7, 5, list)[0], 'mirrored');

  const firefox = (page, origin) => ({ page, options: { firefox: true, origin } });
  const across = firefox({ width: 1090, height: 543 }, [105, 162]);
  const below = firefox({ width: 849, height: 579 }, [346, 126]);
  near(point(5, 1, across.page, across.options), [486, 107], 'in a row in Firefox');
  near(point(5, 1, below.page, below.options), [325, 180], 'in a list in Firefox');

  for (const [width, height] of [[1084, 540], [844, 580]]) for (const count of [1, 5, 60]) {
    const [x, y] = point(count, count - 1, { width, height }, { system: 'win' });
    assert.ok(x > 100 && x < 1200 && y > 60 && y < 710, `${count} tabs on Windows`);
  }
});

test('both languages have the same texts, with the same values', () => {
  assert.deepEqual(Object.keys(WORDS.ar), Object.keys(WORDS.en));
  const values = (text) => [...new Set([...JSON.stringify(text).matchAll(/\{(\w+)\}/g)].map(([, name]) => name))].sort();
  for (const [key, text] of Object.entries(WORDS.en)) {
    assert.equal(en[key], undefined, `${key} exists already`);
    assert.deepEqual(values(WORDS.ar[key]), values(text), key);
  }
});

test('it never sends anything, and never reads which key was pressed', () => {
  for (const folder of ['js', 'page']) {
    for (const name of readdirSync(new URL(`../extension/${folder}/`, import.meta.url))) {
      const text = read(`${folder}/${name}`);
      assert.doesNotMatch(text, /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|EventSource|https?:\/\/[\w-]+\./, name);
      assert.doesNotMatch(text, /\.(?:keyCode|charCode|which)\b|\bevent\.(?:key|code)\b/, name);
      assert.doesNotMatch(text, /console\.log/, name);
    }
  }
});

test('the desktop app knows this extension', () => {
  const key = read('build.mjs').match(/const KEY = '([^']+)'/)[1];
  return crypto.subtle.digest('SHA-256', Buffer.from(key, 'base64')).then((hash) => {
    const id = Buffer.from(hash).toString('hex').slice(0, 32).replace(/./g, (digit) => 'abcdefghijklmnop'[parseInt(digit, 16)]);
    const app = readFileSync(new URL('../desktop/app/src/browser.rs', import.meta.url), 'utf8');
    assert.ok(app.includes(`chrome-extension://${id}/`));
    assert.ok(app.includes(`"${read('build.mjs').match(/id: '([^']+)'/)[1]}"`));
  });
});
