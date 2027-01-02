// The account dialog: signing in, devices, and leaving with or without the data.
import { shareCat } from '../core/cat-share.js';
import { cleanName } from '../core/cat-config.js';
import { getLanguage, nameInText, t } from './i18n.js';
import { createSheet, make } from './sheet.js';

const SHORTEST = 8;
/** The name someone gave a device, or else what kind it is. */
export const deviceTitle = ({ name, platform }) => cleanName(name) || t(`platform${{ linux: 'Linux', windows: 'Windows', android: 'Android' }[platform] ?? 'Web'}`);

const CONTENT = `
  <section data-slot="out">
    <p data-i18n="accountWhy"></p>
    <p class="small" data-i18n="accountShort"></p>
    <p data-website><a href="privacy.html" target="_blank" rel="noopener" data-i18n="accountPrivacy"></a></p>
    <div data-slot="google"><button type="button" class="wide" data-do="google" data-i18n="withGoogle"></button><p class="or" data-i18n="orEmail"></p></div>
    <form data-do="signIn">
      <label><span data-i18n="email"></span><input type="email" name="email" autocomplete="email" dir="ltr" required maxlength="200"></label>
      <label><span data-i18n="password"></span><input type="password" name="password" autocomplete="current-password" dir="ltr" maxlength="200"><small data-i18n="passwordHint"></small></label>
      <div class="buttons"><button type="submit" class="primary" data-i18n="signIn"></button><button type="button" data-do="signUp" data-i18n="signUp"></button></div>
      <button type="button" class="plain" data-do="forgot" data-i18n="forgot"></button>
    </form>
  </section>
  <section data-slot="other">
    <h3 data-i18n="otherTitle"></h3><p data-slot="otherText"></p>
    <div class="buttons"><button type="button" class="danger" data-do="replace" data-i18n="otherGo"></button><button type="button" data-do="signOut" data-i18n="cancel"></button></div>
  </section>
  <section data-slot="in">
    <p data-slot="who"></p>
    <div class="box" data-slot="confirm"><p data-i18n="confirmEmail"></p><button type="button" data-do="confirmEmail" data-i18n="sendAgain"></button></div>
    <div class="box" data-slot="moved"><p data-i18n="catMoved"></p><input readonly dir="ltr" data-slot="movedCode" data-i18n-label="catMoved"></div>
    <h3 data-i18n="devices"></h3><ul class="devices" data-slot="devices"></ul>
    <h3 data-i18n="yourData"></h3>
    <p data-website><a href="privacy.html" target="_blank" rel="noopener" data-i18n="accountPrivacy"></a></p>
    <p class="small" data-app data-i18n="exportInApps"></p>
    <div class="buttons"><button type="button" data-do="exportData" data-website data-i18n="exportData"></button><button type="button" data-do="signOut" data-i18n="signOut"></button></div>
    <details data-slot="delete"><summary data-i18n="deleteAccount"></summary><p data-i18n="deleteText"></p>
      <form data-do="deleteAccount"><label data-slot="deletePassword"><span data-i18n="deletePassword"></span><input type="password" name="password" autocomplete="current-password" dir="ltr" maxlength="200"></label>
      <button type="submit" class="danger" data-i18n="deleteGo"></button></form></details>
  </section>`;

export function createAccount({ connection, config, website, focusing, goToGoogle }) {
  let devices = new Map();
  let leave = null;
  let asking = null; // the device that may be removed

  const entry = () => {
    const form = sheet.find('form[data-do="signIn"]');
    return { email: form.elements.email.value.trim(), password: form.elements.password.value };
  };
  const clearPasswords = () => { for (const input of sheet.dialog.querySelectorAll('[type="password"]')) input.value = ''; };
  const signing = async (work) => {
    await work();
    clearPasswords();
  };

  const actions = {
    google: () => goToGoogle(),
    signIn: () => signing(() => connection.signIn(entry().email, entry().password)),
    signUp() {
      const { email, password } = entry();
      if (password.length < SHORTEST) return ['problemWeak', {}, true];
      return signing(() => connection.signUp(email, password));
    },
    async forgot() {
      await connection.resetPassword(entry().email);
      return ['forgotSent'];
    },
    replace: () => connection.replace(),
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
      clearPasswords();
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
      const check = make('label', '', { class: 'check' });
      const busy = id === mine && focusing();
      const box = make('input', '', { type: 'checkbox', 'data-do': 'joins', 'data-device': id, disabled: busy });
      box.checked = joins === true;
      check.append(box, make('span', t('joins')));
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
    sheet.part('google').hidden = !config.google;
    for (const name of ['out', 'other', 'in']) sheet.part(name).hidden = name !== (step === 'busy' ? 'out' : step);
    if (news?.gone) sheet.say(news.gone === 'deleted' ? 'goneDeleted' : 'goneRemoved', {}, true);
    if (step === 'other') sheet.part('otherText').textContent = t('otherText', { email: nameInText(user.email) });
    if (step !== 'in') {
      leave?.();
      leave = null;
      devices = new Map();
      return;
    }
    leave ??= connection.watchDevices((all) => { devices = all; showDevices(); });
    sheet.part('who').textContent = t('signedInAs', { email: nameInText(user.email) });
    sheet.part('confirm').hidden = user.verified;
    sheet.part('moved').hidden = !news?.cat;
    if (news?.cat) sheet.part('movedCode').value = shareCat(news.cat);
    sheet.part('deletePassword').hidden = !user.hasPassword;
    showDevices();
  }

  const sheet = createSheet({
    name: 'account',
    title: 'account',
    content: CONTENT,
    actions,
    update,
    onClose() {
      leave?.();
      leave = null;
      asking = null;
      clearPasswords();
      sheet.part('delete').open = false;
      if (connection.state().news) connection.forgetNews();
      if (connection.state().step === 'other') connection.signOut().catch(() => {}); // no answer is a no
    },
  });
  for (const part of sheet.dialog.querySelectorAll(website ? '[data-app]' : '[data-website]')) part.remove();
  connection.onState(() => { if (sheet.dialog.open) update(); });
  return sheet;
}
