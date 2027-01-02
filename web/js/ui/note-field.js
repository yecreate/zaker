// A text field that holds this device's note. Another device's text can arrive while someone
// writes: then both are kept, and the cursor stays where it is.
import { LONGEST_NOTE, saveNote } from '../core/note.js';

const SAVES_AFTER = 500; // milliseconds without typing

/** keeps() says whether what is written may be saved at all. */
export function createNoteField({ text, store, keeps = async () => true, onWrite = () => {} }) {
  let note;
  let timer = 0;
  let unsaved = false;
  text.maxLength = LONGEST_NOTE;

  function show(value) {
    if (text.value === value) return;
    const { selectionStart, selectionEnd } = text;
    text.value = value; // this would move the cursor
    if (document.activeElement === text) text.setSelectionRange(selectionStart, selectionEnd);
  }
  async function save() {
    clearTimeout(timer);
    if (!unsaved || !await keeps()) return;
    unsaved = false;
    note = await saveNote(store, note, text.value);
    if (!unsaved) show(note.text);
  }

  text.addEventListener('input', () => {
    unsaved = true;
    clearTimeout(timer);
    timer = setTimeout(save, SAVES_AFTER);
    onWrite();
  });
  text.addEventListener('blur', save);

  return {
    save,
    /** What was saved, unless something newer was just typed. */
    async load() {
      if (!await keeps()) return;
      const saved = await store.get('note');
      if (unsaved) return;
      note = saved;
      show(note?.text ?? '');
    },
  };
}

/** The notes window of the website. It forgets everything, until someone syncs their note there. */
export function createWebNote({ text, store }) {
  const field = createNoteField({ text, store, keeps: async () => Boolean((await store.get('lock'))?.notes || await store.get('note')) });
  async function load() {
    await field.save(); // what was written before it was switched on
    await field.load();
  }
  store.onSave((name) => { if (name === 'lock') load(); });
  return { load };
}
