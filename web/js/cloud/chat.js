// The chat of a group, and the files people share in it.
//
//   groups/{id}/chat/log                lists: everyone's own messages, under their ID
//   users/{uid}/shared/{1 to 2}         which group a file is for, and how many parts it has
//   users/{uid}/shared/{1 to 2}/parts/n a part of it
//
// Files belong to the account of whoever shares them, so the free plan can't be filled by making
// many groups. The rules only open them for people who are in the group at that moment.
import { makeId } from '../core/id.js';
import { cleanFileName, LARGEST_FILE, PART } from '../core/lock.js';
import { cleanMessage, isKind, MOST_MESSAGES, MOST_SHARED, readChat, SHARED_FOR, SHOWN_FOR } from '../core/chat.js';
import { problem } from './files.js';
import { toBytes, toText } from './vault.js';

const UNFINISHED = 60 * 60 * 1000; // nobody is still sending after this
const SLOW = 90_000; // one part on a slow connection
const PLACES = Array.from({ length: MOST_SHARED }, (_, i) => String(i + 1));

export const logOf = (group) => `groups/${group}/chat/log`;
const home = (uid) => `users/${uid}/shared`;

const removeShared = (cloud, uid, place, { parts }) => cloud.removeAll([
  ...Array.from({ length: Math.min(10, parts) }, (_, n) => `${home(uid)}/${place}/parts/${n}`), `${home(uid)}/${place}`,
]);
/** Removes my files that are too old, or all that which(file) wants gone. Older rules know no such files. */
export async function tidyShared({ cloud, uid, now, which = () => false }) {
  const all = await cloud.readAll(home(uid)).catch((error) => {
    if (error?.problem === 'refused') return new Map();
    throw error;
  });
  for (const [place, file] of all) {
    if (which(file) || now - file.sent > (file.ready ? SHARED_FOR : UNFINISHED)) await removeShared(cloud, uid, place, file);
  }
}

/** serverNow is the account's clock. */
export function createChat({ cloud, uid, mark, serverNow, newId = makeId }) {
  const at = (place) => `${home(uid)}/${place}`;
  /** Change my own list. change(list) returns the next one. */
  const changeMine = (group, change) => cloud.transact([logOf(group)], (log) => {
    const mine = log?.lists?.[uid] ?? [];
    const next = change(mine);
    if (next === mine) return [];
    if (!log) return next.length ? [{ path: logOf(group), set: { lists: { [uid]: next } } }] : [];
    return [{ path: logOf(group), update: { [`lists.${uid}`]: next.length ? next : mark.GONE } }];
  });
  async function patiently(action) {
    try {
      return await action();
    } catch (error) {
      if (error?.problem !== 'offline') throw error;
      return action(); // the connection was gone for a moment
    }
  }

  return {
    /** onData hears the whole chat whenever it changes. read() makes messages of it. */
    watch: (group, onData, onProblem) => cloud.watch(logOf(group), onData, onProblem),
    read: (data, who) => readChat(data, { who, uid, now: serverNow() }),

    async send(group, text, file) {
      const message = { id: newId(), at: Math.round(serverNow()), text: cleanMessage(text), ...(file && { file }) };
      if (!message.text && !file) return undefined;
      await changeMine(group, (mine) => {
        if (mine.some(({ id }) => id === message.id)) return mine; // the answer got lost, the message didn't
        return [...mine.filter((one) => one.at > message.at - SHOWN_FOR).slice(1 - MOST_MESSAGES), message];
      });
      return message;
    },

    /** Take my message back, with its file. */
    async remove(group, { id, file }) {
      if (file) await tidyShared({ cloud, uid, now: serverNow(), which: (one) => one.id === file.id });
      await changeMine(group, (mine) => (mine.some((one) => one.id === id) ? mine.filter((one) => one.id !== id) : mine));
    },

    /** Puts a file where the group can get it. Returns what belongs in the message. */
    async share(group, { name, bytes }, onProgress = () => {}) {
      const safe = cleanFileName(name);
      if (!isKind(safe)) throw problem('file-kind');
      if (!bytes.length) throw problem('file-empty');
      if (bytes.length > LARGEST_FILE) throw problem('file-large');
      await tidyShared({ cloud, uid, now: serverNow() });
      const id = newId();
      const parts = Math.ceil(bytes.length / PART);
      const shared = { id, group, parts, ready: false, sent: mark.NOW };
      let place;
      await cloud.transact(PLACES.map(at), (...found) => {
        place = PLACES.find((_, i) => !found[i]);
        return place ? [{ path: at(place), set: shared }] : [];
      });
      if (!place) throw problem('shared-places');
      try {
        for (let n = 0; n < parts; n += 1) {
          onProgress(n / parts);
          const data = toText(bytes.subarray(n * PART, (n + 1) * PART));
          await patiently(() => cloud.transact([], () => [{ path: `${at(place)}/parts/${n}`, set: { data } }], SLOW));
        }
        await patiently(() => cloud.transact([at(place)], (found) => {
          if (found?.id !== id) throw problem('file-gone');
          return found.ready ? [] : [{ path: at(place), update: { ready: true } }];
        }));
      } catch (error) {
        await removeShared(cloud, uid, place, shared).catch(() => {}); // or later, when it is too old
        throw error;
      }
      return { id, place, parts, name: safe, size: bytes.length };
    },
    /** For a file whose message never arrived. */
    takeBack: (file) => removeShared(cloud, uid, file.place, file),

    /** The whole file from a message, or a problem. */
    async open({ by, file }, onProgress = () => {}) {
      const from = `${home(by)}/${file.place}`;
      const read = async (path) => {
        let found;
        try {
          await patiently(() => cloud.transact([path], (data) => { found = data; }, SLOW));
        } catch (error) {
          if (error?.problem !== 'refused') throw error; // a file that is gone can't be read either
        }
        if (!found) throw problem('file-gone');
        return found;
      };
      if ((await read(from)).id !== file.id) throw problem('file-gone'); // another file has its place now
      const bytes = new Uint8Array(file.size);
      let filled = 0;
      for (let n = 0; n < file.parts; n += 1) {
        onProgress(n / file.parts);
        const part = toBytes((await read(`${from}/parts/${n}`)).data);
        if (filled + part.length > file.size) throw problem('file-damaged');
        bytes.set(part, filled);
        filled += part.length;
      }
      if (filled !== file.size) throw problem('file-damaged');
      return bytes;
    },

    tidy: () => tidyShared({ cloud, uid, now: serverNow() }),
  };
}
