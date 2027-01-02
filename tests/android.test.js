// The parts of the Android app that don't need a phone.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { startingRules } from '../android/page/rules.js';
import { WORDS } from '../android/page/words.js';
import { WORDS as DESKTOP } from '../desktop/page/words.js';
import en from '../web/js/lang/en.js';

const read = (path) => readFileSync(new URL(`../android/${path}`, import.meta.url), 'utf8');

test('Both languages have the same texts, with the same values', () => {
  assert.deepEqual(Object.keys(WORDS.ar), Object.keys(WORDS.en));
  const values = (text) => [...JSON.stringify(text).matchAll(/\{(\w+)\}/g)].map(([, name]) => name);
  for (const [key, text] of Object.entries(WORDS.en)) {
    for (const name of values(text)) assert.ok(values(WORDS.ar[key]).includes(name), `${key} lacks ${name}`);
  }
  const names = (path) => [...read(path).matchAll(/<string name="(\w+)"/g)].map(([, name]) => name);
  assert.deepEqual(names('app/src/main/res/values-ar/strings.xml'), names('app/src/main/res/values/strings.xml'));
});

test('Every text the pages ask for exists', () => {
  const known = { ...en, ...DESKTOP.en, ...WORDS.en };
  for (const file of ['home.html', 'tom.html', 'home.js', 'tom.js', 'phone.js']) {
    const text = read(`page/${file}`);
    const asked = [...text.matchAll(/data-i18n(?:-\w+)?="(\w+)"|\bt\('(\w+)'/g)].map(([, a, b]) => a ?? b);
    for (const key of asked) assert.ok(known[key] !== undefined, `${file}: ${key}`);
  }
});

test('Only accounts can use the internet', () => {
  const manifest = read('app/src/main/AndroidManifest.xml').replace(/<!--[\s\S]*?-->/g, '');
  assert.doesNotMatch(manifest, /READ_CONTACTS|RECORD_AUDIO|READ_SMS|ACCESSIBILITY/);
  const places = [...read('app/src/main/kotlin/io/github/yecreate/zaker/Page.kt').matchAll(/"([\w.]+\.com)"/g)].map(([, place]) => place);
  assert.deepEqual(places, ['identitytoolkit.googleapis.com', 'securetoken.googleapis.com', 'firestore.googleapis.com']);
  for (const file of readdirSync(new URL('../android/page/', import.meta.url))) {
    assert.doesNotMatch(read(`page/${file}`), /\bfetch\s*\(|XMLHttpRequest|WebSocket|sendBeacon|https?:\/\//, file);
  }
});

test('Text messages are never blocked before anyone chose', () => {
  const apps = [
    { item: 'app:com.zhiliaoapp.musically', name: 'TikTok' }, { item: 'app:x.game', name: 'X', game: true },
    { item: 'app:x.messages', name: 'Messages', game: true, messages: true }, { item: 'app:x.notes', name: 'Notes' },
  ];
  assert.deepEqual(startingRules(apps), {
    mode: 'default', blocked: ['app:com.zhiliaoapp.musically', 'app:x.game'], allowed: ['app:x.messages'],
  });
});
