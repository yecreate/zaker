import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import en from '../web/js/lang/en.js';
import ar from '../web/js/lang/ar.js';
import { CLOUD_WORDS } from '../web/js/lang/cloud.js';
import { APPS } from '../web/js/ui/apps.js';
import { plural, preferredLanguage, t } from '../web/js/ui/i18n.js';

/** A text can have one form, or one for he and one for she. */
const forms = (text) => (typeof text === 'string' ? [text] : [text.he, text.she]);
const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort();

test('both languages have the same strings and placeholders', () => {
  assert.deepEqual(Object.keys(ar).sort(), Object.keys(en).sort());
  for (const key of Object.keys(en)) {
    const expected = placeholders(forms(en[key])[0]);
    for (const text of [...forms(en[key]), ...forms(ar[key])]) {
      assert.ok(text.trim(), `${key} is empty`);
      assert.deepEqual(placeholders(text), expected, key);
    }
  }
});

test('strings use Western digits only', () => {
  for (const [key, text] of [...Object.entries(en), ...Object.entries(ar)]) {
    for (const form of forms(text)) assert.doesNotMatch(form, /[\u0660-\u0669\u06F0-\u06F9]/, key);
  }
});

test('every key used in the page exists', () => {
  const read = (path) => readFileSync(new URL(`../web/${path}`, import.meta.url), 'utf8');
  const html = read('index.html') + read('js/ui/apps.js');
  const keys = [...html.matchAll(/data-i18n(?:-label|-placeholder)?="(\w+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 0);
  keys.push(...['desktop', 'timer', 'subjects', 'blocking', 'main'].flatMap((name) => (
    [...read(name === 'main' ? 'js/main.js' : `js/ui/${name}.js`).matchAll(/\b(?:t|say)\('(\w+)'/g)].map((m) => m[1])
  )), ...APPS.map(({ name }) => name));
  for (const key of keys) assert.ok(Object.hasOwn(en, key), key);
});

test('starting language follows browser preferences', () => {
  assert.equal(preferredLanguage(['ar-EG', 'en']), 'ar');
  assert.equal(preferredLanguage(['fr', 'ar']), 'ar');
  assert.equal(preferredLanguage(['fr']), 'en');
  assert.equal(preferredLanguage(undefined), 'en');
});

test('unknown keys fail loudly', () => {
  assert.throws(() => t('nope'), /Missing string/);
});

test('the streak has a sentence for every number', () => {
  for (const count of [0, 1, 2, 3, 11, 100]) assert.match(plural('streak', count), count ? new RegExp(`\\b${count}\\b`) : /streak/i);
});

test('accounts and groups have all their texts, in both languages', () => {
  assert.deepEqual(Object.keys(CLOUD_WORDS.ar).sort(), Object.keys(CLOUD_WORDS.en).sort());
  for (const [key, text] of Object.entries(CLOUD_WORDS.en)) {
    assert.ok(!Object.hasOwn(en, key), `${key} is there twice`);
    assert.deepEqual(placeholders(CLOUD_WORDS.ar[key]), placeholders(text), key);
    assert.doesNotMatch(CLOUD_WORDS.ar[key], /[\u0660-\u0669\u06F0-\u06F9]/, key);
  }
  const used = ['account', 'groups', 'cloud', 'sheet'].map((name) => readFileSync(new URL(`../web/js/ui/${name}.js`, import.meta.url), 'utf8')).join('');
  const keys = [...used.matchAll(/data-i18n(?:-label)?="(\w+)"|\bt\('(\w+)'|\bsay\('(\w+)'|\['(\w+)'(?:, \{\}, true)?\]|(?:text|button): '(\w+)'/g)]
    .map((match) => match.slice(1).find(Boolean));
  assert.ok(keys.length > 50);
  for (const key of keys) assert.ok(Object.hasOwn(en, key) || Object.hasOwn(CLOUD_WORDS.en, key), key);
});
