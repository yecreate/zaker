// These run inside a website, but only in a tab that is about to be closed. The browser copies each
// function there on its own, so none of them can use anything from outside itself.

/**
 * Whether something is typed here that isn't sent yet, whether a call is open, and whether the cover is
 * there already, with what Tom's paw needs to find the tab. Only these answers leave the page, never
 * what is written in it.
 */
export function inspect() {
  const everything = [];
  const collect = (root) => {
    for (const element of root.querySelectorAll('*')) {
      everything.push(element);
      if (element.shadowRoot) collect(element.shadowRoot);
    }
  };
  collect(document);

  const seen = (element) => element.getClientRects().length > 0;
  const TEXT = ['text', 'email', 'url', 'tel', 'number'];
  const search = (element) => element.type === 'search' || element.getAttribute('role') === 'searchbox'
    || /^(?:q|query|search|search_query)$/i.test(element.name ?? '') || element.closest('[role="search"]') !== null;
  const typed = (element) => {
    if (element.isContentEditable) {
      return !element.parentElement?.isContentEditable && element.textContent.trim() !== '' && !search(element) && seen(element);
    }
    const kind = element.localName;
    if (kind !== 'textarea' && kind !== 'input') return false;
    if (element.type === 'file') return element.files.length > 0;
    if (element.disabled || element.readOnly || element.value.trim() === '' || search(element) || !seen(element)) return false;
    if (kind === 'textarea') return element.value !== element.defaultValue;
    // Some pages copy what is typed into the default, so the one in use counts anyway.
    return TEXT.includes(element.type) && (element.value !== element.defaultValue || element.matches(':focus'));
  };
  const call = (element) => /^(?:video|audio)$/.test(element.localName)
    && element.srcObject instanceof MediaStream && element.srcObject.getTracks().some(({ readyState }) => readyState === 'live');
  return {
    unsent: everything.some(typed), calling: everything.some(call), covered: document.querySelector('[data-zaker-cover]') !== null,
    // For Tom's paw: how large a pixel is, and in Firefox where the page is on the screen.
    ratio: devicePixelRatio, origin: globalThis.mozInnerScreenX === undefined ? null : [mozInnerScreenX, mozInnerScreenY],
  };
}

/** Put a cover over the page, or take it away. The page stays as it is underneath. */
export function cover(about) {
  const MARK = 'data-zaker-cover';
  const old = document.querySelector(`[${MARK}]`);
  if (!about) {
    old?.remove();
    return;
  }
  if (old) return;
  for (const media of document.querySelectorAll('video, audio')) media.pause();

  const host = document.createElement('div');
  host.setAttribute(MARK, '');
  const root = host.attachShadow({ mode: 'closed' }); // the styles of the page stay out
  // Styles are set one by one, because a page can forbid style sheets.
  const make = (name, styles, text = '') => {
    const element = document.createElement(name);
    Object.assign(element.style, styles);
    element.textContent = text;
    return element;
  };
  const dialog = make('dialog', {
    position: 'fixed', inset: '0', width: '100vw', height: '100vh', maxWidth: 'none', maxHeight: 'none', margin: '0', padding: '24px',
    border: '0', boxSizing: 'border-box', overflow: 'auto', background: '#dbe4d0', color: '#262b20', font: '400 17px/1.6 system-ui, sans-serif',
  });
  dialog.dir = about.dir;
  dialog.lang = about.lang;
  const box = make('div', { minHeight: '100%', display: 'grid', alignContent: 'center', justifyItems: 'center', gap: '14px', textAlign: 'center' });
  if (about.picture) {
    const drawing = document.importNode(new DOMParser().parseFromString(about.picture, 'image/svg+xml').documentElement, true);
    Object.assign(drawing.style, { width: '203px', height: '190px' });
    box.append(drawing);
  }
  box.append(
    make('p', { margin: '0', fontSize: '26px', fontWeight: '700' }, about.title),
    make('p', { margin: '0', maxWidth: '34em' }, about.text),
  );
  const button = (text, primary, action) => {
    const element = make('button', {
      minHeight: '44px', padding: '8px 18px', border: '1px solid #55621f', borderRadius: '12px', font: 'inherit', cursor: 'pointer',
      background: primary ? '#55621f' : '#f7f9f3', color: primary ? '#fff' : '#262b20',
    }, text);
    element.addEventListener('click', (event) => {
      if (event.isTrusted) (globalThis.browser ?? globalThis.chrome).runtime.sendMessage({ do: action });
    });
    return element;
  };
  const buttons = make('div', { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '10px' });
  buttons.append(button(about.back, true, 'back'));
  if (about.allow) buttons.append(button(about.allow, false, 'allow'));
  box.append(buttons);
  dialog.append(box);
  root.append(dialog);
  // Nothing typed here may reach the page below.
  for (const name of ['keydown', 'keyup', 'keypress']) host.addEventListener(name, (event) => event.stopPropagation());
  dialog.addEventListener('cancel', (event) => event.preventDefault()); // the Escape key
  dialog.addEventListener('close', () => host.isConnected && dialog.showModal());
  document.documentElement.append(host);
  dialog.showModal();
}
