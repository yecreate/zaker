// The pretend desktop: a dock and windows that open, and that can be closed by
// the user or by Tom's paw.
import { APPS } from './apps.js';
import { onLanguageChange, t, translate } from './i18n.js';

const PRESSED = 130; // how long the button looks pressed before the window goes
const FADE = 180;

export function createDesktop({ dock, windows, onChange }) {
  const open = new Map(); // app name → { app, element, button }
  const wait = (time) => new Promise((done) => { setTimeout(done, time); });

  function label({ app, element, button }) {
    const title = t(app.name);
    element.setAttribute('aria-label', title);
    button.setAttribute('aria-label', t('closeWindow', { app: title }));
    translate(element);
  }

  /** Forget the window straight away, then let it fade out. */
  async function close(name) {
    const shown = open.get(name);
    if (!shown) return;
    const hadFocus = shown.element.contains(document.activeElement);
    open.delete(name);
    shown.button.classList.add('pressed');
    shown.button.disabled = true;
    update();
    await wait(PRESSED);
    shown.element.classList.add('closing');
    await wait(FADE);
    shown.element.remove();
    if (hadFocus) dock.querySelector(`[data-app="${name}"]`).focus();
  }

  function show(app) {
    const taken = new Set([...open.values()].map(({ slot }) => slot));
    const slot = APPS.findIndex((_, i) => !taken.has(i));
    const element = document.createElement('section');
    element.className = 'window extra';
    element.style.setProperty('--slot', slot);
    element.innerHTML = `<header class="titlebar"><span class="title" ${app.address ? 'dir="ltr"' : `data-i18n="${app.name}"`}></span>
      <button type="button" class="close-button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7 17 17M17 7 7 17"/></svg></button></header>
      <div class="content ${app.name}">${app.content}</div>`;
    if (app.address) element.querySelector('.title').textContent = app.address;
    const button = element.querySelector('button');
    button.addEventListener('click', () => close(app.name));
    const shown = { app, element, button, slot };
    open.set(app.name, shown);
    label(shown);
    app.start?.(element, { close: () => close(app.name), translate });
    windows.append(element);
    // On a small screen it may open below the dock.
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    element.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' });
    update();
  }

  function update() {
    for (const icon of dock.children) {
      const isOpen = open.has(icon.dataset.app);
      icon.classList.toggle('open', isOpen);
      icon.setAttribute('aria-pressed', String(isOpen));
    }
    onChange();
  }

  for (const app of APPS) {
    const icon = document.createElement('button');
    icon.type = 'button';
    icon.dataset.app = app.name;
    icon.setAttribute('aria-pressed', 'false');
    icon.innerHTML = `${app.icon}<span data-i18n="${app.name}"></span>`;
    icon.addEventListener('click', () => (open.has(app.name) ? close(app.name) : show(app)));
    dock.append(icon);
  }
  onLanguageChange(() => open.forEach(label));

  return { open: () => [...open.values()], close };
}
