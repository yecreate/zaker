// The note on the paper under the cat. There is one for each device, and it stays there.
//
// It can be synced later without changing what is saved: notes with the same id are the same
// note, and the one that was changed last is right. An empty text is a note that was wiped.

export const LONGEST_NOTE = 10_000;
const LONGEST_LINE = 80; // more never fits on the strip

export function cleanNote(data) {
  const { id, text, changedAt } = data ?? {};
  if (typeof id !== 'string' || !/^[\w-]{1,40}$/.test(id) || typeof text !== 'string' || !Number.isFinite(changedAt)) return undefined;
  return { id, text: text.slice(0, LONGEST_NOTE), changedAt };
}

/** The same note with another text, or a new one if there was none. */
export const writeNote = (note, text, now, newId = () => crypto.randomUUID()) => cleanNote({ id: note?.id ?? newId(), text, changedAt: now });

/** What the closed strip shows: the first line that says something. */
export const firstLine = (text) => (text.split('\n').map((line) => line.trim()).find(Boolean) ?? '').slice(0, LONGEST_LINE);
