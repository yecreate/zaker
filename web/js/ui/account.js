// The window for signing in, and the page with the devices and with leaving, with or without the data.
import { drawCat } from '../cat/rig.js';
import { shareCat } from '../core/cat-share.js';
import { cleanName } from '../core/cat-config.js';
import { DESK, GOOGLE } from './art.js';
import { getLanguage, nameInText, t } from './i18n.js';
import { createSheet, make } from './sheet.js';

const SHORTEST = 8;
/** The name someone gave a device, or else what kind it is. */
export const deviceTitle = ({ name, platform }) => cleanName(name) || t(`platform${{ linux: 'Linux', windows: 'Windows', android: 'Android' }[platform] ?? 'Web'}`);

const SIGN_IN = `
  <section data-slot="out">
    <p class="quiet" data-slot="text"></p>
    <div data-slot="google"><button type="button" class="google" data-do="google">${GOOGLE}<span data-i18n="withGoogle"></span></button><p class="or"><span data-i18n="or"></span></p></div>
    <form data-do="enter">
      <label><span data-i18n="email"></span><input type="email" name="email" autocomplete="email" dir="ltr" placeholder="name@example.com" required maxlength="200"></label>
      <div class="field"><div class="split"><label for="sign-in-password" data-i18n="password"></label><button type="button" class="link" data-do="forgot" data-slot="forgot" data-i18n="forgot"></button></div>
        <input type="password" id="sign-in-password" name="password" autocomplete="current-password" dir="ltr" maxlength="200"><small data-slot="hint" data-i18n="passwordHint"></small></div>
      <button type="submit" class="main" data-slot="enter"></button>
    </form>
    <p class="swap"><span data-slot="ask"></span> <button type="button" class="link" data-do="swap" data-slot="swap"></button></p>
    <p class="foot" data-website><a href="privacy.html" target="_blank" rel="noopener" data-i18n="accountPrivacy"></a></p>
    <p class="foot" data-app data-i18n="accountShort"></p>
  </section>
  <section data-slot="other">
    <p data-slot="otherText"></p>
    <div class="buttons"><button type="button" class="danger" data-do="replace" data-i18n="otherGo"></button><button type="button" data-do="signOut" data-i18n="cancel"></button></div>
  </section>`;
const PICTURE = `<div class="picture">${DESK}<i class="picture-cat"></i></div>`;
const PAGE = `
  <section data-slot="out"><p data-i18n="signedOutText"></p><button type="button" class="main" data-do="open" data-i18n="signIn"></button></section>
  <section data-slot="in">
    <div class="whoami"><span class="face mid"></span><div><strong data-i18n="accountOf"></strong><small><bdi dir="ltr" data-slot="who"></bdi></small></div></div>
    <div class="box" data-slot="confirm"><p data-i18n="confirmEmail"></p><button type="button" class="soft" data-do="confirmEmail" data-i18n="sendAgain"></button></div>
    <div class="box" data-slot="moved"><p data-i18n="catMoved"></p><input readonly dir="ltr" data-slot="movedCode" data-i18n-label="catMoved"></div>
    <h4 data-i18n="devices"></h4><ul class="devices" data-slot="devices"></ul>
    <h4 data-i18n="yourData"></h4>
    <p class="quiet" data-i18n="accountShort"></p>
    <p data-website><a href="privacy.html" target="_blank" rel="noopener" data-i18n="accountPrivacy"></a></p>
    <p class="quiet" data-app data-i18n="exportInApps"></p>
    <div class="buttons"><button type="button" class="soft" data-do="exportData" data-website data-i18n="exportData"></button><button type="button" class="soft" data-do="signOut" data-i18n="signOut"></button></div>
    <details data-slot="delete"><summary data-i18n="deleteAccount"></summary><p data-i18n="deleteText"></p>
      <form data-do="deleteAccount"><label data-slot="deletePassword"><span data-i18n="deletePassword"></span><input type="password" name="password" autocomplete="current-password" dir="ltr" maxlength="200"></label>
      <button type="submit" class="soft danger" data-i18n="deleteGo"></button></form></details>
  </section>`;

/**
 * The window for signing in. Who has no account yet can switch to making one, in the same window.
 * cat() is the cat in the picture, onIn(isNew) hears that someone is in.
 */
export function createSignIn({ connection, config, website, goToGoogle, cat, onIn }) {
  let isNew = false;
  let inside = true; // whether someone was signed in when it was last looked at
  const form = () => sheet.find('form');
  const clear = () => { form().elements.password.value = ''; };

  const actions = {
    google: () => goToGoogle(),
    async enter() {
      const { email, password } = form().elements;
      if (isNew && password.value.length < SHORTEST) return ['problemWeak', {}, true];
      await (isNew ? connection.signUp : connection.signIn)(email.value.trim(), password.value);
      clear();
      return undefined;
    },
    async forgot() {
      await connection.resetPassword(form().elements.email.value.trim());
      return ['forgotSent'];
    },
    swap() {
      isNew = !isNew;
      clear();
    },
    replace: () => connection.replace(),
    signOut: () => connection.signOut(),
  };

  /** He is polite: while a password is typed, he turns around. */
  function draw() {
    const pose = document.activeElement === form().elements.password ? 'away' : 'sitting';
    const svg = drawCat(pose, { look: cat() });
    const time = svg.querySelector('[data-part="time"]');
    if (time) time.textContent = '25:00';
    sheet.find('.picture-cat').replaceChildren(svg);
  }

  function update() {
    const { step, user } = connection.state();
    if (step === 'in') {
      if (!inside) {
        inside = true;
        const made = isNew;
        sheet.close();
        onIn(made);
      }
      return;
    }
    inside = false;
    const other = step === 'other';
    sheet.title(other ? 'otherTitle' : isNew ? 'makeAccount' : 'hello');
    sheet.part('out').hidden = other;
    sheet.part('other').hidden = !other;
    if (other) sheet.part('otherText').textContent = t('otherText', { email: nameInText(user.email) });
    sheet.part('google').hidden = !config.google;
    const text = (name, key) => { sheet.part(name).textContent = t(key); };
    text('text', isNew ? 'makeAccountText' : 'helloText');
    text('enter', isNew ? 'signUp' : 'signIn');
    text('ask', isNew ? 'haveAccount' : 'newHere');
    text('swap', isNew ? 'signIn' : 'makeAccount');
    sheet.part('forgot').hidden = isNew;
    sheet.part('hint').hidden = !isNew;
    form().elements.password.autocomplete = isNew ? 'new-password' : 'current-password';
  }

  const sheet = createSheet({
    name: 'signin',
    title: 'hello',
    aside: PICTURE,
    content: SIGN_IN,
    actions,
    update,
    onOpen() {
      isNew = false;
      inside = connection.state().step === 'in';
      draw();
    },
    onClose() {
      clear();
      if (connection.state().news?.gone) connection.forgetNews();
      if (connection.state().step === 'other') connection.signOut().catch(() => {}); // no answer is a no
    },
  });
  for (const part of sheet.dialog.querySelectorAll(website ? '[data-app]' : '[data-website]')) part.remove();
  for (const name of ['focus', 'blur']) form().elements.password.addEventListener(name, () => setTimeout(draw));
  connection.onState(() => { if (sheet.dialog.open) update(); });
  return sheet;
}

/** The page about the account, in place. signIn() opens the window above. */
export function createAccount({ place, connection, website, focusing, signIn }) {
  let devices = new Map();
  let leave = null;
  let asking = null; // the device that may be removed

  const actions = {
    open: () => signIn(),
    signOut: () => connection.signOut(),
    async confirmEmail() {
      await connection.confirmEmail();
      return ['sentAgain'];
    },
    async rename({ value, dataset }) {
      const name = cleanName(value);
      if (name) await connection.changeDevice(dataset.device, { name });
    },
    joins: ({ checked, dataset }) => connection.changeDevice(dataset.device, { joins: checked }),
    askRemove({ dataset }) { asking = dataset.device; },
    keep() { asking = null; },
    async removeDevice({ dataset }) {
      asking = null;
      await connection.removeDevice(dataset.device);
    },
    async exportData() {
      const text = JSON.stringify(await connection.exportData(), null, 2);
      const address = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
      make('a', '', { href: address, download: 'zaker-data.json' }).click();
      setTimeout(() => URL.revokeObjectURL(address), 60_000);
    },
    async deleteAccount({ elements }) {
      const result = await connection.deleteAccount(elements.password.value);
      elements.password.value = '';
      return result === 'again' ? ['deleteAgain', {}, true] : ['deleted'];
    },
  };

  function showDevices() {
    const list = sheet.part('devices');
    if (list.contains(document.activeElement) && document.activeElement.matches('input[type="text"]')) return; // someone is typing
    const { device: mine } = connection.state();
    const date = new Intl.DateTimeFormat(getLanguage() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' });
    const sorted = [...devices].sort(([a, one], [b, two]) => (b === mine) - (a === mine) || two.seen - one.seen);
    list.replaceChildren(...sorted.map(([id, { name, platform, joins, seen }]) => {
      const item = make('li');
      const input = make('input', '', { type: 'text', maxlength: 40, dir: 'auto', 'data-do': 'rename', 'data-device': id, 'aria-label': t('deviceName') });
      input.value = deviceTitle({ name, platform });
      const check = make('label', '', { class: 'joins' });
      const busy = id === mine && focusing();
      const box = make('input', '', { type: 'checkbox', role: 'switch', 'data-do': 'joins', 'data-device': id, disabled: busy });
      box.checked = joins === true;
      check.append(make('span', t('joins')), box);
      const where = id === mine ? t('thisDevice') : t('lastSeen', { date: Number.isFinite(seen) ? date.format(seen) : '' });
      item.append(input, make('small', busy ? `${where}. ${t('joinsLater')}` : where), check);
      if (id !== mine && asking !== id) item.append(make('button', t('removeDevice'), { type: 'button', 'data-do': 'askRemove', 'data-device': id }));
      if (asking === id) {
        const box = make('div', '', { class: 'asking' });
        box.append(
          make('p', t('removeDeviceSure', { name: nameInText(input.value) })),
          make('button', t('removeDevice'), { type: 'button', class: 'danger', 'data-do': 'removeDevice', 'data-device': id }),
          make('button', t('cancel'), { type: 'button', 'data-do': 'keep' }),
        );
        item.append(box);
      }
      return item;
    }));
  }

  function update() {
    const { step, user, news } = connection.state();
    for (const name of ['out', 'in']) sheet.part(name).hidden = (name === 'in') !== (step === 'in');
    if (step !== 'in') {
      leave?.();
      leave = null;
      devices = new Map();
      return;
    }
    leave ??= connection.watchDevices((all) => { devices = all; showDevices(); });
    sheet.part('who').textContent = user.email;
    sheet.part('confirm').hidden = user.verified;
    sheet.part('moved').hidden = !news?.cat;
    if (news?.cat) sheet.part('movedCode').value = shareCat(news.cat);
    sheet.part('deletePassword').hidden = !user.hasPassword;
    showDevices();
  }

  const sheet = createSheet({
    name: 'account',
    place,
    content: PAGE,
    actions,
    update,
    onClose() {
      leave?.();
      leave = null;
      asking = null;
      sheet.find('[data-slot="deletePassword"] input').value = '';
      sheet.part('delete').open = false;
      if (connection.state().news) connection.forgetNews();
    },
  });
  for (const part of sheet.dialog.querySelectorAll(website ? '[data-app]' : '[data-website]')) part.remove();
  connection.onState(() => { if (sheet.shown) update(); });
  return sheet;
}
