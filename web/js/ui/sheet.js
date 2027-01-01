// A dialog with a title, a close button and short messages, used by accounts and groups.
import { onLanguageChange, t, translate } from './i18n.js';

const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5L19 19M19 5L5 19"/></svg>';

/**
 * content is the page's own markup, never anything a person wrote. actions maps
 * data-do names to what buttons and forms do. Problems are shown, not thrown.
 */
export function createSheet({ name, title, content, actions, onOpen = () => {}, onClose = () => {}, update }) {
  const dialog = document.createElement('dialog');
  dialog.className = `sheet ${name}`;
  dialog.setAttribute('aria-labelledby', `${name}-title`);
  dialog.innerHTML = `<header><h2 id="${name}-title" data-i18n="${title}"></h2>
    <button type="button" class="sheet-close" data-do="close" data-i18n-label="close">${CLOSE}</button></header>
    <div class="sheet-body" tabindex="-1">${content}</div><p class="sheet-note" role="status"></p>`;
  document.body.append(dialog);
  const note = dialog.querySelector('.sheet-note');
  let busy = false;
  let message = null; // [key, values, bad], so it can change language

  const say = (key, values, bad = false) => {
    message = key ? [key, values, bad] : null;
    note.textContent = key ? t(key, values) : '';
    note.classList.toggle('problem', Boolean(key) && bad);
  };
  const problemKey = (error) => `problem${String(error?.problem ?? 'unknown').split('-').map((word) => word[0].toUpperCase() + word.slice(1)).join('')}`;

  async function act(target, event) {
    const { do: what } = target.dataset;
    if (what === 'close') return dialog.close();
    if (busy || !actions[what]) return undefined;
    busy = true;
    dialog.setAttribute('aria-busy', 'true');
    say('waitPlease');
    try {
      const said = await actions[what](target, event);
      say(...[said ?? []].flat());
    } catch (error) {
      if (!error?.problem) console.error(error);
      try { say(problemKey(error), {}, true); } catch { say('problemUnknown', {}, true); }
    } finally {
      busy = false;
      dialog.removeAttribute('aria-busy');
      if (dialog.open) update();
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
  dialog.addEventListener('close', onClose);
  onLanguageChange(() => {
    if (message) say(...message);
    if (dialog.open) update();
  });

  return {
    dialog,
    say,
    find: (selector) => dialog.querySelector(selector),
    part: (slot) => dialog.querySelector(`[data-slot="${slot}"]`),
    open() {
      if (dialog.open) return;
      say();
      translate(dialog);
      dialog.showModal();
      onOpen();
      update();
    },
    close: () => dialog.close(),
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
