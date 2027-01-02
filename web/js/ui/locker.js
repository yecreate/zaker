// Notes and files: the code that locks them, syncing the note, and sending a file to another device.
import { LARGEST_FILE, MOST_FILES, readPhrase, showPhrase } from '../core/lock.js';
import { deviceTitle } from './account.js';
import { getLanguage, nameInText, t } from './i18n.js';
import { saveFile, surelyOn } from './save-file.js';
import { createSheet, make } from './sheet.js';

const CONTENT = `
  <section data-slot="out"><p data-i18n="syncNeedAccount"></p><button type="button" class="primary" data-do="account" data-i18n="openAccount"></button></section>
  <section data-slot="off"><p data-i18n="syncWhy"></p><p class="small" data-i18n="syncLocked"></p>
    <button type="button" class="primary" data-do="turnOn" data-i18n="syncTurnOn"></button></section>
  <section data-slot="code"><h3 data-i18n="syncEnterTitle"></h3><p data-i18n="syncEnterWhy"></p>
    <form data-do="enter"><label><span data-i18n="syncCode"></span><input type="text" name="phrase" dir="ltr" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" required></label>
      <button type="submit" class="primary" data-i18n="syncEnter"></button></form>
    <details><summary data-i18n="syncLost"></summary><p data-i18n="syncLostWhy"></p><button type="button" class="danger" data-do="newCode" data-i18n="syncNewCode"></button></details></section>
  <section data-slot="on">
    <h3 data-i18n="syncForHere"></h3><p class="small" data-slot="nothing" data-i18n="syncNothing"></p><ul class="files" data-slot="here"></ul>
    <h3 data-i18n="syncSend"></h3><p data-slot="noDevice" data-i18n="syncNoDevice"></p>
    <form data-do="send" data-slot="send">
      <label><span data-i18n="syncTo"></span><select name="to"></select></label>
      <div class="buttons"><label class="file"><input type="file" name="file" data-do="choose"><span data-i18n="syncChoose"></span></label>
        <button type="submit" class="primary" data-i18n="syncGo"></button></div>
      <p data-slot="chosen"></p><p class="small" data-slot="limits"></p></form>
    <div data-slot="onWay"><h3 data-i18n="syncOnWay"></h3><ul class="files" data-slot="away"></ul></div>
    <label class="check"><input type="checkbox" data-do="notes"><span data-i18n="syncNotes"></span></label>
    <p class="box" data-slot="tooLong" data-i18n="syncTooLong"></p>
    <div class="box"><h3 data-i18n="syncYourCode"></h3><div class="invite"><output class="num" dir="ltr" data-slot="phrase"></output><button type="button" data-do="copy" data-i18n="copyInvite"></button></div>
      <p class="small" data-i18n="syncCodeWhy"></p></div>
    <details data-slot="more"><summary data-i18n="syncMore"></summary>
      <p data-i18n="syncLostWhy"></p><button type="button" class="danger" data-do="newCode" data-i18n="syncNewCode"></button>
      <p data-i18n="syncStopWhy"></p><button type="button" class="danger" data-do="stop" data-i18n="syncStop"></button></details>
  </section>`;

function sizeOf(bytes) {
  const [value, unit] = bytes < 1e6 ? [Math.max(1, Math.round(bytes / 1000)), 'kilobyte'] : [Math.round(bytes / 1e5) / 10, 'megabyte'];
  return new Intl.NumberFormat(getLanguage() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { style: 'unit', unit, unitDisplay: 'short' }).format(value);
}

/** onCount(number) hears how many files wait for this device. */
export function createLockerSheet({ connection, store, openAccount, onCount }) {
  let state = null; // what cloud/locker.js says, or null while that isn't known
  let devices = new Map();
  let api = null;
  let watching = null;
  let leaveDevices = null;
  let turn = 0;
  const saved = new Map(); // files that arrived while this page is open: id → { name, bytes }

  const percent = (key) => (part) => sheet.say(key, { percent: Math.round(part * 100) });
  const waiting = (place) => state?.files.find((file) => file.place === place);

  async function save(name, bytes) {
    const as = await saveFile(name, bytes);
    return as && [surelyOn() === 'phone' ? 'syncSavedPhone' : 'syncSaved', { name: nameInText(as) }];
  }

  const actions = {
    account() {
      sheet.close();
      openAccount();
    },
    async turnOn() {
      await api.start();
      return ['syncOnNow'];
    },
    async newCode() {
      await api.start({ replace: true });
      return ['syncOnNow'];
    },
    async enter({ elements }) {
      if (!readPhrase(elements.phrase.value)) return ['problemCodeWrong', {}, true];
      await api.enter(elements.phrase.value);
      elements.phrase.value = '';
      return ['syncEntered'];
    },
    notes: ({ checked }) => api.setNotes(checked),
    async copy() {
      const output = sheet.part('phrase');
      try {
        await navigator.clipboard.writeText(output.textContent);
      } catch {
        getSelection().selectAllChildren(output);
        if (!document.execCommand('copy')) return undefined;
      }
      return ['copied'];
    },
    async stop() {
      await api.stop();
      return ['syncStopped'];
    },

    choose() {},
    async send({ elements }) {
      const [file] = elements.file.files;
      if (!file) return ['syncChooseFirst', {}, true];
      if (file.size > LARGEST_FILE) return ['problemFileLarge', {}, true];
      const bytes = new Uint8Array(await file.arrayBuffer());
      await api.send({ name: file.name, bytes, to: elements.to.value }, percent('syncSending'));
      elements.file.value = '';
      return ['syncSent'];
    },
    async save({ dataset }) {
      const file = waiting(dataset.place);
      if (!file) return ['problemFileGone', {}, true];
      const bytes = await api.receive(file, percent('syncGetting'));
      const said = await save(file.name, bytes);
      if (!said) return ['syncNotSaved'];
      // The browser doesn't say whether a download worked, so it can be saved again while this is open.
      if (!surelyOn()) saved.set(file.id, { name: file.name, bytes });
      await api.remove(file).catch(() => {}); // or after 7 days
      return said;
    },
    saveAgain: ({ dataset }) => save(saved.get(dataset.file).name, saved.get(dataset.file).bytes),
    async remove({ dataset }) {
      const file = waiting(dataset.place);
      if (file) await api.remove(file);
    },
  };

  const button = (key, what, more) => make('button', t(key), { type: 'button', 'data-do': what, ...more });
  const nameOf = (id) => (devices.has(id) ? nameInText(deviceTitle(devices.get(id))) : t('syncOldDevice'));
  function row(name, about, ...buttons) {
    const item = make('li');
    item.append(make('bdi', name), make('small', about), ...buttons);
    return item;
  }

  function showFiles() {
    const files = state?.files ?? [];
    const here = files.filter(({ mine, ready }) => mine && ready);
    const away = files.filter(({ mine, ready }) => !mine || !ready);
    onCount(here.length);
    sheet.part('nothing').hidden = here.length + saved.size > 0;
    sheet.part('here').replaceChildren(
      ...here.map(({ place, name, size, from }) => row(name, t('syncFrom', { size: sizeOf(size), device: nameOf(from) }),
        button('syncSave', 'save', { class: 'primary', 'data-place': place }), button('syncDelete', 'remove', { 'data-place': place }))),
      ...[...saved].map(([id, { name, bytes }]) => row(name, sizeOf(bytes.length), button('syncSaveAgain', 'saveAgain', { 'data-file': id }))),
    );
    sheet.part('onWay').hidden = away.length === 0;
    sheet.part('away').replaceChildren(...away.map(({ place, name, size, to, ready }) => row(
      name, t(ready ? 'syncToDevice' : 'syncUnfinished', { size: sizeOf(size), device: nameOf(to) }), button('syncTakeBack', 'remove', { 'data-place': place }),
    )));
  }

  function showDevices() {
    const { elements } = sheet.part('send');
    const others = [...devices].filter(([id]) => id !== connection.state().device).sort(([, a], [, b]) => b.seen - a.seen);
    const chosen = elements.to.value;
    elements.to.replaceChildren(...others.map(([id, device]) => make('option', deviceTitle(device), { value: id })));
    if (devices.has(chosen)) elements.to.value = chosen;
    sheet.part('send').hidden = others.length === 0;
    sheet.part('noDevice').hidden = others.length > 0;
    const [file] = elements.file.files;
    sheet.part('chosen').textContent = file ? `${nameInText(file.name)} (${sizeOf(file.size)})` : '';
    sheet.part('chosen').hidden = !file;
    sheet.part('limits').textContent = t('syncLimits', { count: MOST_FILES });
  }

  function update() {
    const step = connection.state().step === 'in' ? state?.step : 'out';
    for (const name of ['out', 'off', 'code', 'on']) sheet.part(name).hidden = name !== step;
    showFiles();
    if (step !== 'on') return;
    showDevices();
    sheet.part('phrase').textContent = showPhrase(state.phrase);
    sheet.find('[data-do="notes"]').checked = state.notes;
    sheet.part('tooLong').hidden = !state.tooLong;
  }

  function leave() {
    watching?.leave();
    leaveDevices?.();
    [watching, leaveDevices, state, api] = [null, null, null, null];
  }
  /** Watches while this is open, and on a device that has the code, so a file that arrives is noticed. */
  async function follow() {
    turn += 1;
    const now = turn;
    const next = connection.locker();
    const wanted = next && (sheet.dialog.open || Boolean(await store.get('lock')));
    if (now !== turn) return;
    if (!wanted || next !== api) leave();
    if (wanted) {
      api = next;
      watching ??= api.watch((found) => {
        state = found;
        if (sheet.dialog.open) update();
        else showFiles();
      }, (name) => {
        leave();
        if (sheet.dialog.open) sheet.say(name === 'offline' ? 'problemOffline' : name === 'full' ? 'problemFull' : 'problemUnknown', {}, true);
      });
      if (sheet.dialog.open) leaveDevices ??= connection.watchDevices((all) => { devices = all; update(); });
      watching.look();
    }
    update();
  }

  const sheet = createSheet({
    name: 'locker',
    title: 'syncTitle',
    content: CONTENT,
    actions,
    update,
    onOpen: follow,
    onClose() {
      leaveDevices?.();
      leaveDevices = null;
      sheet.find('[data-slot="code"] form').reset();
      for (const part of sheet.dialog.querySelectorAll('details')) part.open = false;
      follow();
    },
  });
  connection.onState(follow);
  store.subscribe(follow);
  store.onSave((name) => { if (['lock', 'synced'].includes(name)) follow(); });
  return { ...sheet, follow };
}
