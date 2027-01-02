// Proves who can read and write what, against the real rules in Firebase's emulator.
// Run with: npm install && npm test   (in this folder, with Java 25)
import { readFileSync } from 'node:fs';
import test, { after, before, beforeEach } from 'node:test';
import { assertFails as refused, assertSucceeds as allowed, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where, writeBatch,
} from 'firebase/firestore';

let all;
const as = (uid) => all.authenticatedContext(uid).firestore();
const nobody = () => all.unauthenticatedContext().firestore();
const ID = '11111111-1111-4111-8111-111111111111';
const SESSION = '22222222-2222-4222-8222-222222222222';
const CODE = 'ABCDEFGH';
const card = (name, more) => ({
  name, cat: 'ZAKER1-HQ8', joinedAt: 1, shareNow: true, shareWeek: true, now: null, week: null, ...more,
});
const group = (more) => ({
  name: 'Exams', owner: 'joe', created: serverTimestamp(), invite: CODE, who: ['joe'], members: { joe: card('Joe') }, blocked: [], session: null, goal: 0, ...more,
});
function create(uid, { data = group(), id = ID, code = CODE, target = id } = {}) {
  const store = as(uid);
  const batch = writeBatch(store);
  batch.set(doc(store, 'groups', id), data);
  batch.set(doc(store, 'invites', code), { group: target });
  return batch.commit();
}
const join = (uid, { invite = CODE, more = {}, person = uid } = {}) => updateDoc(doc(as(uid), 'groups', ID), {
  who: arrayUnion(person), [`members.${person}`]: card(uid, { invite }), ...more,
});
const account = (uid) => setDoc(doc(as(uid), 'users', uid), { version: 1, created: serverTimestamp() });
const change = (uid, update) => updateDoc(doc(as(uid), 'groups', ID), update);
const session = (by, more) => ({ id: SESSION, by, startedAt: Date.now(), endsAt: Date.now() + 25 * 60_000, ...more });
/** Write without any rules, to set something up. */
const behind = (action) => all.withSecurityRulesDisabled((context) => action(context.firestore()));

before(async () => {
  all = await initializeTestEnvironment({
    projectId: 'demo-zaker', firestore: { host: '127.0.0.1', port: 8085, rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
  });
});
beforeEach(() => all.clearFirestore());
after(() => all.cleanup());

const PRIVATE = ['records/tasks', 'records/rules-linux', 'records/earned', 'records/session', 'records/cat', 'history/2027-01', 'devices/d'];
const sample = (path) => ({
  records: { version: 1, updatedAt: 1, data: {} },
  history: { entries: {} },
  devices: { name: 'Laptop', platform: 'linux', joins: true, added: serverTimestamp(), seen: serverTimestamp() },
})[path.split('/')[0]];

test('people read and write their own data only', async () => {
  await allowed(account('joe'));
  await account('mona');
  for (const path of PRIVATE) {
    await allowed(setDoc(doc(as('joe'), `users/joe/${path}`), sample(path)));
    await allowed(getDoc(doc(as('joe'), `users/joe/${path}`)));
    for (const other of [as('mona'), nobody()]) {
      await refused(getDoc(doc(other, `users/joe/${path}`)));
      await refused(setDoc(doc(other, `users/joe/${path}`), sample(path)));
      await refused(deleteDoc(doc(other, `users/joe/${path}`)));
      await refused(getDocs(collection(other, `users/joe/${path.split('/')[0]}`)));
    }
    await allowed(deleteDoc(doc(as('joe'), `users/joe/${path}`)));
  }
  await refused(getDocs(collection(as('joe'), 'users')));
  await refused(getDoc(doc(as('mona'), 'users/joe')));
  await refused(setDoc(doc(as('mona'), 'users/omar'), { version: 1, created: serverTimestamp() }));
});

test('friends in a group still can not read each other’s data', async () => {
  await account('joe');
  await create('joe');
  await join('mona');
  for (const path of PRIVATE) await refused(getDoc(doc(as('mona'), `users/joe/${path}`)));
});

test('after an account is deleted, an old device brings nothing back', async () => {
  await account('joe');
  await allowed(deleteDoc(doc(as('joe'), 'users/joe')));
  for (const path of PRIVATE) await refused(setDoc(doc(as('joe'), `users/joe/${path}`), sample(path)));
});

test('only known places can be written', async () => {
  await account('joe');
  for (const path of ['users/joe/records/other', 'users/joe/history/oops', 'users/joe/history/2027-13', 'users/joe/other/x', 'other/x']) {
    await refused(setDoc(doc(as('joe'), path), { entries: {} }));
  }
  await refused(setDoc(doc(as('joe'), 'users/joe/devices/d'), { ...sample('devices/d'), name: 'x'.repeat(61) }));
});

const LOCK = '44444444-4444-4444-8444-444444444444';
const lock = (more) => ({ version: 1, id: LOCK, salt: 'c2FsdA==', proof: 'cHJvb2Y=', created: serverTimestamp(), ...more });
const file = (more) => ({ id: ID, lock: LOCK, from: 'd', to: 'e', parts: 2, about: 'bG9ja2Vk', ready: false, sent: serverTimestamp(), ...more });

test('synced notes need a lock, and only one that still counts', async () => {
  await account('joe');
  const at = (name, uid = 'joe') => doc(as(uid), `users/joe/locked/${name}`);
  await refused(setDoc(at('note'), { lock: LOCK, data: 'x' }), 'no lock yet');
  await refused(setDoc(at('lock'), lock({ phrase: 'ABCD' })), 'the code stays on the devices');
  await refused(setDoc(at('lock'), lock({ created: new Date(0) })));
  await refused(setDoc(at('lock', 'mona'), lock()));
  await allowed(setDoc(at('lock'), lock()));
  await allowed(setDoc(at('note'), { lock: LOCK, data: 'x'.repeat(90_000) }));
  await refused(setDoc(at('note'), { lock: LOCK, data: 'x'.repeat(90_001) }));
  await refused(setDoc(at('note'), { lock: LOCK, data: 'x', text: 'open' }));
  await refused(setDoc(at('note'), { lock: ID, data: 'x' }), 'an older code');
  await refused(setDoc(at('other'), { lock: LOCK, data: 'x' }));
  for (const other of [as('mona'), nobody()]) {
    await refused(getDoc(doc(other, 'users/joe/locked/note')));
    await refused(getDocs(collection(other, 'users/joe/locked')));
    await refused(deleteDoc(doc(other, 'users/joe/locked/note')));
  }
  await allowed(getDocs(collection(as('joe'), 'users/joe/locked')));
  await allowed(deleteDoc(at('note')));
});

test('files have few places, few parts and a size, and are only for their owner', async () => {
  await account('joe');
  const at = (path, uid = 'joe') => doc(as(uid), `users/joe/files/${path}`);
  await refused(setDoc(at('1'), file()), 'no lock yet');
  await setDoc(doc(as('joe'), 'users/joe/locked/lock'), lock());
  await refused(setDoc(at('1/parts/0'), { data: 'x' }), 'no file yet');
  for (const wrong of [{ parts: 11 }, { parts: 0 }, { lock: ID }, { ready: true }, { sent: new Date(0) }, { name: 'cv.pdf' }, { about: 'x'.repeat(2001) }]) {
    await refused(setDoc(at('1'), file(wrong)), JSON.stringify(wrong));
  }
  for (const place of ['0', '4', 'x']) await refused(setDoc(at(place), file()), place);
  await refused(setDoc(at('1', 'mona'), file()));
  for (const place of ['1', '2', '3']) await allowed(setDoc(at(place), file()));
  await refused(setDoc(at('1'), file()), 'this place is taken');

  await allowed(setDoc(at('1/parts/0'), { data: 'x'.repeat(700_000) }));
  await refused(setDoc(at('1/parts/1'), { data: 'x'.repeat(700_001) }));
  await refused(setDoc(at('1/parts/1'), { data: 'x', more: 1 }));
  await refused(setDoc(at('1/parts/2'), { data: 'x' }), 'this file has 2 parts');
  await refused(setDoc(at('1/parts/10'), { data: 'x' }));
  await refused(setDoc(at('1/parts/1', 'mona'), { data: 'x' }));
  await refused(updateDoc(at('1'), { ready: true, parts: 9 }));
  await allowed(updateDoc(at('1'), { ready: true }));
  await refused(setDoc(at('1/parts/0'), { data: 'y' }), 'complete');
  await refused(updateDoc(at('1'), { ready: false }));
  for (const other of [as('mona'), nobody()]) {
    for (const path of ['1', '1/parts/0']) {
      await refused(getDoc(doc(other, `users/joe/files/${path}`)));
      await refused(deleteDoc(doc(other, `users/joe/files/${path}`)));
    }
  }
  for (const path of ['1/parts/0', '1']) await allowed(deleteDoc(at(path)));
  await refused(setDoc(at('1/parts/0'), { data: 'x' }), 'the file is gone');
});

test('after an account is deleted, no note or file comes back', async () => {
  await account('joe');
  await setDoc(doc(as('joe'), 'users/joe/locked/lock'), lock());
  await deleteDoc(doc(as('joe'), 'users/joe'));
  await refused(setDoc(doc(as('joe'), 'users/joe/locked/lock'), lock()));
  await refused(setDoc(doc(as('joe'), 'users/joe/files/1'), file()));
});

test('a group starts with its maker alone, and its own code', async () => {
  await allowed(create('joe'));
  const id = ID.replaceAll('1', '3');
  const other = { id, code: 'ZZZZZZZZ' };
  await refused(create('mona', other), 'for someone else');
  await refused(create('joe', { ...other, data: group() }), 'the code of another group');
  await refused(create('joe', { ...other, data: group({ invite: 'ZZZZZZZZ', who: ['joe', 'mona'] }) }));
  await refused(create('joe', { ...other, data: group({ invite: 'ZZZZZZZZ', extra: 1 }) }));
  await refused(create('joe', { ...other, data: group({ invite: 'ZZZZZZZZ', members: { joe: card('J', { now: { app: 'tiktok' } }) } }) }));
  await refused(create('joe', { id, code: CODE }), 'taking over a code');
  await allowed(create('joe', { ...other, data: group({ invite: 'ZZZZZZZZ' }) }));
});

test('codes can be looked up but not listed, and groups are only for members', async () => {
  await create('joe');
  await allowed(getDoc(doc(as('mona'), 'invites', CODE)));
  await refused(getDoc(doc(nobody(), 'invites', CODE)));
  await refused(getDocs(collection(as('mona'), 'invites')));
  await refused(getDoc(doc(as('mona'), 'groups', ID)));
  await refused(getDocs(collection(as('mona'), 'groups')));
  await allowed(getDocs(query(collection(as('mona'), 'groups'), where('who', 'array-contains', 'mona'))));
  await refused(getDocs(query(collection(as('mona'), 'groups'), where('who', 'array-contains', 'joe'))));
});

test('joining needs the code, and adds only yourself', async () => {
  await create('joe');
  await refused(join('mona', { invite: 'ZZZZZZZZ' }));
  await refused(join('mona', { person: 'omar' }));
  await refused(join('mona', { more: { owner: 'mona' } }));
  await refused(join('mona', { more: { 'members.joe.name': 'Hacked' } }));
  await allowed(join('mona'));
  await allowed(getDoc(doc(as('mona'), 'groups', ID)));
});

test('a group has at most 8 people', async () => {
  await create('joe');
  for (let i = 2; i <= 8; i += 1) await allowed(join(`friend${i}`));
  await refused(join('friend9'));
});

test('members change their own card only', async () => {
  await create('joe');
  await join('mona');
  await join('omar');
  await allowed(change('mona', { 'members.mona': card('Mona', { now: { id: SESSION, endsAt: 5 }, week: { start: '2027-01-02', minutes: 30 } }) }));
  await refused(change('mona', { 'members.joe': card('Silly') }));
  await refused(change('joe', { 'members.mona': card('Silly') }), 'not even the owner');
  await refused(change('mona', { 'members.mona': card('Mona', { shareNow: false, now: { id: SESSION, endsAt: 5 } }) }));
  await refused(change('mona', { 'members.mona': card('Mona', { distractedBy: 'tiktok' }) }));
  await refused(change('mona', { 'members.mona': card('Mona', { week: { start: '2027-01-02', minutes: 99999 } }) }));
  await refused(change('mona', { 'members.mona': card('Mona', { cat: '<svg onload=x>' }) }));
  await refused(change('mona', { 'members.mona': deleteField() }), 'leaving needs both parts');
  for (const update of [{ name: 'Mine' }, { goal: 10 }, { owner: 'mona' }, { blocked: ['joe'] }, { who: ['mona'] }, { invite: 'ZZZZZZZZ' }]) {
    await refused(change('mona', update));
  }
  await refused(change('mona', { who: arrayRemove('omar'), 'members.omar': deleteField() }));
});

test('one timer: every member can start it, nobody can change it while it runs', async () => {
  await create('joe');
  await join('mona');
  await refused(change('omar', { session: session('omar') }));
  await refused(change('mona', { session: session('joe') }));
  await refused(change('mona', { session: session('mona', { endsAt: Date.now() + 4 * 60 * 60_000 }) }));
  await refused(change('mona', { session: session('mona', { startedAt: Date.now() - 60 * 60_000 }) }));
  await allowed(change('mona', { session: session('mona') }));
  await refused(change('joe', { session: session('joe') }));
  await refused(change('mona', { session: null }));
  await behind((store) => updateDoc(doc(store, 'groups', ID), { 'session.endsAt': Date.now() - 1 }));
  await allowed(change('joe', { session: session('joe') }));
});

test('leaving, and passing the group on', async () => {
  await create('joe');
  await join('mona');
  await join('omar');
  await allowed(change('omar', { who: arrayRemove('omar'), 'members.omar': deleteField() }));
  await refused(getDoc(doc(as('omar'), 'groups', ID)));
  const out = { who: arrayRemove('joe'), 'members.joe': deleteField() };
  await refused(change('joe', out), 'a group always has an owner');
  await refused(change('joe', { ...out, owner: 'omar' }));
  await refused(deleteDoc(doc(as('joe'), 'groups', ID)), 'others are still in it');
  await allowed(change('joe', { ...out, owner: 'mona' }));
  const store = as('mona');
  const batch = writeBatch(store);
  batch.delete(doc(store, 'invites', CODE));
  batch.delete(doc(store, 'groups', ID));
  await allowed(batch.commit());
});

test('the owner removes and blocks, and the old code stops working', async () => {
  await create('joe');
  await join('mona');
  const remove = (uid) => {
    const store = as(uid);
    const batch = writeBatch(store);
    batch.delete(doc(store, 'invites', CODE));
    batch.set(doc(store, 'invites', 'NEWCDE23'), { group: ID });
    batch.update(doc(store, 'groups', ID), {
      who: arrayRemove('mona'), 'members.mona': deleteField(), invite: 'NEWCDE23', blocked: arrayUnion('mona'),
    });
    return batch.commit();
  };
  await refused(remove('mona'));
  await refused(deleteDoc(doc(as('mona'), 'invites', CODE)));
  await refused(deleteDoc(doc(as('joe'), 'invites', CODE)), 'a group always has a code');
  await allowed(remove('joe'));
  await refused(join('mona'));
  await refused(join('mona', { invite: 'NEWCDE23' }), 'blocked, even with the new code');
  await allowed(join('omar', { invite: 'NEWCDE23' }));
  await allowed(change('joe', { name: 'Finals', goal: 600 }));
  await refused(change('joe', { goal: 99999 }));
  await refused(change('joe', { blocked: [] }));
});

const today = () => new Date().toISOString().slice(0, 10);
const report = (more) => ({ platform: 'android', what: 'Tom is gone', details: 'Zaker', time: serverTimestamp(), ...more });
const send = (place, more, store = nobody()) => setDoc(doc(store, 'reports', place), report(more));

test('everyone can send a report, and nobody can read, change or delete one', async () => {
  const place = `${today()}-07`;
  await allowed(send(place));
  await allowed(send(`${today()}-49`, {}, as('joe')));
  for (const store of [nobody(), as('joe')]) {
    await refused(getDoc(doc(store, 'reports', place)));
    await refused(getDocs(collection(store, 'reports')));
    await refused(send(place, { what: 'other' }, store));
    await refused(updateDoc(doc(store, 'reports', place), { what: 'other' }));
    await refused(deleteDoc(doc(store, 'reports', place)));
  }
});

test('a day has 50 places for reports, and other days have none', async () => {
  const day = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  for (const place of [`${today()}-50`, `${today()}-7`, `${today()}-007`, today(), 'x', `${day(1)}-07`, `${day(-1)}-07`, `${day(365)}-07`]) await refused(send(place));
});

test('a report has a size, and nothing else in it', async () => {
  const place = `${today()}-01`;
  for (const more of [
    { what: 'x'.repeat(1001) }, { details: 'x'.repeat(20_001) }, { platform: 'toaster' }, { what: 5 }, { details: { a: 1 } },
    { time: new Date(0) }, { more: 'x' },
  ]) await refused(send(place, more));
  await allowed(send(place, { what: 'ع'.repeat(1000), details: 'ع'.repeat(20_000) }));
});

/* ---------- Chat, reminders and files in a group ---------- */

const id = (n) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const message = (n, more) => ({ id: id(n), at: Date.now(), text: `message ${n}`, ...more });
const log = (uid) => doc(as(uid), 'groups', ID, 'chat', 'log');
async function friends() {
  for (const uid of ['joe', 'mona', 'omar']) await account(uid);
  await create('joe');
  await join('mona');
  await join('omar');
}

test('only members read and write the chat', async () => {
  await friends();
  await refused(getDoc(log('layla')));
  await refused(setDoc(log('layla'), { lists: { layla: [message(1)] } }));
  await refused(setDoc(log('mona'), { lists: { joe: [message(1)] } }), 'in the name of someone else');
  await refused(setDoc(log('mona'), { lists: { mona: [message(1), message(2)] } }));
  await allowed(setDoc(log('mona'), { lists: { mona: [message(1)] } }));
  await allowed(getDoc(log('joe')));
  await refused(getDoc(doc(nobody(), 'groups', ID, 'chat', 'log')));
  await refused(setDoc(doc(as('joe'), 'groups', ID, 'chat', 'other'), { lists: { joe: [message(1)] } }));
  await allowed(updateDoc(log('joe'), { 'lists.joe': [message(2)] }));
  await allowed(change('omar', { who: arrayRemove('omar'), 'members.omar': deleteField() }));
  await refused(getDoc(log('omar')), 'after leaving');
});

test('a message goes at the end of your own list, and has a size', async () => {
  await friends();
  const first = message(1);
  await setDoc(log('mona'), { lists: { mona: [first] } });
  await refused(updateDoc(log('joe'), { 'lists.mona': [first, message(2)] }));
  await refused(updateDoc(log('mona'), { 'lists.mona': [{ ...first, text: 'changed' }, message(2)] }));
  await refused(updateDoc(log('mona'), { 'lists.mona': [message(2), first] }));
  for (const wrong of [{ text: '' }, { text: 'x'.repeat(501) }, { text: 5 }, { at: Date.now() + 600_000 }, { at: 1 }, { more: 1 }, { file: { name: 'x' } }]) {
    await refused(updateDoc(log('mona'), { 'lists.mona': [first, message(2, wrong)] }), JSON.stringify(wrong));
  }
  const file = { id: id(9), place: '1', parts: 1, name: 'notes.pdf', size: 10 };
  await refused(updateDoc(log('mona'), { 'lists.mona': [first, message(2, { file: { ...file, size: 9e6 } })] }));
  const second = message(2, { text: '', file });
  await allowed(updateDoc(log('mona'), { 'lists.mona': [first, second] }));
  const third = message(3);
  await allowed(updateDoc(log('mona'), { 'lists.mona': [second, third] }), 'an old one fell off');
  await allowed(updateDoc(log('mona'), { 'lists.mona': [third] }), 'taken back');
  await allowed(updateDoc(log('mona'), { 'lists.mona': deleteField() }));
});

test('a list in the chat has at most 40 messages', async () => {
  await friends();
  const full = Array.from({ length: 40 }, (_, n) => message(n));
  await behind((store) => setDoc(doc(store, 'groups', ID, 'chat', 'log'), { lists: { mona: full } }));
  await refused(updateDoc(log('mona'), { 'lists.mona': [...full, message(41)] }));
  await allowed(updateDoc(log('mona'), { 'lists.mona': [...full.slice(1), message(41)] }));
});

test('the owner can clear someone’s messages, nobody else can, and the chat goes with the group', async () => {
  await friends();
  await setDoc(log('mona'), { lists: { mona: [message(1)] } });
  await updateDoc(log('omar'), { 'lists.omar': [message(2), message(3)].slice(0, 1) });
  await refused(updateDoc(log('omar'), { 'lists.mona': deleteField() }));
  await allowed(updateDoc(log('joe'), { 'lists.mona': deleteField() }));
  await refused(deleteDoc(log('joe')), 'the group is still there');
  for (const uid of ['mona', 'omar']) await change(uid, { who: arrayRemove(uid), [`members.${uid}`]: deleteField() });
  const store = as('joe');
  const batch = writeBatch(store);
  batch.delete(doc(store, 'groups', ID, 'chat', 'log'));
  batch.delete(doc(store, 'invites', CODE));
  batch.delete(doc(store, 'groups', ID));
  await allowed(batch.commit());
});

test('leaving takes your messages and reminders along', async () => {
  await friends();
  await setDoc(log('mona'), { lists: { mona: [message(1)] } });
  await change('mona', { 'plans.mona': [{ id: id(1), text: 'Math', at: 5, every: 'day' }] });
  const store = as('mona');
  const batch = writeBatch(store);
  batch.update(doc(store, 'groups', ID, 'chat', 'log'), { 'lists.mona': deleteField() });
  batch.update(doc(store, 'groups', ID), { who: arrayRemove('mona'), 'members.mona': deleteField(), 'plans.mona': deleteField() });
  await allowed(batch.commit());
});

test('everyone has up to 3 reminders in a group, and only the owner can remove another’s', async () => {
  await friends();
  const plan = (n, more) => ({ id: id(n), text: 'Math', at: Date.now(), every: 'week', ...more });
  await refused(change('layla', { 'plans.layla': [plan(1)] }));
  await refused(change('mona', { 'plans.joe': [plan(1)] }));
  await refused(change('mona', { 'plans.mona': [1, 2, 3, 4].map((n) => plan(n)) }));
  for (const wrong of [{ every: 'hour' }, { text: '' }, { text: 'x'.repeat(201) }, { at: 'soon' }, { more: 1 }]) {
    await refused(change('mona', { 'plans.mona': [plan(1), plan(2, wrong)] }), JSON.stringify(wrong));
  }
  await allowed(change('mona', { 'plans.mona': [1, 2, 3].map((n) => plan(n)) }));
  await allowed(change('omar', { 'plans.omar': [plan(4)] }));
  await refused(change('omar', { 'plans.mona': deleteField() }));
  await refused(change('joe', { 'plans.mona': [plan(1)] }), 'the owner can remove, not write');
  await allowed(change('joe', { 'plans.mona': deleteField() }));
  await allowed(change('omar', { 'plans.omar': deleteField() }));
});

test('a file for the group opens for members only, while both are in it', async () => {
  await friends();
  const at = (path, uid = 'mona') => doc(as(uid), `users/mona/shared/${path}`);
  const shared = (more) => ({ id: id(7), group: ID, parts: 2, ready: false, sent: serverTimestamp(), ...more });
  for (const wrong of [{ parts: 11 }, { ready: true }, { group: id(5) }, { name: 'x' }, { sent: new Date(0) }]) await refused(setDoc(at('1'), shared(wrong)), JSON.stringify(wrong));
  await refused(setDoc(at('3'), shared()));
  await refused(setDoc(at('1', 'joe'), shared()));
  await refused(setDoc(doc(as('layla'), 'users/layla/shared/1'), shared()), 'not in the group');
  await allowed(setDoc(at('1'), shared()));
  await refused(setDoc(at('1'), shared()), 'this place is taken');
  await allowed(setDoc(at('1/parts/0'), { data: 'x'.repeat(700_000) }));
  await refused(setDoc(at('1/parts/2'), { data: 'x' }));
  await refused(setDoc(at('1/parts/1', 'joe'), { data: 'x' }));
  await refused(getDoc(at('1/parts/0', 'joe')), 'not complete yet');
  await allowed(updateDoc(at('1'), { ready: true }));
  await refused(setDoc(at('1/parts/0'), { data: 'y' }));
  for (const path of ['1', '1/parts/0']) {
    await allowed(getDoc(at(path, 'joe')));
    await refused(getDoc(at(path, 'layla')));
    await refused(getDoc(doc(nobody(), `users/mona/shared/${path}`)));
    await refused(deleteDoc(at(path, 'omar')));
  }
  await refused(getDocs(collection(as('joe'), 'users/mona/shared')), 'nobody lists the files of others');
  await allowed(getDocs(collection(as('mona'), 'users/mona/shared')));
  for (const path of ['1/parts/0', '1']) await allowed(deleteDoc(at(path, 'joe')), 'the owner');

  await setDoc(at('1'), shared());
  await updateDoc(at('1'), { ready: true });
  await change('omar', { who: arrayRemove('omar'), 'members.omar': deleteField() });
  await refused(getDoc(at('1', 'omar')));
  await change('mona', { who: arrayRemove('mona'), 'members.mona': deleteField() });
  await refused(getDoc(at('1', 'joe')), 'the sender left');
  await allowed(deleteDoc(at('1')));
});

test('a phone can say where to wake it, and nothing longer', async () => {
  await account('joe');
  const at = (uid) => doc(as(uid), 'users/joe/devices/phone');
  const phone = { ...sample('devices/d'), platform: 'android' };
  await allowed(setDoc(at('joe'), phone));
  await allowed(updateDoc(at('joe'), { push: 'f'.repeat(22) }));
  await refused(updateDoc(at('joe'), { push: 'f'.repeat(201) }));
  await refused(updateDoc(at('joe'), { push: 5 }));
  await refused(updateDoc(at('mona'), { push: 'mine' }));
  await refused(getDoc(at('mona')));
});
