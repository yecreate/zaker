// Keeps the locked copy of the note the same on a person's devices. It runs wherever syncing
// runs, and only on a device where someone switched it on and has the code.
//
//   users/{uid}/locked/lock   which lock it is, its salt, and a proof that a code is right
//   users/{uid}/locked/note   the note, locked
import { joinNotes } from '../core/note.js';
import { readNote } from '../core/lock.js';
import { tidyFiles } from './files.js';
import { sealText, unsealText } from './vault.js';

const PAUSE = 10 * 60_000;
// Everyone shares one free plan, so a note goes out after a pause in writing, not with every word.
const QUIET = 4000;
const BETWEEN = 15_000;

export const notePlace = (id) => `${id}/note`;

export function createNoteSync({ store, cloud, uid, offset, onChange, now = Date.now, later = setTimeout }) {
  const path = (name) => `users/${uid}/locked/${name}`;
  let docs = null;
  let leave = null;
  let kick = () => {};
  let timer;
  let sentAt = -Infinity;
  let opened = { data: null, note: null }; // the last one that arrived

  function rest() {
    leave?.();
    leave = null;
    docs = null;
  }
  function watch() {
    leave = cloud.watchAll(`users/${uid}/locked`, (all) => { docs = all; kick(); }, () => {
      leave = () => clearTimeout(timer);
      docs = null;
      timer = later(() => { leave = null; kick(); }, PAUSE); // rules that are older, or the free limit
    });
    tidyFiles({ cloud, uid, now: now() + offset() }).catch(() => {});
  }

  async function read(lock) {
    const { data, lock: id } = docs.get('note') ?? {};
    if (!data || id !== lock.id) return undefined;
    if (opened.data !== data) opened = { data, note: readNote(await unsealText(lock.secret, data, notePlace(lock.id)) ?? '') };
    return opened.note ?? null;
  }

  async function look() {
    const lock = await store.get('lock');
    if (lock?.uid !== uid || !lock.notes) return rest();
    if (!leave) return watch();
    if (!docs || docs.get('lock')?.id !== lock.id) return undefined; // another code now, so wait for that one
    const theirs = await read(lock);
    if (theirs === null) return undefined; // damaged, or from a newer Zaker. Never write over it
    const mine = await store.get('note');
    if (!mine && !theirs) return undefined;
    const synced = await store.get('synced');
    const base = synced?.id === lock.id ? synced.text : undefined;
    const next = mine && theirs ? joinNotes(mine, theirs, base) : mine ?? theirs;
    if (!next) {
      if (!synced?.tooLong) await store.set('synced', { id: lock.id, text: base ?? '', tooLong: true });
      return undefined;
    }

    if (next.text !== theirs?.text) {
      const wait = Math.max(mine.changedAt + QUIET, sentAt + BETWEEN) - now();
      if (wait > 0) {
        clearTimeout(timer);
        timer = later(kick, Math.min(wait, BETWEEN)); // the clock may have been wrong
        if (wait <= BETWEEN) return undefined;
      }
      const before = docs.get('note')?.data;
      const data = await sealText(lock.secret, JSON.stringify(next), notePlace(lock.id));
      let done = false;
      await cloud.transact([path('lock'), path('note')], (there, found) => {
        done = there?.id === lock.id && found?.data === before;
        return done ? [{ path: path('note'), set: { lock: lock.id, data } }] : []; // otherwise the newer one is on its way
      });
      if (!done) return undefined;
      sentAt = now();
      docs?.set('note', { lock: lock.id, data });
      opened = { data, note: next };
    }
    if (next.text !== mine?.text || next.id !== mine.id) {
      // Something was written here in the meantime: start again with that.
      if ((await store.get('note'))?.text !== mine?.text) return kick();
      await store.set('note', next);
      onChange();
    }
    if (base !== next.text || synced.tooLong) await store.set('synced', { id: lock.id, text: next.text, tooLong: false });
    return undefined;
  }

  return {
    start(again) { kick = again; },
    stop() {
      clearTimeout(timer);
      rest();
    },
    look,
  };
}
