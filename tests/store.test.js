import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore, RECORDS } from '../web/js/core/store.js';
import { TOM } from '../web/js/core/cat-config.js';
import { FakeStorage } from './helpers.js';

const session = { id: 'a', kind: 'focus', demo: false, startedAt: 1000, endsAt: 2000, seenAt: 1000 };
const entry = { id: 'a', startedAt: 1000, endedAt: 2000, outcome: 'finished', day: '2026-12-28' };
const open = (storage, extra) => createStore({ storage, events: {}, now: () => 5000, ...extra });
const aside = (storage) => storage.names().filter((name) => name.startsWith('zaker:aside:'));

test('saves and loads again, with a version and only under its own prefix', async () => {
  const storage = new FakeStorage();
  await open(storage).set('session', session);
  assert.deepEqual(await open(storage).get('session'), session);
  assert.deepEqual(storage.names(), ['zaker:session']);
  assert.equal(JSON.parse(storage.getItem('zaker:session')).version, 1);
});

test('older formats are upgraded step by step', async () => {
  const storage = new FakeStorage();
  storage.setItem('zaker:cat', JSON.stringify({ version: 1, data: { title: 'Mishmish' } }));
  const records = {
    cat: {
      ...RECORDS.cat,
      version: 3,
      upgrades: { 1: ({ title }) => ({ name: title }), 2: (cat) => ({ ...cat, tail: 'slim' }) },
    },
  };
  assert.deepEqual(await open(storage, { records }).get('cat'), { ...TOM, name: 'Mishmish', tail: 'slim' });
});

test('damaged and newer data is ignored, then moved aside before saving', async () => {
  for (const text of ['{oops', 'null', '{"version":1,"data":{"id":7}}', '{"version":99,"data":{"new":true}}']) {
    const storage = new FakeStorage();
    storage.setItem('zaker:session', text);
    assert.equal(await open(storage).get('session'), undefined);
    assert.equal(storage.getItem('zaker:session'), text, 'reading changes nothing');
    await open(storage).set('session', session);
    assert.deepEqual(aside(storage).map((name) => storage.getItem(name)), [text]);
    assert.deepEqual(await open(storage).get('session'), session);
  }
});

test('history only grows, and the first entry with an ID wins', async () => {
  const store = open(new FakeStorage());
  await store.add('history', entry);
  await store.add('history', { ...entry, outcome: 'quit' });
  await store.add('history', { ...entry, id: 'b' });
  assert.deepEqual((await store.list('history')).map(({ id, outcome }) => `${id} ${outcome}`), ['a finished', 'b finished']);
});

test('one damaged history entry does not hide the others', async () => {
  const storage = new FakeStorage();
  await open(storage).add('history', entry);
  storage.setItem('zaker:history:x', '???');
  assert.deepEqual(await open(storage).list('history'), [entry]);
});

test('keeps working in this tab when storage is blocked or full', async () => {
  const full = new FakeStorage();
  full.full = true;
  for (const storage of [undefined, full]) {
    const store = open(storage);
    await store.set('session', session);
    await store.add('history', entry);
    assert.deepEqual(await store.get('session'), session);
    assert.deepEqual(await store.list('history'), [entry]);
    await store.remove('session', 'a');
    assert.equal(await store.get('session'), undefined);
  }
});

test('hears about other tabs until told to stop', () => {
  const events = new EventTarget();
  let heard = 0;
  const stop = open(new FakeStorage(), { events }).subscribe(() => { heard += 1; });
  events.dispatchEvent(new Event('storage'));
  stop();
  events.dispatchEvent(new Event('storage'));
  assert.equal(heard, 1);
});

test('a session saved before demo mode existed is a real one', async () => {
  const storage = new FakeStorage();
  const { demo, ...older } = session;
  storage.setItem('zaker:session', JSON.stringify({ version: 1, data: older }));
  assert.equal((await open(storage).get('session')).demo, false);
});
