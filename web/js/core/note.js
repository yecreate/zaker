// The note on the paper under the cat. There is one for each device, and it stays there.
//
// It can be synced, see cloud/notes.js. Notes with the same id are the same note. If two devices
// wrote at the same time, both texts are kept. An empty text is a note that was wiped.
import { makeId } from './id.js';

export const LONGEST_NOTE = 10_000;
const LONGEST_LINE = 80; // more never fits on the strip

export function cleanNote(data) {
  const { id, text, changedAt } = data ?? {};
  if (typeof id !== 'string' || !/^[\w-]{1,40}$/.test(id) || typeof text !== 'string' || !Number.isFinite(changedAt)) return undefined;
  return { id, text: text.slice(0, LONGEST_NOTE), changedAt };
}

/** The same note with another text, or a new one if there was none. */
export const writeNote = (note, text, now, newId = makeId) => cleanNote({ id: note?.id ?? newId(), text, changedAt: now });

/** What the closed strip shows: the first line that says something. */
export const firstLine = (text) => (text.split('\n').map((line) => line.trim()).find(Boolean) ?? '').slice(0, LONGEST_LINE);

/**
 * Two versions of a note as one. base is the text both started from, if there was one.
 * What only one side changed counts. If both did, the newest stays as it is, and lines that only
 * the other one wrote go below it. Returns undefined if that is longer than a note can be.
 */
export function joinNotes(mine, theirs, base = '') {
  const changedAt = Math.max(mine.changedAt, theirs.changedAt);
  const as = (text) => ({ id: theirs.id, text, changedAt });
  if (mine.text === theirs.text || mine.text === base) return as(theirs.text);
  if (theirs.text === base) return as(mine.text);
  const [first, second] = mine.changedAt > theirs.changedAt ? [mine.text, theirs.text] : [theirs.text, mine.text];
  const known = new Set([first, base].flatMap((text) => text.split('\n').map((line) => line.trim())));
  const more = second.split('\n').filter((line) => line.trim() && !known.has(line.trim()));
  const text = [first.trimEnd(), ...more].filter((part, i) => i || part).join('\n');
  return more.length === 0 ? as(first) : text.length > LONGEST_NOTE ? undefined : as(text);
}

/**
 * Save what someone wrote. before is the note as it was when they began: if another device's
 * text arrived since, it isn't lost. Returns what is saved now.
 */
export async function saveNote(store, before, text, now = Date.now()) {
  const saved = await store.get('note');
  const mine = writeNote(saved ?? before, text, now);
  const note = saved && saved.text !== (before?.text ?? '') ? joinNotes(mine, saved, before?.text ?? '') ?? mine : mine;
  await store.set('note', note);
  return note;
}
