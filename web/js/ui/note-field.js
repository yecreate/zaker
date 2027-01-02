// A text field that holds this device's note. Another device's text can arrive while someone
// writes: then both are kept, and the cursor stays where it is.
import { LONGEST_NOTE, saveNote } from '../core/note.js';

const SAVES_AFTER = 500; // milliseconds without typing

/** onWrite() hears that something was typed, and onSaved() that it is safe. */
export function createNoteField({ text, store, onWrite = () => {}, onSaved = () => {} }) {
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
    if (!unsaved) return;
    unsaved = false;
    note = await saveNote(store, note, text.value);
    if (unsaved) return;
    show(note.text);
    onSaved();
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
    get unsaved() { return unsaved; },
    /** What was saved, unless something newer was just typed. */
    async load() {
      const saved = await store.get('note');
      if (unsaved) return;
      note = saved;
      show(note?.text ?? '');
    },
  };
}

/** Whether this device keeps its note the same as the other ones. */
export const isSynced = async (store) => Boolean((await store.get('lock'))?.notes);

/** The notes window on the desk of the website. It shows the same note as the place for notes. */
export function createWebNote({ text, store }) {
  const { load } = createNoteField({ text, store });
  store.onSave((name) => { if (name === 'note') load(); });
  return { load };
}
