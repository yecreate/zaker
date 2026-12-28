import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import en from '../web/js/lang/en.js';
import ar from '../web/js/lang/ar.js';
import { preferredLanguage, t } from '../web/js/ui/i18n.js';

const placeholders = (text) => (text.match(/\{\w+\}/g) ?? []).sort();

test('both languages have the same strings and placeholders', () => {
  assert.deepEqual(Object.keys(ar).sort(), Object.keys(en).sort());
  for (const key of Object.keys(en)) {
    assert.ok(en[key].trim() && ar[key].trim(), `${key} is empty`);
    assert.deepEqual(placeholders(ar[key]), placeholders(en[key]), key);
  }
});

test('strings use Western digits only', () => {
  for (const [key, text] of [...Object.entries(en), ...Object.entries(ar)]) {
    assert.doesNotMatch(text, /[\u0660-\u0669\u06F0-\u06F9]/, key);
  }
});

test('every key used in the page exists', () => {
  const html = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
  const keys = [...html.matchAll(/data-i18n(?:-label)?="(\w+)"/g)].map((m) => m[1]);
  assert.ok(keys.length > 0);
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
