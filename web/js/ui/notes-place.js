// The place for notes: one large paper with the note of this device, and the cat on top of it. It
// is always there, with or without a session, an account or the cat on the screen. What belongs to
// an account, such as sending files, is put below it by locker.js.
import { TOM } from '../core/cat-config.js';
import { sameCat } from '../core/draft.js';
import { drawCat } from '../cat/rig.js';
import { ICONS } from './art.js';
import { pop } from './feedback.js';
import { onLanguageChange, t, translate } from './i18n.js';
import { createNoteField, isSynced } from './note-field.js';

const PLACE = `<div class="page-top"><h2 data-i18n="notes"></h2>
    <button type="button" class="soft to-files" data-note="files" hidden>${ICONS.file}<span data-i18n="sendFile"></span></button></div>
  <section class="paper" data-i18n-label="myNote">
    <i class="paper-cat" aria-hidden="true"></i>
    <header><h3 data-i18n="myNote"></h3><button type="button" class="paper-copy" data-note="copy">${ICONS.copy}<span data-i18n="copyNote"></span></button></header>
    <textarea dir="auto" spellcheck="false" autocomplete="off" rows="10" data-i18n-label="myNote" data-i18n-placeholder="noteHint"></textarea>
    <p class="paper-state" role="status"></p>
  </section>`;

/** root is empty. Call load when another window or tab has saved something. */
export function createNotesPlace({ root, store }) {
  root.innerHTML = PLACE;
  translate(root);
  const find = (selector) => root.querySelector(selector);
  const [text, state, copy] = ['textarea', '.paper-state', '[data-note="copy"]'].map(find);
  let says = '';
  let cat = null;

  function say(next) {
    says = next;
    const now = says && t(says);
    if (state.textContent !== now) state.textContent = now;
  }
  async function showState() {
    const synced = await isSynced(store);
    copy.hidden = !text.value.trim();
    say(!text.value ? '' : synced ? 'noteEverywhere' : 'noteSaved');
  }
  const field = createNoteField({
    text,
    store,
    onWrite() {
      copy.hidden = !text.value.trim();
      say('noteSaving');
    },
    onSaved: showState,
  });

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text.value);
    } catch {
      text.select();
      if (!document.execCommand('copy')) return;
    }
    say('copied');
    pop(copy);
  });
  // On a phone the files are below the note.
  find('[data-note="files"]').addEventListener('click', () => {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    root.querySelector('.beside')?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth' });
  });
  onLanguageChange(() => say(says));

  async function load() {
    const look = await store.get('cat') ?? TOM;
    if (!cat || !sameCat(cat, look)) {
      cat = look;
      find('.paper-cat').replaceChildren(drawCat('sitting', { look }));
    }
    await field.load();
    if (!field.unsaved) await showState();
  }
  store.onSave((name) => { if (['note', 'cat', 'lock'].includes(name)) load(); });
  return { load };
}
