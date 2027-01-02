// The parts of the desktop app that don't need the program around them.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { WORDS } from '../desktop/page/words.js';
import en from '../web/js/lang/en.js';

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

test('The focus of the last 7 days', async () => {
  // It imports from where it is served, so read it with the real place.
  const source = (await readFile(new URL('../desktop/page/statistics.js', import.meta.url), 'utf8'))
    .replace('./web/js/core/streak.js', new URL('../web/js/core/streak.js', import.meta.url).href);
  const { days } = await import(`data:text/javascript,${encodeURIComponent(source)}`);
  const now = new Date(2026, 11, 31, 15).getTime();
  const entry = (id, day, outcome, minutes) => ({ id, day, outcome, startedAt: 1, endedAt: 1 + minutes * 60_000 });
  const week = days([
    entry('a', '2026-12-31', 'finished', 25), entry('b', '2026-12-31', 'finished', 50), entry('b', '2026-12-31', 'finished', 50),
    entry('c', '2026-12-31', 'quit', 10), entry('d', '2026-12-25', 'finished', 25), entry('e', '2026-12-24', 'finished', 25),
  ], now);
  assert.equal(week.length, 7);
  assert.deepEqual(week.at(-1), { day: '2026-12-31', time: 75 * 60_000, sessions: 2 });
  assert.deepEqual(week[0], { day: '2026-12-25', time: 25 * 60_000, sessions: 1 });
});
