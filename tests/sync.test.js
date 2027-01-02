// One account on several devices, with a stand-in for the server.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createSync, keepsFirst, link, unlink } from '../web/js/cloud/sync.js';
import { TOM } from '../web/js/core/cat-config.js';
import { createFocus } from '../web/js/core/focus.js';
import { breakId } from '../web/js/core/rounds.js';
import { createStore, RECORDS } from '../web/js/core/store.js';
import { addTask, NO_TASKS, openTasks } from '../web/js/core/tasks.js';
import { createServer, mark } from './fake-cloud.js';
import { createComputer, DAY, HOUR, MINUTE, SECOND } from './helpers.js';

const START = '2027-01-04T10:00:00';
const settle = async () => { for (let i = 0; i < 60; i += 1) await new Promise(setImmediate); };

function world() {
  const clock = { time: new Date(START).getTime() };
  const server = createServer(() => clock.time);
  const devices = [];

  async function device(platform = 'web', { behind = 0, uid = 'joe', prepare = async () => {} } = {}) {
    const computer = createComputer(clock.time - behind);
    const now = () => computer.wall;
    const store = createStore({ storage: computer.storage, events: {}, now });
    const focus = createFocus({ store, now, tick: () => computer.steady });
    const cloud = server.connect();
    await prepare({ store, focus, computer });
    const timers = [];
    const self = { computer, store, focus, cloud, gone: null, replaced: null, push: undefined, woke: 0 };
    self.link = (options) => link({ store, cloud, uid, name: platform, platform, now: mark.NOW, ...options });
    self.start = async () => {
      self.sync = createSync({
        store, cloud, platform, now, account: await store.get('account'), serverTime: mark.NOW,
        later: (action) => { timers.push(action); return timers.length; },
        onChange: () => focus.check(),
        onGone: (why) => { self.gone = why; },
        onReplaced: (cat) => { self.replaced = cat; },
        push: async () => self.push,
        onSession: () => { self.woke += 1; },
      });
      self.sync.start();
      await settle();
    };
    self.online = async (online) => {
      cloud.setOnline(online);
      if (online) for (const action of timers.splice(0)) action();
      await settle();
    };
    self.session = () => focus.state().session;
    self.history = () => store.list('history');
    self.id = async () => (await store.get('account')).device;
    await self.link();
    await self.start();
    devices.push(self);
    return self;
  }
  async function pass(time, step = 10 * SECOND) {
    for (let done = 0; done < time; done += step) {
      clock.time += step;
      for (const { computer } of devices) computer.pass(step);
      await Promise.all(devices.map(({ focus }) => focus.check()));
    }
    await settle();
  }
  /** Hold for 10 seconds, wait for 60. */
  async function quit(one) {
    one.focus.holdQuit();
    await pass(71 * SECOND, SECOND);
  }
  const read = (path) => server.documents.get(`users/joe/${path}`);
  return { server, device, pass, quit, read, clock };
}

test('one Start reaches every device, and they all finish at the same time', async () => {
  const { device, pass } = world();
  const [laptop, phone, tablet] = [await device('linux'), await device('android'), await device('android')];
  const session = await laptop.focus.start('focus', 25 * MINUTE);
  await settle();
  for (const one of [phone, tablet]) {
    assert.equal(one.session()?.id, session.id);
    assert.equal(one.session().endsAt, session.endsAt);
  }
  await pass(25 * MINUTE);
  for (const one of [laptop, phone, tablet]) {
    assert.equal(one.session(), null);
    assert.deepEqual((await one.history()).map(({ id, outcome }) => [id, outcome]), [[session.id, 'finished']]);
    assert.equal((await one.focus.progress()).streak, 1);
  }
});

test('quitting on one device ends it everywhere, and counts once', async () => {
  const { device, pass, quit } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  await laptop.focus.start('focus', 25 * MINUTE);
  await settle();
  await pass(5 * MINUTE);
  await quit(phone);
  for (const one of [laptop, phone]) {
    assert.equal(one.session(), null);
    assert.deepEqual((await one.history()).map(({ outcome }) => outcome), ['quit']);
  }
  assert.deepEqual(await laptop.history(), await phone.history());
});

test('a session whose end arrived through the history is not left behind, or the apps would go on blocking', async () => {
  const { device, clock } = world();
  const phone = await device('android');
  const { id, startedAt } = await phone.focus.start('focus', 25 * MINUTE);
  await settle();
  await phone.store.put('history', { id, startedAt, endedAt: clock.time, outcome: 'emergency', day: '2027-01-02' });
  phone.sync.kick();
  await settle();
  assert.equal(await phone.store.get('session'), undefined);
});

test('the emergency exit works everywhere, and keeps the streak once', async () => {
  const { device, pass } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  await laptop.focus.start('focus', MINUTE);
  await settle();
  await pass(2 * MINUTE);
  await phone.focus.start('focus', 25 * MINUTE);
  await settle();
  await laptop.focus.emergencyExit();
  await settle();
  assert.equal(phone.session(), null);
  for (const one of [laptop, phone]) {
    const { streak, protection } = await one.focus.progress();
    assert.equal(streak, 1);
    assert.equal(protection.available, false);
  }
});

test('breaks are shared, and skipping one skips it everywhere', async () => {
  const { device } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  await laptop.focus.start('break', 5 * MINUTE);
  await settle();
  assert.equal(phone.session()?.kind, 'break');
  await phone.focus.skipBreak();
  await settle();
  assert.equal(laptop.session(), null);
  assert.equal(phone.session(), null);
  assert.deepEqual(await laptop.history(), []);
});

test('a device without internet joins late, and still finishes on time', async () => {
  const { device, pass } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  await phone.online(false);
  const session = await laptop.focus.start('focus', 25 * MINUTE);
  await settle();
  assert.equal(phone.session(), null);
  await pass(10 * MINUTE);
  await phone.online(true);
  assert.equal(phone.session()?.id, session.id);
  await phone.online(false);
  await pass(15 * MINUTE);
  assert.equal(phone.session(), null);
  assert.equal((await phone.history())[0].outcome, 'finished');
});

test('quitting on a phone without internet still counts, even if the laptop finished', async () => {
  const { device, pass, quit } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  await laptop.focus.start('focus', 25 * MINUTE);
  await settle();
  await phone.online(false);
  await quit(phone);
  assert.ok(laptop.session());
  await pass(25 * MINUTE);
  assert.equal((await laptop.focus.progress()).streak, 1);
  await phone.online(true);
  for (const one of [laptop, phone]) {
    assert.deepEqual((await one.history()).map(({ outcome }) => outcome), ['quit']);
    assert.equal((await one.focus.progress()).streak, 0);
  }
});

test('two sessions that started apart become the earliest one', async () => {
  const { device, pass } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  await phone.online(false);
  const first = await phone.focus.start('focus', 25 * MINUTE);
  await pass(5 * MINUTE);
  await laptop.focus.start('focus', 25 * MINUTE);
  await settle();
  await phone.online(true);
  assert.equal(laptop.session().id, first.id);
  assert.equal(phone.session().id, first.id);
  assert.deepEqual(await laptop.history(), [], 'the other one leaves no trace');
});

test('a laptop whose clock is two hours wrong still ends with the others', async () => {
  const { device, pass } = world();
  const [phone, laptop] = [await device('android'), await device('linux', { behind: 2 * HOUR })];
  await phone.focus.start('focus', 25 * MINUTE);
  await settle();
  const near = (time, expected) => assert.ok(Math.abs(time - expected) < SECOND, String(time));
  near(laptop.focus.state().timeLeft, 25 * MINUTE);
  await pass(24 * MINUTE);
  assert.ok(laptop.session());
  await pass(MINUTE + 10 * SECOND);
  assert.equal(laptop.session(), null);
  await laptop.focus.start('focus', 30 * MINUTE);
  await settle();
  near(phone.focus.state().timeLeft, 30 * MINUTE);
});

test('a device that does not join sessions keeps its own, and still shares history', async () => {
  const { device, pass, server } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  const path = `users/joe/devices/${await phone.id()}`;
  await laptop.cloud.transact([], () => [{ path, update: { joins: false } }]);
  await settle();
  await laptop.focus.start('focus', 25 * MINUTE);
  await settle();
  assert.equal(phone.session(), null);
  await pass(25 * MINUTE);
  assert.equal((await phone.history()).length, 1);
  assert.equal(server.documents.get(path).joins, false);
});

test('a fast demo stays on its own device', async () => {
  const { device, read } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  await laptop.focus.start('focus', 25 * SECOND, { demo: true });
  await settle();
  assert.equal(phone.session(), null);
  assert.equal(read('records/session'), undefined);
});

test('progress from before moves in, from every device, without loss', async () => {
  const { device, clock } = world();
  const entry = (i) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`, startedAt: clock.time - i * DAY - MINUTE, endedAt: clock.time - i * DAY,
    outcome: 'finished', day: new Date(clock.time - i * DAY).toISOString().slice(0, 10),
  });
  const withDays = (...days) => ({ prepare: async ({ store }) => { for (const i of days) await store.add('history', entry(i)); } });
  const laptop = await device('linux', withDays(1, 3));
  const phone = await device('android', withDays(2, 4));
  await settle();
  for (const one of [laptop, phone]) {
    assert.equal((await one.history()).length, 4);
    assert.equal((await one.focus.progress()).streak, 4);
  }
});

test('the account’s cat wins on a new device, and the old one is not lost', async () => {
  const { device } = world();
  const cats = [{ ...TOM, name: 'Mishmish' }, { ...TOM, name: 'Loz' }];
  const save = (cat) => ({ prepare: ({ store }) => store.set('cat', cat) });
  const laptop = await device('linux', save(cats[0]));
  const phone = await device('android', save(cats[1]));
  assert.equal((await phone.store.get('cat')).name, 'Mishmish');
  assert.equal(phone.replaced.name, 'Loz');
  await phone.store.set('cat', cats[1]);
  await settle();
  assert.equal((await laptop.store.get('cat')).name, 'Loz');
  assert.equal(laptop.replaced, null);
});

test('a change made without internet arrives later, whatever the clocks say', async () => {
  const { device } = world();
  const [laptop, phone] = [await device('linux'), await device('android', { behind: 3 * HOUR })];
  await laptop.store.set('cat', { ...TOM, name: 'One' });
  await settle();
  await phone.online(false);
  await phone.store.set('cat', { ...TOM, name: 'Two' });
  await settle();
  await phone.online(true);
  assert.equal((await laptop.store.get('cat')).name, 'Two');
  assert.equal((await phone.store.get('cat')).name, 'Two');
});

test('block lists are shared between devices of the same kind only', async () => {
  const { device } = world();
  const rules = { mode: 'default', blocked: ['app:steam'], allowed: [] };
  const [laptop, other, phone] = [await device('linux'), await device('linux'), await device('android')];
  await laptop.store.set('rules', rules);
  await settle();
  assert.deepEqual(await other.store.get('rules'), rules);
  assert.equal(await phone.store.get('rules'), undefined);
});

test('another device can not loosen the block list during focus', async () => {
  const { device, pass } = world();
  const rules = { mode: 'default', blocked: ['app:steam'], allowed: [] };
  const [laptop, other] = [await device('linux'), await device('linux')];
  await laptop.store.set('rules', rules);
  await settle();
  await laptop.focus.start('focus', 25 * MINUTE);
  await settle();
  await other.store.set('rules', { ...rules, blocked: [] });
  await settle();
  assert.deepEqual((await laptop.store.get('rules')).blocked, ['app:steam']);
  await pass(25 * MINUTE);
  assert.deepEqual((await laptop.store.get('rules')).blocked, [], 'after the session it arrives');
});

test('data from the internet is checked before it is used', async () => {
  const { device, server, clock } = world();
  const laptop = await device('linux');
  const put = async (path, data) => {
    await laptop.cloud.transact([], () => [{ path: `users/joe/${path}`, set: data }]);
    await settle();
  };
  await put('records/session', { id: '__proto__', kind: 'focus', startedAt: clock.time, endsAt: clock.time + MINUTE, over: null });
  assert.equal(laptop.session(), null);
  await put('records/session', { id: crypto.randomUUID(), kind: 'focus', startedAt: clock.time, endsAt: clock.time + 90 * DAY, over: null });
  assert.equal(laptop.session(), null);
  await put('history/2027-01', { entries: { x: { id: 'x', outcome: 'won' }, y: null } });
  assert.deepEqual(await laptop.history(), []);
  await put('records/cat', { version: 99, updatedAt: clock.time + DAY, data: { new: true } });
  await laptop.store.set('cat', { ...TOM, name: 'Loz' });
  await settle();
  assert.equal(server.documents.get('users/joe/records/cat').version, 99, 'a newer format is not written over');
});

test('once everything is the same, nothing more is written', async () => {
  const { device, server, pass } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  await laptop.focus.start('focus', 25 * MINUTE);
  await settle();
  const { writes } = server;
  await pass(20 * MINUTE);
  for (const one of [laptop, phone]) await one.sync.kick();
  assert.equal(server.writes, writes);
});

test('a removed device and a deleted account stop at once, and bring nothing back', async () => {
  const { device, server } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  const id = await phone.id();
  await laptop.cloud.transact([], () => [{ path: `users/joe/devices/${id}`, remove: true }]);
  await settle();
  assert.equal(phone.gone, 'removed');
  await laptop.cloud.transact([], () => [...server.documents.keys()].map((path) => ({ path, remove: true })));
  await settle();
  assert.equal(laptop.gone, 'deleted');
  await laptop.focus.start('focus', MINUTE);
  await settle();
  assert.equal(server.documents.size, 0);
});

test('progress never moves from one account to another', async () => {
  const { device, server } = world();
  const laptop = await device('linux');
  await laptop.store.set('cat', { ...TOM, name: 'Mishmish' });
  await settle();
  laptop.sync.stop();
  await unlink({ store: laptop.store });
  assert.equal(await laptop.link({ uid: 'mona' }), 'other');
  assert.equal(server.documents.has('users/mona'), false);
  assert.equal((await laptop.store.get('cat')).name, 'Mishmish', 'nothing changes before the answer');
  assert.equal(await laptop.link({ uid: 'mona', replace: true }), 'linked');
  assert.equal(await laptop.store.get('cat'), undefined);
  assert.equal(await laptop.link({ uid: 'joe', replace: true }), 'linked');
  await laptop.start();
  assert.equal((await laptop.store.get('cat')).name, 'Mishmish');
});

test('what was earned stays earned since the first time, and the highest level wins', { skip: !RECORDS.earned && 'no rewards here' }, async () => {
  const { device, clock } = world();
  const prepare = (at, seenLevel) => ({ prepare: async ({ store }) => {
    await store.add('earned', { id: 'first', at: clock.time - at });
    await store.set('rewards', RECORDS.rewards.read({ seenLevel }));
  } });
  const [laptop, phone] = [await device('linux', prepare(MINUTE, 2)), await device('android', prepare(HOUR, 5))];
  await settle();
  for (const { store } of [laptop, phone]) {
    assert.deepEqual(await store.list('earned'), [{ id: 'first', at: clock.time - HOUR }]);
    assert.equal((await store.get('rewards')).seenLevel, 5);
  }
});

test('the break after a focus is one break on every device, and skipping it skips it everywhere', async () => {
  const { device, pass, server } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  const { id } = await laptop.focus.startRound();
  await settle();
  assert.equal(phone.session().round, 1);
  await pass(25 * MINUTE);
  for (const one of [laptop, phone]) {
    assert.deepEqual([one.session().kind, one.session().id, one.session().round], ['break', breakId(id), 1]);
  }
  const { writes } = server;
  await pass(MINUTE);
  assert.equal(server.writes, writes, 'and then it is quiet');
  await phone.focus.skipBreak();
  await settle();
  await pass(MINUTE);
  for (const one of [laptop, phone]) {
    assert.equal(one.session(), null);
    assert.equal((await one.focus.plan()).round, 2);
    assert.equal((await one.history()).length, 1);
  }
});

test('a device that is a little late follows the break, instead of bringing the focus back', () => {
  const focus = { id: crypto.randomUUID(), kind: 'focus', startedAt: 1 };
  const rest = { id: breakId(focus.id), kind: 'break', startedAt: 5 };
  assert.equal(keepsFirst(rest, focus), true);
  assert.equal(keepsFirst(focus, rest), false);
  assert.equal(keepsFirst({ ...rest, id: crypto.randomUUID() }, focus), false);
});

test('subjects added apart are kept, and an account with older rules goes on without them', async () => {
  const { device } = world();
  const [laptop, phone] = [await device('linux'), await device('android')];
  const add = async ({ store, computer }, name) => store.set('tasks', addTask(await store.get('tasks') ?? NO_TASKS, { id: name, name, rounds: 2, now: computer.wall }));
  await phone.online(false);
  await add(laptop, 'Physics');
  await add(phone, 'History');
  await settle();
  await phone.online(true);
  for (const { store } of [laptop, phone]) {
    assert.deepEqual(openTasks(await store.get('tasks')).map(({ name }) => name).sort(), ['History', 'Physics']);
  }
  const { transact } = phone.cloud;
  phone.cloud.transact = (paths, change) => (paths.some((path) => path.endsWith('/tasks'))
    ? Promise.reject(Object.assign(new Error('refused'), { problem: 'refused' })) : transact(paths, change));
  await add(phone, 'Maths');
  await phone.store.set('cat', { ...TOM, name: 'Loz' });
  await settle();
  assert.equal((await laptop.store.get('cat')).name, 'Loz');
});

test('a session wakes phones that can be asleep, once, and only for what they can not know', async () => {
  const { server, device, pass, quit, read } = world();
  const laptop = await device('linux');
  await laptop.focus.start('focus', MINUTE);
  await settle();
  assert.equal(laptop.woke, 0, 'there is no phone to wake');
  await pass(2 * MINUTE);

  const phone = await device('android');
  phone.push = 'address';
  await phone.sync.kick();
  await settle();
  assert.equal(read(`devices/${await phone.id()}`).push, 'address');
  const { writes } = server;
  await phone.sync.kick();
  await settle();
  assert.equal(server.writes, writes, 'it is only told once');

  await laptop.focus.start('focus', 25 * MINUTE);
  await settle();
  assert.deepEqual([laptop.woke, phone.woke], [1, 0]);
  await quit(laptop);
  assert.deepEqual([laptop.woke, phone.woke], [2, 0]);

  // The phone doesn't wake itself.
  await phone.focus.start('focus', MINUTE);
  await pass(2 * MINUTE);
  assert.deepEqual([laptop.woke, phone.woke], [2, 0]);
});

test('with rules that do not know it yet, the phone syncs everything else', async () => {
  const { device, read } = world();
  const phone = await device('android');
  const { transact } = phone.cloud;
  let asked = 0;
  phone.cloud.transact = (paths, change) => transact(paths, (...found) => {
    const changes = change(...found);
    if (changes?.some(({ update }) => update?.push)) {
      asked += 1;
      throw Object.assign(new Error('refused'), { problem: 'refused' });
    }
    return changes;
  });
  phone.push = 'address';
  await phone.sync.kick();
  await settle();
  const session = await phone.focus.start('focus', 25 * MINUTE);
  await settle();
  assert.equal(asked, 1);
  assert.equal(read('records/session').id, session.id);
});
