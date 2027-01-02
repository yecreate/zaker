// A dialog with a title, a close button and short messages, used by accounts, groups and files.
// With a place, the same thing is a part of the page.
import { ICONS } from './art.js';
import { pop, shake } from './feedback.js';
import { onLanguageChange, t, translate } from './i18n.js';

/**
 * content is the page's own markup, never anything a person wrote. actions maps
 * data-do names to what buttons and forms do. Problems are shown, not thrown. aside is a picture
 * beside the dialog's content. fades: messages go away by themselves, where they lie over the page.
 */
export function createSheet({ name, title, content, aside = '', place, fades = false, actions, onOpen = () => {}, onClose = () => {}, update }) {
  const dialog = place ?? document.createElement('dialog');
  let shown = false; // for a place, which can't say it by itself
  const body = `<div class="sheet-body" tabindex="-1">${content}</div><p class="sheet-note" role="status"></p>`;
  if (place) place.insertAdjacentHTML('beforeend', body);
  else {
    dialog.className = `sheet ${name}`;
    dialog.setAttribute('aria-labelledby', `${name}-title`);
    dialog.innerHTML = `${aside}<header><h2 id="${name}-title" data-i18n="${title}"></h2>
      <button type="button" class="sheet-close" data-do="close" data-i18n-label="close">${ICONS.close}</button></header>${body}`;
    document.body.append(dialog);
  }
  const isOpen = () => (place ? shown : dialog.open);
  const note = dialog.querySelector('.sheet-note');
  let busy = false;
  let message = null; // [key, values, bad], so it can change language
  let fading = 0;

  const say = (key, values, bad = false) => {
    message = key ? [key, values, bad] : null;
    note.textContent = key ? t(key, values) : '';
    note.classList.toggle('problem', Boolean(key) && bad);
    clearTimeout(fading);
    if (fades && key) fading = setTimeout(() => { if (!busy) say(); }, bad ? 12_000 : 7000);
  };
  const problemKey = (error) => `problem${String(error?.problem ?? 'unknown').split('-').map((word) => word[0].toUpperCase() + word.slice(1)).join('')}`;

  function close() {
    if (!place) dialog.close(); // and the event does the rest
    else if (shown) {
      shown = false;
      onClose();
    }
  }
  async function act(target, event) {
    const { do: what } = target.dataset;
    if (what === 'close') return close();
    if (busy || !actions[what]) return undefined;
    busy = true;
    const pressed = target.matches('form') ? event.submitter ?? target.querySelector('[type="submit"]') : target.closest('button');
    pressed?.classList.add('working');
    dialog.setAttribute('aria-busy', 'true');
    say('waitPlease');
    try {
      const said = await actions[what](target, event);
      say(...[said ?? []].flat());
      if (said) (message?.[2] ? shake : pop)(note);
    } catch (error) {
      if (!error?.problem) console.error(error);
      try { say(problemKey(error), {}, true); } catch { say('problemUnknown', {}, true); }
      shake(note);
    } finally {
      busy = false;
      pressed?.classList.remove('working');
      dialog.removeAttribute('aria-busy');
      if (isOpen()) update();
    }
    return undefined;
  }
  dialog.addEventListener('click', (event) => {
    const target = event.target.closest('button[data-do]');
    if (target && target.type !== 'submit') act(target, event);
  });
  dialog.addEventListener('change', (event) => { if (event.target.matches('input[data-do]')) act(event.target, event); });
  dialog.addEventListener('submit', (event) => {
    event.preventDefault();
    act(event.target, event);
  });
  if (!place) dialog.addEventListener('close', onClose);
  onLanguageChange(() => {
    if (message) say(...message);
    if (isOpen()) update();
  });

  return {
    dialog,
    say,
    find: (selector) => dialog.querySelector(selector),
    part: (slot) => dialog.querySelector(`[data-slot="${slot}"]`),
    open() {
      if (isOpen()) return;
      say();
      translate(dialog);
      if (place) shown = true;
      else dialog.showModal();
      onOpen();
      update();
    },
    close,
    refresh: update,
    get shown() { return isOpen(); },
    /** Another title, for a dialog with two faces. */
    title(key) {
      const heading = dialog.querySelector('h2');
      heading.dataset.i18n = key;
      heading.textContent = t(key);
    },
  };
}

/** Make an element with a text, which is never read as markup. */
export function make(tag, text = '', attributes = {}) {
  const element = document.createElement(tag);
  element.textContent = text;
  for (const [name, value] of Object.entries(attributes)) {
    if (value === true) element.setAttribute(name, '');
    else if (value !== false) element.setAttribute(name, value);
  }
  return element;
}
