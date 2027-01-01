// Studying together: codes, goals, and what a group may see.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createGroups, createPresence } from '../web/js/cloud/groups.js';
import { TOM } from '../web/js/core/cat-config.js';
import { shareCat } from '../web/js/core/cat-share.js';
import { createStore } from '../web/js/core/store.js';
import {
  DAILY_MOST, memberCard, newInvite, readGroup, readInvite, showInvite, weekMinutes, weekOf,
} from '../web/js/core/together.js';
import { createServer, mark } from './fake-cloud.js';
import { FakeStorage, HOUR, MINUTE } from './helpers.js';

const NOW = new Date('2027-01-04T10:00:00').getTime();
const ID = '11111111-1111-4111-8111-111111111111';
const both = { shareNow: true, shareWeek: true };
const settle = async () => { for (let i = 0; i < 20; i += 1) await new Promise(setImmediate); };

test('codes have no letters that look alike, and survive being typed or pasted', () => {
  const code = newInvite();
  assert.match(code, /^[2-9A-HJKMNP-Z]{8}$/);
  assert.equal(readInvite(showInvite(code)), code);
  assert.equal(readInvite(` \u200E${showInvite(code).toLowerCase()}\n`), code);
  for (const bad of ['', 'ABCD', 'ABCD-EFG0', 'ABCDEFGHJ', undefined, null, {}]) assert.equal(readInvite(bad), undefined);
});

test('weeks start on Saturday, across months and years', () => {
  assert.equal(weekOf('2027-01-02'), '2027-01-02');
  assert.equal(weekOf('2027-01-01'), '2026-12-26');
  assert.equal(weekOf('2027-01-08'), '2027-01-02');
});

test('only finished focus counts for the goal, and only so much in one day', () => {
  const entry = (outcome, hours, day) => ({ id: `${day}${hours}${outcome}`, outcome, startedAt: 0, endedAt: hours * HOUR, day });
  const history = [
    entry('finished', 1, '2027-01-04'), entry('quit', 2, '2027-01-04'), entry('finished', 2, '2027-01-01'),
    entry('finished', 5, '2027-01-03'), entry('finished', 4, '2027-01-03'),
  ];
  assert.deepEqual(weekMinutes(history, NOW), { start: '2027-01-02', minutes: 60 + DAILY_MOST });
});

test('what is not shared is not sent', () => {
  const session = { id: ID, kind: 'focus', demo: false, startedAt: NOW, endsAt: NOW + MINUTE };
  const week = { start: '2027-01-02', minutes: 30 };
  const me = { name: 'Joe', joinedAt: 1, shareNow: false, shareWeek: false };
  const hidden = memberCard({ me, session, week });
  assert.equal(hidden.now, null);
  assert.equal(hidden.week, null);
  const shown = memberCard({ me: { ...me, ...both }, session, week });
  assert.deepEqual(shown.now, { id: ID, endsAt: NOW + MINUTE });
  assert.deepEqual(Object.keys(shown).sort(), ['cat', 'joinedAt', 'name', 'now', 'shareNow', 'shareWeek', 'week']);
  for (const other of [{ ...session, demo: true }, { ...session, kind: 'break' }]) {
    assert.equal(memberCard({ me: { ...me, ...both }, session: other, week }).now, null);
  }
});

test('a group from the internet is checked before it is shown', () => {
  const group = readGroup('g', {
    name: 'Ex\u202Eams', owner: 'mona', invite: 'nope', who: ['joe', 'mona'], goal: 9e9,
    session: { id: '<img>', startedAt: NOW, endsAt: NOW + HOUR },
    members: {
      joe: null,
      mona: { name: 'x'.repeat(500), cat: 'ZAKER1-zzz', joinedAt: 'never', now: { id: ID, endsAt: NOW + 900 * HOUR }, week: { start: '2027-01-02', minutes: -5 } },
      stranger: { name: 'Not in the group' },
    },
  }, { uid: 'joe', now: NOW });
  assert.equal(group.name, 'Exams');
  assert.equal(group.invite, '');
  assert.equal(group.session, null);
  assert.equal(group.goal, 0);
  assert.equal(group.done, 0);
  assert.deepEqual(group.members.map(({ uid }) => uid), ['joe', 'mona']);
  assert.deepEqual(group.members[1].cat, TOM);
  assert.equal(group.members[1].name.length, 20);
  assert.equal(group.members[1].focusing, false);
  assert.doesNotThrow(() => readGroup('g', null, { uid: 'joe', now: NOW }));
});

function people() {
  const clock = { time: NOW };
  const server = createServer(() => clock.time);
  const person = (uid) => {
    const store = createStore({ storage: new FakeStorage(), events: {}, now: () => clock.time });
    const cloud = server.connect();
    const now = () => clock.time;
    const groups = createGroups({ store, cloud, uid, mark, now });
    const self = { store, groups, all: [] };
    groups.watch((all) => { self.all = all; }, () => {});
    const presence = createPresence({ store, cloud, uid, now, offset: () => 0 });
    presence.start(() => presence.look());
    store.onSave(() => presence.look());
    return self;
  };
  return { server, person, clock };
}

test('a group from start to end: join, study, leave', async () => {
  const { server, person, clock } = people();
  const [joe, mona] = [person('joe'), person('mona')];
  const id = await joe.groups.create('Exams', 'Joe', both);
  await settle();
  const { invite } = joe.all[0];
  assert.equal(await mona.groups.join('AAAAAAAA', 'Mona', both), undefined);
  assert.equal(await mona.groups.join(invite, 'Mona', { shareNow: true, shareWeek: false }), id);
  await settle();
  assert.deepEqual(joe.all[0].members.map(({ name }) => name), ['Joe', 'Mona']);

  const session = await joe.groups.startSession(id, 25 * MINUTE);
  assert.equal((await mona.groups.startSession(id, 50 * MINUTE)).id, session.id, 'there is one timer');
  for (const { store } of [joe, mona]) {
    await store.set('session', { id: session.id, kind: 'focus', demo: false, startedAt: NOW, endsAt: session.endsAt, seenAt: NOW });
  }
  await settle();
  assert.deepEqual(joe.all[0].members.map(({ together }) => together), [true, true]);

  clock.time += 25 * MINUTE;
  for (const { store } of [joe, mona]) {
    await store.add('history', { id: session.id, startedAt: NOW, endedAt: clock.time, outcome: 'finished', day: '2027-01-04' });
    await store.remove('session', session.id);
  }
  await settle();
  assert.equal(joe.all[0].done, 25, 'Mona does not share hers');
  assert.ok(joe.all[0].members.every(({ focusing }) => !focusing));

  await joe.groups.leave(id);
  await settle();
  assert.deepEqual(joe.all, []);
  assert.equal(mona.all[0].mine, true, 'the group goes on');
  await mona.groups.leave(id);
  assert.equal(server.documents.size, 0);
});

test('a friend who changes their cat is seen with it', async () => {
  const { person } = people();
  const joe = person('joe');
  await joe.groups.create('Exams', 'Joe', both);
  await settle();
  const cat = { ...TOM, name: 'Loz', tail: 'slim' };
  await joe.store.set('cat', cat);
  await settle();
  assert.equal(shareCat(joe.all[0].members[0].cat), shareCat(cat));
});

test('someone who was removed is out, and the old code is dead', async () => {
  const { server, person } = people();
  const [joe, mona] = [person('joe'), person('mona')];
  const id = await joe.groups.create('Exams', 'Joe', both);
  await settle();
  const { invite } = joe.all[0];
  await mona.groups.join(invite, 'Mona', both);
  await joe.groups.remove(id, 'mona', { block: true });
  await settle();
  assert.deepEqual(mona.all, []);
  assert.equal(await mona.groups.join(invite, 'Mona', both), undefined);
  assert.notEqual(joe.all[0].invite, invite);
  assert.deepEqual(server.documents.get(`groups/${id}`).blocked, ['mona']);
});
