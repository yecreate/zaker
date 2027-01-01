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
  const window = { left: 100, top: 50, width: 1000 };
  const tabs = (count, more = {}) => Array.from({ length: count }, (_, index) => ({ id: index, index, ...more }));
  const at = (count, index, options) => tabButton(window, tabs(count), { id: index }, options);
  assert.ok(at(3, 0)[0] < at(3, 1)[0] && at(3, 1)[0] < at(3, 2)[0]);
  for (const count of [1, 5, 60]) {
    const [x, y] = at(count, count - 1);
    assert.ok(x > window.left && x < window.left + window.width && y > window.top && y < window.top + 40, `${count} tabs`);
  }
  const [normal, mirrored] = [at(3, 0)[0], at(3, 0, { mirrored: true })[0]];
  assert.equal(normal - window.left, window.left + window.width - mirrored);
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
