// What this device remembers about the code for synced notes and files, and the lists of what
// can be sent. The code is only on a person's own devices. cloud/vault.js turns it into a key.
import { cleanNote } from './note.js';
import { randomLetters, readLetters } from './together.js';

const LENGTH = 12; // 59 random bits, and trying one code costs 600,000 steps
export const MOST_FILES = 3; // on their way at the same time
export const LARGEST_FILE = 5 * 1024 * 1024;
export const PART = 512 * 1024; // one document in the account holds 1 MiB at most
export const KEPT_FOR = 7 * 24 * 60 * 60 * 1000;

export const newPhrase = (random) => randomLetters(LENGTH, random);
export const showPhrase = (phrase) => phrase.match(/.{4}/g).join('-');
export const readPhrase = (text) => readLetters(text, LENGTH);

const isText = (value, longest) => typeof value === 'string' && value !== '' && value.length <= longest;

/**
 * uid: whose it is. id: which lock the code opens. secret: the key, so it isn't worked out every time.
 * notes: whether this device syncs its note.
 */
export function readLock(data) {
  const { uid, id, phrase, secret, notes } = data ?? {};
  if (!isText(uid, 128) || !isText(id, 64) || readPhrase(phrase ?? '') !== phrase || !isText(secret, 64)) return undefined;
  return { uid, id, phrase, secret, notes: notes === true };
}

/** The last text that this device and the account had in common. tooLong: two notes that don't fit together. */
export function readSynced(data) {
  const { id, text, tooLong } = data ?? {};
  return isText(id, 64) && typeof text === 'string' ? { id, text, tooLong: tooLong === true } : undefined;
}

/** The note as it arrives from another device. */
export const readNote = (text) => {
  try {
    return cleanNote(JSON.parse(text));
  } catch {
    return undefined;
  }
};

const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;
/** A file name that is safe on every system, and never a path. */
export function cleanFileName(name) {
  const clean = String(name ?? '').normalize('NFC').replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, '').replace(/[\\/:*?"<>|]/g, '_')
    .trim().replace(/^\.+|[. ]+$/g, '');
  const end = clean.match(/\.[^. ]{1,10}$/)?.[0] ?? '';
  const start = [...clean.slice(0, clean.length - end.length)].slice(0, 80).join('').trimEnd();
  const whole = start + end;
  return !whole ? 'file' : RESERVED.test(whole) ? `_${whole}` : whole;
}
