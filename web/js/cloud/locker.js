// Everything a person can do with synced notes and files: switching it on, the code, sending.
import { makeId } from '../core/id.js';
import { newPhrase, readPhrase } from '../core/lock.js';
import { createFiles, problem, removeFile, tidyFiles } from './files.js';
import { newSalt, sealText, secretFor, unsealText } from './vault.js';

const PROOF = 'zaker';
const proofPlace = (id) => `${id}/proof`;

export function createLocker({ store, cloud, uid, device, mark, offset = () => 0, now = Date.now, newId = makeId }) {
  const at = (name) => `users/${uid}/${name}`;
  const files = createFiles({ cloud, uid, device, mark, now: () => now() + offset() });
  let locked = new Map();
  let waiting = new Map();

  const mine = async () => {
    const lock = await store.get('lock');
    return lock?.uid === uid ? lock : undefined;
  };
  const keep = async (lock) => {
    await store.clear('synced');
    await store.set('lock', { uid, notes: true, ...lock });
  };
  const needed = async () => {
    const lock = await mine();
    if (!lock || locked.get('lock')?.id !== lock.id) throw problem('code-needed');
    return lock;
  };

  return {
    /**
     * step: 'off', 'code' (another device has the code) or 'on'. files: what is on its way.
     * Returns { leave, look }. Call look when something saved here has changed.
     */
    watch(onState, onProblem) {
      let arrived = 0;
      let turn = 0;
      const look = async () => {
        if (arrived < 2) return;
        turn += 1;
        const now = turn;
        const [lock, synced] = [await mine(), await store.get('synced')];
        const there = locked.get('lock');
        const open = there && lock?.id === there.id;
        const list = open ? await files.read(waiting, lock) : [];
        if (now !== turn) return; // something newer is being read
        onState({
          step: open ? 'on' : there ? 'code' : 'off', phrase: open ? lock.phrase : '', notes: Boolean(open && lock.notes), files: list,
          tooLong: Boolean(open && synced?.id === lock.id && synced.tooLong),
        });
      };
      const first = new Set();
      const heard = (name, use) => (all) => {
        use(all);
        first.add(name);
        arrived = first.size;
        look();
      };
      const leaving = [
        cloud.watchAll(at('locked'), heard('locked', (all) => { locked = all; }), onProblem),
        cloud.watchAll(at('files'), heard('files', (all) => { waiting = all; }), onProblem),
      ];
      mine().then((lock) => lock && tidyFiles({ cloud, uid, now: now() + offset() })).catch(() => {});
      return { look, leave() { turn += 1; arrived = 0; for (const stop of leaving) stop(); } };
    },

    /** A new lock with a new code. What was locked with an older one can't be opened any more, so it goes. */
    async start({ replace = false } = {}) {
      const [id, phrase, salt] = [newId(), newPhrase(), newSalt()];
      const secret = await secretFor(phrase, salt);
      const proof = await sealText(secret, PROOF, proofPlace(id));
      let done = false;
      await cloud.transact([at('locked/lock')], (found) => {
        done = !found || replace;
        return done ? [
          { path: at('locked/lock'), set: { version: 1, id, salt, proof, created: mark.NOW } },
          { path: at('locked/note'), remove: true },
        ] : [];
      });
      if (!done) throw problem('code-needed'); // another device was faster
      await keep({ id, phrase, secret });
      for (const [place, file] of await cloud.readAll(at('files'))) if (file.lock !== id) await removeFile(cloud, uid, place, file);
    },

    /** The code from another device. */
    async enter(text) {
      const phrase = readPhrase(text);
      const lock = locked.get('lock');
      if (!phrase || !lock) throw problem('code-wrong');
      const secret = await secretFor(phrase, lock.salt);
      if (await unsealText(secret, lock.proof, proofPlace(lock.id)) !== PROOF) throw problem('code-wrong');
      await keep({ id: lock.id, phrase, secret });
    },

    async setNotes(notes) {
      await store.set('lock', { ...await needed(), notes });
    },

    /** Nothing locked stays in the account. Notes stay on every device. */
    async stop() {
      await store.clear('lock');
      await store.clear('synced');
      for (const [place, file] of await cloud.readAll(at('files'))) await removeFile(cloud, uid, place, file);
      await cloud.removeAll([at('locked/note'), at('locked/lock')]);
    },

    send: async (file, onProgress) => files.send(await needed(), file, onProgress),
    receive: async (file, onProgress) => files.receive(await needed(), file, onProgress),
    remove: (file) => files.remove(file),
  };
}
