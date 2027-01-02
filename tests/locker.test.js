// Synced notes and files, with a stand-in for the server: what two devices end up with, and
// that nothing readable ever leaves one of them.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createLocker } from '../web/js/cloud/locker.js';
import { createNoteSync } from '../web/js/cloud/notes.js';
import { seal, sealText, secretFor, newSalt, toBytes, toText, unseal, unsealText } from '../web/js/cloud/vault.js';
import { cleanFileName, KEPT_FOR, LARGEST_FILE, newPhrase, PART, readLock, readPhrase, showPhrase } from '../web/js/core/lock.js';
import { joinNotes, LONGEST_NOTE, saveNote, writeNote } from '../web/js/core/note.js';
import { createStore } from '../web/js/core/store.js';
import { createServer, mark } from './fake-cloud.js';
import { FakeStorage, HOUR, MINUTE, SECOND } from './helpers.js';

const settle = async () => { for (let i = 0; i < 12; i += 1) await new Promise((done) => { setTimeout(done, 2); }); };
const note = (id, text, changedAt) => ({ id, text, changedAt });

function world() {
  const clock = { time: Date.UTC(2027, 0, 4, 10) };
  const server = createServer(() => clock.time);
  const timers = new Set();
  const now = () => clock.time;

  async function device(name) {
    const store = createStore({ storage: new FakeStorage(), events: {}, now });
    const cloud = server.connect();
    cloud.readAll = async (path) => new Map([...server.documents].filter(([at]) => at.startsWith(`${path}/`) && !at.slice(path.length + 1).includes('/'))
      .map(([at, data]) => [at.slice(path.length + 1), structuredClone(data)]));
    cloud.removeAll = (paths) => cloud.transact([], () => paths.map((path) => ({ path, remove: true })));
    const self = { name, store, cloud, changes: 0, state: null, looks: 0 };
    self.sync = createNoteSync({
      store, cloud, uid: 'joe', now, offset: () => 0, onChange: () => { self.changes += 1; },
      later: (action, wait) => { const timer = { at: clock.time + wait, action }; timers.add(timer); return timer; },
    });
    let running = Promise.resolve();
    const kick = () => { running = running.then(self.sync.look).catch(() => {}); };
    self.sync.start(kick);
    store.onSave(kick);
    self.locker = createLocker({ store, cloud, uid: 'joe', device: name, mark, now });
    self.watching = self.locker.watch((state) => { self.state = state; });
    store.onSave(() => self.watching.look());
    self.write = async (text) => { await saveNote(store, await store.get('note'), text, clock.time); };
    self.text = async () => (await store.get('note'))?.text;
    self.online = async (online) => { cloud.setOnline(online); kick(); await settle(); };
    self.join = async (other) => { await settle(); await self.locker.enter(showPhrase(other.state.phrase).toLowerCase()); await settle(); };
    await settle();
    return self;
  }
  async function pass(time) {
    clock.time += time;
    for (const timer of [...timers]) if (timer.at <= clock.time) { timers.delete(timer); timer.action(); }
    await settle();
  }
  const everything = () => JSON.stringify([...server.documents]);
  return { server, device, pass, everything, clock };
}

test('a lock opens with its own code and place only', async () => {
  const phrase = newPhrase();
  assert.match(phrase, /^[2-9A-HJKMNP-Z]{12}$/);
  assert.equal(readPhrase(` ${showPhrase(phrase).toLowerCase()} `), phrase);
  assert.equal(readPhrase('ABCD'), undefined);
  const salt = newSalt();
  const secret = await secretFor(phrase, salt);
  assert.equal(await secretFor(phrase, salt), secret);
  assert.notEqual(await secretFor(phrase, newSalt()), secret);
  const locked = await sealText(secret, 'امتحان الفيزيا', 'a/note');
  assert.notEqual(await sealText(secret, 'امتحان الفيزيا', 'a/note'), locked, 'never the same twice');
  assert.equal(await unsealText(secret, locked, 'a/note'), 'امتحان الفيزيا');
  assert.equal(await unsealText(secret, locked, 'b/note'), undefined);
  assert.equal(await unsealText(await secretFor(newPhrase(), salt), locked, 'a/note'), undefined);
  const changed = toBytes(locked);
  changed[20] ^= 1;
  assert.equal(await unseal(secret, toText(changed), 'a/note'), undefined);
  assert.ok((await seal(secret, new Uint8Array(PART), 'x')).length <= 700_000, 'a part fits in the rules');
  const worst = JSON.stringify(writeNote(undefined, '\u0001'.repeat(LONGEST_NOTE), 1));
  assert.ok((await sealText(secret, worst, 'x')).length <= 90_000, 'the longest note fits in the rules');
});

test('two versions of a note become one, and nothing that was written is lost', () => {
  const join = (mine, theirs, base) => joinNotes(note('a', mine, 2), note('b', theirs, 1), base);
  assert.deepEqual(join('x', 'x'), note('b', 'x', 2), 'the same id everywhere');
  assert.equal(join('', 'theirs').text, 'theirs', 'an empty one gives way');
  assert.equal(join('one\ntwo', 'one', 'one').text, 'one\ntwo');
  assert.equal(join('one', 'one\ntwo', 'one').text, 'one\ntwo');
  assert.equal(join('', 'one', 'one').text, '', 'wiped here');
  assert.equal(join('one\nmine', 'one\ntheirs', 'one').text, 'one\nmine\ntheirs');
  assert.equal(join('mine', 'theirs').text, 'mine\ntheirs');
  assert.equal(join('one', 'one\ntwo\nthree', 'one\ntwo').text, 'one\nthree', 'a line that was removed stays removed');
  assert.equal(join('a'.repeat(6000), 'b'.repeat(6000)), undefined, 'too long together');
});

test('a note that arrives while someone writes is kept too', async () => {
  const store = createStore({ storage: new FakeStorage(), events: {} });
  const before = note('a', 'one', 1);
  await store.set('note', note('a', 'one\nfrom the phone', 5)); // arrived after before was shown
  assert.equal((await saveNote(store, before, 'one\nfrom here', 9)).text, 'one\nfrom here\nfrom the phone');
  assert.equal((await saveNote(store, await store.get('note'), 'all new', 10)).text, 'all new');
});

test('off until someone switches it on, and then a note reaches the other device', async () => {
  const { device, pass, server, everything } = world();
  const [laptop, phone] = [await device('laptop'), await device('phone')];
  await laptop.write('Physics exam on Sunday');
  await phone.write('Buy bread');
  await pass(MINUTE);
  assert.equal(server.writes, 0);
  assert.equal(laptop.state.step, 'off');

  await laptop.locker.start();
  await pass(MINUTE);
  assert.equal(laptop.state.step, 'on');
  assert.equal(phone.state.step, 'code');
  assert.equal(await phone.text(), 'Buy bread');
  await assert.rejects(phone.locker.enter(newPhrase()), { problem: 'code-wrong' });
  await phone.join(laptop);
  await pass(MINUTE);
  await pass(MINUTE);
  const both = await laptop.text();
  assert.deepEqual(both.split('\n').sort(), ['Buy bread', 'Physics exam on Sunday']);
  assert.equal(await phone.text(), both);
  assert.equal((await phone.store.get('note')).id, (await laptop.store.get('note')).id);

  await phone.write('Only this');
  await pass(MINUTE);
  assert.equal(await laptop.text(), 'Only this');
  await laptop.write('');
  await pass(MINUTE);
  assert.equal(await phone.text(), '');
  assert.ok(laptop.changes > 0 && phone.changes > 0, 'the page hears about it');

  const { phrase, secret } = await laptop.store.get('lock');
  for (const hidden of [phrase, showPhrase(phrase), secret, 'Physics', 'bread', 'Only this']) assert.ok(!everything().includes(hidden), hidden);
});

test('writing on both without internet keeps both texts', async () => {
  const { device, pass } = world();
  const [laptop, phone] = [await device('laptop'), await device('phone')];
  await laptop.locker.start();
  await laptop.write('List');
  await pass(MINUTE);
  await phone.join(laptop);
  await pass(MINUTE);
  await phone.online(false);
  await phone.write('List\nfrom the phone');
  await laptop.write('List\nfrom the laptop');
  await pass(MINUTE);
  await phone.online(true);
  for (let i = 0; i < 3; i += 1) await pass(MINUTE);
  assert.equal(await phone.text(), await laptop.text());
  assert.deepEqual((await phone.text()).split('\n').sort(), ['List', 'from the laptop', 'from the phone']);
});

test('fast writing is one change for the account, not hundreds', async () => {
  const { device, pass, server } = world();
  const laptop = await device('laptop');
  await laptop.locker.start();
  await laptop.write('a');
  await pass(MINUTE);
  const before = server.writes;
  for (let i = 0; i < 60; i += 1) {
    await laptop.write('a'.repeat(i + 2));
    await pass(SECOND / 2);
  }
  await pass(MINUTE);
  assert.ok(server.writes - before <= 2, `${server.writes - before} writes`);
});

test('a device can keep its note to itself', async () => {
  const { device, pass } = world();
  const [laptop, phone] = [await device('laptop'), await device('phone')];
  await laptop.locker.start();
  await laptop.write('Shared');
  await pass(MINUTE);
  await phone.join(laptop);
  await pass(MINUTE);
  await phone.locker.setNotes(false);
  await phone.write('Private');
  await laptop.write('Shared again');
  await pass(MINUTE);
  assert.deepEqual([await laptop.text(), await phone.text()], ['Shared again', 'Private']);
});

test('a new code locks out the old one, and the notes stay', async () => {
  const { device, pass, server } = world();
  const [laptop, phone] = [await device('laptop'), await device('phone')];
  await laptop.locker.start();
  await laptop.write('Mine');
  await pass(MINUTE);
  await phone.join(laptop);
  await pass(MINUTE);
  await laptop.locker.send({ name: 'a.txt', bytes: new Uint8Array(5), to: 'phone' });
  await laptop.locker.start({ replace: true });
  await pass(MINUTE);
  await pass(MINUTE);
  assert.ok(![...server.documents.keys()].some((path) => path.includes('/files/')));
  assert.equal(phone.state.step, 'code');
  await phone.write('Mine\nwritten with the old code');
  await pass(MINUTE);
  assert.equal(await laptop.text(), 'Mine');
  await assert.rejects(phone.locker.send({ name: 'a.txt', bytes: new Uint8Array(5), to: 'laptop' }), { problem: 'code-needed' });
  await phone.join(laptop);
  await pass(MINUTE);
  await pass(MINUTE);
  assert.equal(await laptop.text(), 'Mine\nwritten with the old code');

  await laptop.locker.stop();
  await pass(MINUTE);
  assert.equal(server.documents.size, 0);
  await phone.write('still here');
  await pass(MINUTE);
  assert.equal(server.documents.size, 0, 'the other device brings nothing back');
  assert.equal(phone.state.step, 'off');
});

test('a file arrives complete, and nothing of it can be read on the way', async () => {
  const { device, server, everything } = world();
  const [laptop, phone] = [await device('laptop'), await device('phone')];
  await laptop.locker.start();
  await phone.join(laptop);
  const bytes = new Uint8Array(PART * 2 + 7).map((_, i) => (i * 31) % 251);
  const steps = [];
  await laptop.locker.send({ name: '../محاضرة 1.pdf', bytes, to: 'phone' }, (part) => steps.push(part));
  await settle();
  assert.deepEqual(steps, [0, 1 / 3, 2 / 3]);
  const [file] = phone.state.files;
  assert.deepEqual([file.name, file.size, file.mine, file.ready, file.parts], ['_محاضرة 1.pdf', bytes.length, true, true, 3]);
  assert.equal(laptop.state.files[0].mine, false);
  assert.ok(!everything().includes('محاضرة'));
  assert.ok(!everything().includes(toText(bytes.subarray(0, 60))));
  assert.deepEqual(await phone.locker.receive(file), bytes);

  // Parts in another order, or from another file, are noticed.
  const at = (n) => `users/joe/files/${file.place}/parts/${n}`;
  const [first, second] = [server.documents.get(at(0)), server.documents.get(at(1))];
  server.documents.set(at(0), second);
  server.documents.set(at(1), first);
  await assert.rejects(phone.locker.receive(file), { problem: 'file-damaged' });
  server.documents.delete(at(0));
  await assert.rejects(phone.locker.receive(file), { problem: 'file-gone' });

  await phone.locker.remove(file);
  await settle();
  assert.ok(![...server.documents.keys()].some((path) => path.includes('/files/')));
  assert.deepEqual(laptop.state.files, []);
});

test('files have limits, and leave after 7 days', async () => {
  const { device, server, pass, clock } = world();
  const laptop = await device('laptop');
  const small = () => ({ name: 'a.txt', bytes: new Uint8Array(5), to: 'phone' });
  await laptop.locker.start();
  await settle();
  await assert.rejects(laptop.locker.send({ ...small(), bytes: new Uint8Array(0) }), { problem: 'file-empty' });
  await assert.rejects(laptop.locker.send({ ...small(), bytes: new Uint8Array(LARGEST_FILE + 1) }), { problem: 'file-large' });
  assert.equal(Math.ceil(LARGEST_FILE / PART), 10, 'as many parts as the rules allow');
  for (let i = 0; i < 3; i += 1) await laptop.locker.send(small());
  await assert.rejects(laptop.locker.send(small()), { problem: 'file-places' });
  await pass(KEPT_FOR - HOUR);
  const phone = await device('phone');
  assert.equal((await phone.cloud.readAll('users/joe/files')).size, 3);
  clock.time += 2 * HOUR;
  await phone.join(laptop); // any device of theirs that connects cleans up
  await settle();
  assert.ok(![...server.documents.keys()].some((path) => path.includes('/files/')));
});

test('a file that could not be sent leaves nothing behind', async () => {
  const { device, server } = world();
  const laptop = await device('laptop');
  await laptop.locker.start();
  await settle();
  const { transact } = laptop.cloud;
  laptop.cloud.transact = (paths, change) => {
    const writes = paths.length ? [] : change();
    if (writes.some(({ path, set }) => set && path.endsWith('/parts/1'))) throw Object.assign(new Error(), { problem: 'offline' });
    return transact(paths, change);
  };
  await assert.rejects(laptop.locker.send({ name: 'a', bytes: new Uint8Array(PART + 1), to: 'phone' }), { problem: 'offline' });
  assert.ok(![...server.documents.keys()].some((path) => path.includes('/files/')));
});

test('file names are safe everywhere', () => {
  const names = {
    'notes.pdf': 'notes.pdf', '../../etc/passwd': '_.._etc_passwd', 'C:\\x\\a.txt': 'C__x_a.txt', 'con.txt': '_con.txt', '...': 'file', '': 'file', 'a\u202Efdp.exe': 'afdp.exe',
    '.bashrc': 'bashrc', 'a. ': 'a', 'ملخص الباب ٣.pdf': 'ملخص الباب ٣.pdf',
  };
  for (const [name, clean] of Object.entries(names)) assert.equal(cleanFileName(name), clean);
  const long = cleanFileName(`${'😀'.repeat(300)}.pdf`);
  assert.ok(long.endsWith('.pdf') && long.length < 180);
});

test('a damaged lock is not used', () => {
  const good = { uid: 'joe', id: 'x', phrase: 'ABCDEFGH2345', secret: 'c2VjcmV0', notes: true };
  assert.deepEqual(readLock(good), good);
  for (const wrong of [null, {}, { ...good, phrase: 'abc' }, { ...good, secret: '' }, { ...good, uid: 5 }]) assert.equal(readLock(wrong), undefined);
});
