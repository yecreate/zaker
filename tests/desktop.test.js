// The parts of the desktop app that don't need the program around them.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { WORDS } from '../desktop/page/words.js';
import { days } from '../web/js/core/week.js';
import { createStore } from '../web/js/core/store.js';
import en from '../web/js/lang/en.js';
import { FakeStorage } from './helpers.js';

test('Both languages have the same texts, with the same values', () => {
  assert.deepEqual(Object.keys(WORDS.ar), Object.keys(WORDS.en));
  const values = (text) => [...JSON.stringify(text).matchAll(/\{(\w+)\}/g)].map(([, name]) => name);
  for (const [key, text] of Object.entries(WORDS.en)) {
    assert.equal(en[key], undefined, `${key} exists already`);
    for (const name of values(text)) {
      if (name !== 'count') assert.ok(values(WORDS.ar[key]).includes(name), `${key} lacks ${name}`);
    }
  }
});

test('The focus of the last 7 days', () => {
  const now = new Date(2026, 11, 31, 15).getTime();
  const entry = (id, day, outcome, minutes) => ({ id, day, outcome, startedAt: 1, endedAt: 1 + minutes * 60_000 });
  const week = days([
    entry('a', '2026-12-31', 'finished', 25), entry('b', '2026-12-31', 'finished', 50), entry('b', '2026-12-31', 'finished', 50),
    entry('c', '2026-12-31', 'quit', 10), entry('d', '2026-12-25', 'finished', 25), entry('e', '2026-12-24', 'finished', 25),
  ], now);
  assert.equal(week.length, 7);
  assert.deepEqual(week.at(-1), { day: '2026-12-31', time: 75 * 60_000, sessions: 2, stepIns: 0 });
  assert.deepEqual(week[0], { day: '2026-12-25', time: 25 * 60_000, sessions: 1, stepIns: 0 });
});

test('A copy takes the history, settings and cat to another computer', async () => {
  const source = (await readFile(new URL('../desktop/page/move.js', import.meta.url), 'utf8'))
    .replace(/\.\/web\/js\/core\/(store|tasks)\.js/g, (_, name) => new URL(`../web/js/core/${name}.js`, import.meta.url).href);
  const { pack, unpack } = await import(`data:text/javascript,${encodeURIComponent(source)}`);
  const entry = (id, outcome = 'finished') => ({ id, startedAt: 1, endedAt: 2, outcome, day: '2026-12-31' });
  const open = () => createStore({ storage: new FakeStorage(), events: {} });
  const [mint, windows] = [open(), open()];
  await mint.add('history', entry('a'));
  await mint.add('history', entry('b'));
  await mint.set('settings', { focusMinutes: 40, breakMinutes: 10, language: 'ar', calmTom: true });
  await mint.set('rules', { mode: 'default', blocked: ['app:steam'], allowed: [] });
  await mint.add('earned', { id: 'first', at: 5 });
  await mint.set('rewards', { prop: 'none', room: 'none', seenLevel: 3 });
  await mint.set('login', { secret: 'keep this here' });
  await windows.add('history', entry('b', 'quit'));
  await windows.set('rewards', { prop: 'none', room: 'none', seenLevel: 5 });

  const copy = await pack(mint);
  assert.doesNotMatch(copy, /login|keep this here/);
  assert.equal(await unpack(windows, copy), 1);
  assert.equal(await unpack(windows, copy), 0, 'twice changes nothing');
  assert.deepEqual((await windows.list('history')).map(({ id, outcome }) => [id, outcome]).sort(), [['a', 'finished'], ['b', 'quit']]);
  assert.equal((await windows.get('settings')).focusMinutes, 40);
  assert.deepEqual(await windows.list('earned'), [{ id: 'first', at: 5 }]);
  assert.equal((await windows.get('rewards')).seenLevel, 5);
  assert.equal(await windows.get('rules'), undefined, 'apps have other names there');

  for (const wrong of ['', 'null', '[]', '{"zaker":2,"history":[]}', '{"zaker":1}']) assert.equal(await unpack(windows, wrong), undefined);
  assert.equal(await unpack(windows, '{"zaker":1,"history":[{"id":5}],"settings":7,"cat":{"x":1}}'), 0);
  assert.equal((await windows.get('settings')).focusMinutes, 40);
});
