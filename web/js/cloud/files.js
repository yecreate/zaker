// Files on their way from one of a person's devices to another. An account has a few fixed places
// for them, so however many someone sends, they can't fill the free plan. Every part is locked.
//
//   users/{uid}/files/{1 to 3}          from, to, when, how many parts, and the locked name and size
//   users/{uid}/files/{1 to 3}/parts/n  a locked part of the file
import { makeId } from '../core/id.js';
import { cleanFileName, KEPT_FOR, LARGEST_FILE, MOST_FILES, PART } from '../core/lock.js';
import { seal, sealText, unseal, unsealText } from './vault.js';

const UNFINISHED = 60 * 60 * 1000; // nobody is still sending after this
const SLOW = 90_000; // one part on a slow connection
const PLACES = Array.from({ length: MOST_FILES }, (_, i) => String(i + 1));

export const problem = (name) => Object.assign(new Error(name), { problem: name });
const aboutPlace = (lock, file) => `${lock}/file/${file}`;
const partPlace = (lock, file, n, parts) => `${aboutPlace(lock, file)}/${n} of ${parts}`;

const home = (uid) => `users/${uid}/files`;
const isOver = ({ ready, sent }, now) => now - sent > (ready ? KEPT_FOR : UNFINISHED);

/** The parts go together with the file, so nothing stays behind. */
export const removeFile = (cloud, uid, place, { parts }) => cloud.removeAll([
  ...Array.from({ length: Math.min(10, parts) }, (_, n) => `${home(uid)}/${place}/parts/${n}`), `${home(uid)}/${place}`,
]);

/** Files that nobody picked up in 7 days. There is no server that could do this. */
export async function tidyFiles({ cloud, uid, now }) {
  const all = await cloud.readAll(home(uid));
  for (const [place, file] of all) if (isOver(file, now)) await removeFile(cloud, uid, place, file);
}

/** now is the account's clock. */
export function createFiles({ cloud, uid, device, mark, now, newId = makeId }) {
  const at = (place) => `${home(uid)}/${place}`;

  /** once more, if the connection was gone for a moment */
  async function patiently(action) {
    try {
      return await action();
    } catch (error) {
      if (error?.problem !== 'offline') throw error;
      return action();
    }
  }

  return {
    /** What is on its way, as this device can show it. */
    async read(all, lock) {
      const list = await Promise.all([...all].map(async ([place, file]) => {
        if (file.lock !== lock.id || isOver(file, now())) return undefined;
        const about = await unsealText(lock.secret, file.about, aboutPlace(lock.id, file.id));
        if (!about) return undefined;
        const { name, size } = JSON.parse(about);
        return { place, ...file, name: cleanFileName(name), size: Number(size), mine: file.to === device, sentHere: file.from === device };
      }));
      return list.filter(Boolean).sort((a, b) => a.sent - b.sent);
    },

    async send(lock, { name, bytes, to }, onProgress = () => {}) {
      if (!bytes.length) throw problem('file-empty');
      if (bytes.length > LARGEST_FILE) throw problem('file-large');
      await tidyFiles({ cloud, uid, now: now() });
      const id = newId();
      const parts = Math.ceil(bytes.length / PART);
      const about = await sealText(lock.secret, JSON.stringify({ name: cleanFileName(name), size: bytes.length }), aboutPlace(lock.id, id));
      let place;
      const file = { id, lock: lock.id, from: device, to, parts, about, ready: false, sent: mark.NOW };
      await cloud.transact(PLACES.map(at), (...found) => {
        place = PLACES.find((_, i) => !found[i]);
        return place ? [{ path: at(place), set: file }] : [];
      });
      if (!place) throw problem('file-places');
      try {
        for (let n = 0; n < parts; n += 1) {
          onProgress(n / parts);
          const data = await seal(lock.secret, bytes.subarray(n * PART, (n + 1) * PART), partPlace(lock.id, id, n, parts));
          await patiently(() => cloud.transact([], () => [{ path: `${at(place)}/parts/${n}`, set: { data } }], SLOW));
        }
        await patiently(() => cloud.transact([at(place)], (found) => {
          if (found?.id !== id) throw problem('file-gone');
          return found.ready ? [] : [{ path: at(place), update: { ready: true } }];
        }));
      } catch (error) {
        await removeFile(cloud, uid, place, file).catch(() => {}); // or later, when it is too old
        throw error;
      }
    },

    /** The whole file, unlocked and complete, or a problem. */
    async receive(lock, { place, id, parts, size }, onProgress = () => {}) {
      if (!(size > 0 && size <= LARGEST_FILE)) throw problem('file-damaged');
      const bytes = new Uint8Array(size);
      let filled = 0;
      for (let n = 0; n < parts; n += 1) {
        onProgress(n / parts);
        let found;
        await patiently(() => cloud.transact([`${at(place)}/parts/${n}`], (part) => { found = part; }, SLOW));
        if (!found) throw problem('file-gone');
        const part = await unseal(lock.secret, found.data, partPlace(lock.id, id, n, parts));
        if (!part || filled + part.length > size) throw problem('file-damaged');
        bytes.set(part, filled);
        filled += part.length;
      }
      if (filled !== size) throw problem('file-damaged');
      return bytes;
    },

    remove: (file) => removeFile(cloud, uid, file.place, file),
  };
}
