// The paper under the cat: closed it is a strip with the first line of the note, open it is a
// small notepad. He sits on its edge either way. What is written stays on this device.
import { firstLine, LONGEST_NOTE, writeNote } from '../core/note.js';
import { onLanguageChange, t } from './i18n.js';

const SAVES_AFTER = 500; // milliseconds without typing

/**
 * place is the element he sits in. onSize({ shown, open }) gives the window around him the room
 * he needs, before anything opens and after it closed. onWrite() hears that something was typed.
 */
export function createNotesBox({ place, store, onSize, onWrite = () => {} }) {
  const box = document.createElement('div');
  box.className = 'notes-box';
  box.hidden = true;
  box.innerHTML = `<button type="button" class="notes-strip"><span dir="auto"></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9 12 16 19 9"/></svg></button>
    <textarea dir="auto" spellcheck="false" autocomplete="off" maxlength="${LONGEST_NOTE}"></textarea>`;
  place.append(box);
  const [strip, line, text] = ['button', 'span', 'textarea'].map((name) => box.querySelector(name));
  let shown = false;
  let open = false;
  let note;
  let timer = 0;
  let unsaved = false;
  let turn = Promise.resolve(); // one change of size at a time

  function draw() {
    const first = firstLine(text.value);
    box.hidden = !shown;
    box.classList.toggle('open', open);
    box.classList.toggle('empty', !first);
    line.textContent = open ? t('notes') : first || t('quickNote');
    strip.setAttribute('aria-expanded', String(open));
    strip.setAttribute('aria-label', t(open ? 'closeNotes' : 'openNotes'));
    text.setAttribute('aria-label', t('notes'));
    text.placeholder = t('quickNote');
  }

  function save() {
    clearTimeout(timer);
    if (!unsaved) return;
    unsaved = false;
    note = writeNote(note, text.value, Date.now());
    store.set('note', note);
  }

  /** The window makes room first, and only gets smaller when the paper is gone. */
  function change(next) {
    turn = turn.then(async () => {
      const [wantsShown, wantsOpen] = [next.shown ?? shown, (next.shown ?? shown) && (next.open ?? open)];
      if (wantsShown === shown && wantsOpen === open) return;
      if (!wantsOpen) save();
      const grows = wantsOpen || (wantsShown && !shown);
      if (grows) await onSize({ shown: wantsShown, open: wantsOpen }).catch(() => {});
      [shown, open] = [wantsShown, wantsOpen];
      draw();
      if (open) text.focus({ preventScroll: true });
      else text.blur();
      if (!grows) await onSize({ shown, open }).catch(() => {});
    });
    return turn;
  }

  strip.addEventListener('click', () => change({ open: !open }));
  text.addEventListener('input', () => {
    unsaved = true;
    clearTimeout(timer);
    timer = setTimeout(save, SAVES_AFTER);
    onWrite();
  });
  text.addEventListener('blur', save);
  onLanguageChange(draw);

  return {
    strip,
    /** Whether he sits on the strip. Over an open note he keeps his paws in, so it can be read. */
    get ledge() { return shown && !open; },
    get open() { return open; },
    /** What was saved, unless something newer was just typed. */
    async load() {
      const saved = await store.get('note');
      if (unsaved) return;
      note = saved;
      const next = note?.text ?? '';
      if (text.value !== next) text.value = next; // this would move the cursor
      draw();
    },
    show: (value) => change({ shown: value }),
    close: () => change({ open: false }),
    /** Go on writing, once the window around him has the keyboard. */
    write() { if (open) text.focus({ preventScroll: true }); },
    /** The paper as rectangles in the page, so it can be touched. */
    rows() {
      if (!shown) return [];
      const { left, top, width, height } = box.getBoundingClientRect();
      return [[left, top, width, height].map(Math.round)];
    },
  };
}
