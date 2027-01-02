// The chat of a group, its files, invite links and reminders.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGroups, createPresence } from '../web/js/cloud/groups.js';
import { cleanChats, cleanLine, cleanMessage, isKind, LONGEST, MOST_MESSAGES, readChat, unread } from '../web/js/core/chat.js';
import { cleanPlanned, cleanReminders, createReminding, dueBetween, nextTime, readPlans, readReminder, timeFrom } from '../web/js/core/reminders.js';
import { createStore } from '../web/js/core/store.js';
import { inviteIn, inviteLink, readInvite, readInvited, stillInvited } from '../web/js/core/together.js';
import { createServer, mark } from './fake-cloud.js';
import { DAY, FakeStorage, HOUR, inZone, MINUTE } from './helpers.js';

const NOW = new Date('2027-01-04T10:00:00').getTime(); // a Monday
const id = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const both = { shareNow: true, shareWeek: true };
const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise(setImmediate); };
const SITE = 'https://example.com/zaker/';

test('an invite link has the code behind #, and can be pasted where a code goes', () => {
  const link = inviteLink(SITE, 'ABCDEFGH');
  assert.equal(link, `${SITE}#join=ABCD-EFGH`);
  for (const text of [link, ` ${link}\n`, `Study with me! ${link} see you`, 'abcd efgh', 'zaker://join?join=ABCD-EFGH']) assert.equal(readInvite(text), 'ABCDEFGH', text);
  assert.equal(inviteIn(link), 'ABCDEFGH');
  for (const other of [SITE, `${SITE}#join=`, `${SITE}#join=<img>`, `${SITE}#id_token=x&state=y`, 'ABCDEFGH']) assert.equal(inviteIn(other), undefined, other);
});

test('an invitation waits an hour for someone who signs in first', () => {
  const data = readInvited({ invite: 'ABCDEFGH', at: NOW });
  assert.equal(stillInvited(data, NOW + 50 * MINUTE), 'ABCDEFGH');
  assert.equal(stillInvited(data, NOW + 2 * HOUR), undefined);
  assert.equal(stillInvited(undefined, NOW), undefined);
  for (const bad of [null, {}, { invite: 'x', at: NOW }, { invite: 'ABCDEFGH' }]) assert.equal(readInvited(bad), undefined);
});

test('messages lose what is hidden in them, and keep what people write', () => {
  assert.equal(cleanMessage('  يلا نذاكر 👨‍👩‍👧\nPhysics?  '), 'يلا نذاكر 👨‍👩‍👧\nPhysics?');
  assert.equal(cleanMessage('a\u202Etxt.exe\u0007'), 'atxt.exe');
  assert.equal(cleanMessage('a\n\n\n\n\nb'), 'a\n\nb');
  for (const nothing of ['', ' \n ', '\u200D', '\u2800', null, 5, {}]) assert.equal(cleanMessage(nothing), '');
  const long = cleanMessage('👍'.repeat(900));
  assert.ok(long.length <= LONGEST && !/[\uD800-\uDBFF]$/.test(long), 'no half emoji');
  assert.equal(cleanLine('a\nb  c', 60), 'a b c');
});

test('only files that can’t run are shared', () => {
  for (const name of ['a.pdf', 'صفحة.DOCX', 'x.y.jpg']) assert.ok(isKind(name), name);
  for (const name of ['a.exe', 'a.pdf.exe', 'a.apk', 'a.html', 'a.svg', 'a.zip', 'a.docm', 'pdf', 'a.pdf ', '', undefined]) assert.ok(!isKind(name), String(name));
});

test('a chat from the internet is checked, sorted, and only has members in it', () => {
  const file = { id: id(7), place: '1', parts: 1, name: '../a.pdf', size: 10 };
  const list = readChat({ lists: {
    joe: [{ id: id(2), at: NOW - 1000, text: 'second' }, { id: 'x', at: NOW, text: 'no' }, null, { id: id(3), at: NOW + DAY, text: 'later' }],
    mona: [{ id: id(1), at: NOW - 2000, text: 'first' }, { id: id(4), at: NOW - 31 * DAY, text: 'old' },
      { id: id(5), at: NOW - 8 * DAY, text: '', file }, { id: id(6), at: NOW - 5, text: '', file: { ...file, name: 'a.exe' } }],
    stranger: [{ id: id(8), at: NOW, text: 'hi' }],
  } }, { who: ['joe', 'mona', 'omar'], uid: 'joe', now: NOW });
  assert.deepEqual(list.map(({ text }) => text), ['', 'first', 'second', 'later']);
  assert.equal(list[0].file.gone, true);
  assert.equal(list[0].file.name, '_a.pdf');
  assert.equal(list[3].at, NOW, 'a clock that runs ahead doesn’t stay on top');
  assert.equal(unread(list, { read: NOW - 3000 }), 1);
  assert.equal(unread(list, { read: 0, muted: true }), 0);
  for (const bad of [null, {}, { lists: 5 }, { lists: { joe: 'x' } }]) assert.deepEqual(readChat(bad, { who: ['joe'], uid: 'joe', now: NOW }), []);
  assert.deepEqual(cleanChats({ [id(1)]: { read: 'x', muted: 1 }, bad: {} }), { [id(1)]: { read: 0, muted: false } });
});

test('a reminder comes back at the same time of day, also when the clocks change', () => inZone('Africa/Cairo', () => {
  const at = new Date('2027-04-28T20:00:00').getTime();
  const local = (time) => new Date(time).toString().slice(0, 21);
  assert.equal(nextTime({ at, every: 'once' }, at - 1), at);
  assert.equal(nextTime({ at, every: 'once' }, at), undefined);
  for (let n = 0; n < 10; n += 1) assert.match(local(nextTime({ at, every: 'day' }, at + n * DAY)), /20:00$/);
  assert.equal(local(nextTime({ at, every: 'week' }, at)), 'Wed May 05 2027 20:00');
  assert.match(local(nextTime({ at, every: 'day' }, at + 4000 * DAY)), /20:00$/);
  assert.ok(nextTime({ at, every: 'week' }, at + 4000 * DAY) > at + 4000 * DAY);
}));

test('choosing a day and a time', () => {
  const pick = (day, hour) => {
    const found = timeFrom({ day, hour, minute: 30 }, NOW);
    return found && `${new Date(found.at).toString().slice(0, 21)} ${found.every}`;
  };
  assert.equal(pick('today', 20), 'Mon Jan 04 2027 20:30 once');
  assert.equal(pick('today', 9), undefined);
  assert.equal(pick('tomorrow', 9), 'Tue Jan 05 2027 09:30 once');
  assert.equal(pick('daily', 9), 'Tue Jan 05 2027 09:30 day');
  assert.equal(pick('1', 20), 'Mon Jan 04 2027 20:30 week');
  assert.equal(pick('1', 9), 'Mon Jan 11 2027 09:30 week');
  assert.equal(pick('6', 9), 'Sat Jan 09 2027 09:30 week');
});

test('reminders are checked, and each is told once', async () => {
  const one = { id: id(1), text: 'Math\n\u202Enow', at: NOW + MINUTE, every: 'day' };
  assert.equal(readReminder(one).text, 'Math now');
  for (const bad of [{ id: 'x' }, { text: ' ' }, { at: 0 }, { at: NaN }, { every: 'hour' }]) assert.equal(readReminder({ ...one, ...bad }), undefined);
  assert.equal(cleanReminders({ list: Array(30).fill(one) }).list.length, 10);
  assert.equal(cleanReminders({}), undefined);
  assert.equal(cleanPlanned(null), undefined);

  const all = { own: { list: [one] }, planned: { groups: [{ id: id(9), name: 'Exams', list: [{ ...one, id: id(2), every: 'once' }] }] } };
  assert.deepEqual(dueBetween(all, NOW, NOW + 30_000), []);
  assert.deepEqual(dueBetween(all, NOW, NOW + 2 * MINUTE).map(({ group }) => group), ['', 'Exams']);
  assert.deepEqual(dueBetween(all, NOW, NOW + 3 * HOUR), [], 'the laptop was asleep for too long');

  let time = NOW;
  let busy = false;
  const store = createStore({ storage: new FakeStorage(), events: {}, now: () => time });
  await store.set('reminders', all.own);
  await store.set('planned', all.planned);
  const told = [];
  const reminding = createReminding({ store, onDue: (due) => told.push(due.id), busy: () => busy, now: () => time, every: 0 });
  for (let i = 0; i < 20; i += 1) { time += 15_000; await reminding.look(); }
  assert.deepEqual(told, [id(1), id(2)]);
  busy = true;
  time = NOW + DAY;
  await reminding.look();
  time += 2 * MINUTE;
  await reminding.look();
  assert.equal(told.length, 2, 'not during focus');
});

test('reminders of people who left are not shown', () => {
  const one = { id: id(1), text: 'Math', at: NOW + HOUR, every: 'once' };
  const plans = { joe: [one, { ...one, id: id(2), at: NOW - HOUR }], gone: [one], mona: [{ ...one, id: id(3), at: NOW + 1 }] };
  assert.deepEqual(readPlans(plans, { who: ['joe', 'mona'], uid: 'joe', now: NOW }).map((plan) => [plan.id, plan.mine]), [[id(3), false], [id(1), true]]);
});

function people() {
  const clock = { time: NOW };
  const server = createServer(() => clock.time);
  const person = (uid) => {
    const store = createStore({ storage: new FakeStorage(), events: {}, now: () => clock.time });
    const cloud = server.connect();
    const now = () => clock.time;
    const groups = createGroups({ store, cloud, uid, mark, now });
    const self = { store, groups, all: [], chat: [] };
    groups.watch((all) => { self.all = all; }, () => {});
    const presence = createPresence({ store, cloud, uid, now, offset: () => 0 });
    presence.start(() => presence.look());
    self.follow = (group) => groups.chat.watch(group, (data) => { self.chat = groups.chat.read(data, self.all[0]?.members.map((member) => member.uid) ?? []); }, () => {});
    return self;
  };
  return { server, person, clock };
}
async function pair() {
  const world = people();
  const [joe, mona] = [world.person('joe'), world.person('mona')];
  const group = await joe.groups.create('Exams', 'Joe', both);
  await settle();
  await mona.groups.join(joe.all[0].invite, 'Mona', both);
  await settle();
  joe.follow(group);
  mona.follow(group);
  return { ...world, joe, mona, group };
}

test('friends write to each other, and take messages back', async () => {
  const { joe, mona, group, clock } = await pair();
  await joe.groups.chat.send(group, 'Hi');
  clock.time += 1000;
  await mona.groups.chat.send(group, 'Hello');
  assert.equal(await joe.groups.chat.send(group, '  '), undefined);
  await settle();
  assert.deepEqual(joe.chat.map(({ by, text }) => `${by}: ${text}`), ['joe: Hi', 'mona: Hello']);
  assert.deepEqual(mona.chat.map(({ mine }) => mine), [false, true]);
  await joe.groups.chat.remove(group, joe.chat[0]);
  await settle();
  assert.deepEqual(mona.chat.map(({ text }) => text), ['Hello']);
  for (let i = 0; i < MOST_MESSAGES + 5; i += 1) { clock.time += 1; await joe.groups.chat.send(group, String(i)); }
  await settle();
  assert.equal(mona.chat.filter(({ by }) => by === 'joe').length, MOST_MESSAGES);
});

test('a file goes to the group, whole, and two at a time', async () => {
  const { joe, mona, group, server, clock } = await pair();
  const bytes = Uint8Array.from({ length: 1_200_000 }, (_, i) => i % 251);
  const share = async (name) => joe.groups.chat.send(group, '', await joe.groups.chat.share(group, { name, bytes }));
  await share('Chapter 1.pdf');
  await settle();
  assert.deepEqual(await mona.groups.chat.open(mona.chat[0]), bytes);
  await share('b.pdf');
  await assert.rejects(share('c.pdf'), { problem: 'shared-places' });
  await assert.rejects(share('c.exe'), { problem: 'file-kind' });
  await settle();
  const first = mona.chat.find(({ file }) => file.name === 'Chapter 1.pdf');
  await joe.groups.chat.remove(group, first);
  await share('c.pdf');
  await assert.rejects(mona.groups.chat.open(first), { problem: 'file-gone' }, 'another one has its place');
  clock.time += 8 * DAY;
  await joe.groups.chat.tidy();
  assert.ok(![...server.documents.keys()].some((path) => path.includes('/shared/')));
});

test('reminders of a group reach every device, and leave with their maker', async () => {
  const { joe, mona, group, server } = await pair();
  const plan = (n) => ({ text: `Math ${n}`, at: NOW + n * HOUR, every: 'week' });
  for (const n of [1, 2, 3]) assert.equal(await mona.groups.addPlan(group, plan(n)), true);
  assert.equal(await mona.groups.addPlan(group, plan(4)), false);
  await settle();
  assert.equal(joe.all[0].plans.length, 3);
  assert.deepEqual((await joe.store.get('planned')).groups.map(({ name, list }) => [name, list.length]), [['Exams', 3]]);
  await mona.groups.removePlan(group, joe.all[0].plans[0].id);
  await mona.groups.chat.send(group, 'bye');
  await mona.groups.leave(group);
  await settle();
  assert.equal(joe.all[0].plans.length, 0);
  assert.deepEqual(server.documents.get(`groups/${group}/chat/log`), { lists: {} });
  assert.deepEqual(await mona.store.get('planned'), { groups: [] });
  await joe.groups.leave(group);
  assert.equal(server.documents.size, 0, 'nothing stays behind');
});

test('someone who was removed leaves no messages, and a new link ends the old one', async () => {
  const { joe, mona, group, person } = await pair();
  await mona.groups.chat.send(group, 'spam');
  await joe.groups.remove(group, 'mona', { block: true });
  await settle();
  assert.deepEqual(joe.chat, []);
  const old = joe.all[0].invite;
  await joe.groups.renew(group);
  await settle();
  const omar = person('omar');
  assert.equal(await omar.groups.join(old, 'Omar', both), undefined);
  assert.equal(await omar.groups.join(joe.all[0].invite, 'Omar', both), group);
});
