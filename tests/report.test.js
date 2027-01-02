import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { places, sendReport } from '../web/js/cloud/report.js';
import { describe, keepProblems, readProblems, withoutNames } from '../web/js/core/problems.js';
import { createStore } from '../web/js/core/store.js';
import { aboutPage, forMessage } from '../web/js/ui/report.js';

const NOW = Date.UTC(2027, 0, 31, 22, 5);
const config = { apiKey: 'k', projectId: 'p' };
const report = { platform: 'web', what: 'x'.repeat(2000), details: 'about' };

/** A store that isn't the browser's. */
function memory() {
  const saved = new Map();
  return createStore({
    now: () => NOW,
    events: {},
    storage: {
      getItem: (name) => saved.get(name) ?? null, setItem: (name, text) => saved.set(name, text), removeItem: (name) => saved.delete(name),
      key: (i) => [...saved.keys()][i], get length() { return saved.size; },
    },
  });
}

test('a report tries other places of the same day, each once', () => {
  const found = places(NOW);
  assert.equal(new Set(found).size, 8);
  for (const place of found) assert.match(place, /^2027-01-31-[0-4]\d$/);
});

test('a report takes the next place when one is used, and gives up politely', async () => {
  const asked = [];
  const answers = (...list) => async (url, { body }) => {
    asked.push(JSON.parse(body).writes[0]);
    const status = list.shift() ?? 403;
    return { ok: status === 200, status };
  };
  const now = () => NOW;
  await sendReport(config, report, { connect: answers(403, 409, 200), now });
  assert.equal(asked.length, 3);
  assert.equal(new Set(asked.map(({ update }) => update.name)).size, 3);
  assert.equal(asked[0].update.fields.what.stringValue.length, 1000);
  assert.equal(asked[0].currentDocument.exists, false);
  await assert.rejects(sendReport(config, report, { connect: answers(), now }), { problem: 'full' });
  await assert.rejects(sendReport(config, report, { connect: answers(429), now }), { problem: 'full' });
  await assert.rejects(sendReport(config, report, { connect: answers(503), now }), { problem: 'offline' });
  await assert.rejects(sendReport(config, report, { connect: async () => { throw new TypeError('no internet'); }, now }), { problem: 'offline' });
});

test('names of people are left out', () => {
  const text = withoutNames('/home/mona/.config C:\\Users\\Mona Ali\\AppData /Users/mona/x mona.ali+1@example.com');
  assert.doesNotMatch(text, /mona/i);
  assert.match(text, /\.config.*AppData.*\(email\)/);
  assert.doesNotMatch(describe(new Error('no /home/mona/file')), /mona/);
});

test('errors are kept once, and can not keep themselves going', async () => {
  const store = memory();
  const events = new EventTarget();
  keepProblems({ store, page: 'tom', events, now: () => NOW });
  const fail = async (reason) => {
    events.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason }));
    await new Promise(setImmediate);
  };
  for (let i = 0; i < 3; i += 1) await fail('the same');
  assert.deepEqual(await store.get('problems'), { entries: [{ at: NOW, text: 'tom: the same' }] });
  for (let i = 0; i < 60; i += 1) await fail(`number ${i}`);
  const { entries } = await store.get('problems');
  assert.equal(entries.length, 20);
  assert.equal(entries.at(-1).text, 'tom: number 28'); // 30 saves and then silence
  assert.equal(readProblems({ entries: 'x' }), undefined);
});

test('a report never holds what someone blocks, or who they are', async () => {
  const store = memory();
  await store.set('rules', { mode: 'strict', blocked: ['site:secret.example'], allowed: ['site:other.example'] });
  await store.set('cat', { name: 'Mishmish' });
  const view = {
    navigator: { userAgent: 'Browser 1' }, innerWidth: 10, innerHeight: 20, devicePixelRatio: 1.5, document: { documentElement: { lang: 'ar' } },
  };
  const text = await aboutPage({ store, platform: 'web', view, now: () => NOW });
  assert.match(text, /^Zaker, web, 2027-01-31 22:05 UTC\nBrowser 1\nWindow 10x20, scale 1\.5, language ar\nSession: none\nBlocking: strict\. Account: no\nErrors: none$/);
});

test('a message fits in Instagram and keeps the newest lines', () => {
  assert.equal(forMessage('Tom is gone', 'about'), 'Tom is gone\n\nabout');
  for (const what of ['', 'short', 'x'.repeat(1000)]) {
    const text = forMessage(what, `first ${'y'.repeat(20_000)} last`);
    assert.ok(text.length <= 950, String(text.length));
    assert.match(text, /first[^]*… *[^]*last$/);
  }
});

test('the apps open the same page as the website', () => {
  const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
  const files = ['web/js/ui/report.js', 'desktop/app/src/linux/mod.rs', 'desktop/app/src/windows/mod.rs', 'android/app/src/main/kotlin/io/github/yecreate/zaker/MainActivity.kt'];
  for (const file of files) assert.deepEqual(read(file).match(/https:\/\/www\.instagram[^'"]*/g), ['https://www.instagram.com/yousseffnoby/'], file);
});
