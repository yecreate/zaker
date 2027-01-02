// Below the note: sending a file to another device, the files that arrived, and the code that locks
// it all. Without an account, or before it is switched on, it says what this is good for.
import { LARGEST_FILE, MOST_FILES, readPhrase, showPhrase } from '../core/lock.js';
import { deviceTitle } from './account.js';
import { ICONS } from './art.js';
import { getLanguage, nameInText, t } from './i18n.js';
import { saveFile, surelyOn } from './save-file.js';
import { createSheet, make } from './sheet.js';

/** A laptop and a phone, with a note and a file on their way between them. */
const PICTURE = `<svg class="between" viewBox="0 0 320 132" aria-hidden="true">
  <path d="M104 74C140 22 190 22 226 62" fill="none" stroke="#a9b598" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 9"/>
  <rect x="22" y="38" width="96" height="62" rx="8" fill="#2f3526"/><rect x="28" y="44" width="84" height="50" rx="4" fill="#fdf6df"/>
  <path d="M10 102H130l-7 10H17Z" fill="#8d9781"/><path d="M38 58H84M38 69H98M38 80H72" stroke="#c9bb92" stroke-width="4" stroke-linecap="round"/>
  <rect x="234" y="26" width="52" height="88" rx="10" fill="#2f3526"/><rect x="239" y="32" width="42" height="76" rx="6" fill="#fdf6df"/>
  <path d="M246 47H268M246 58H274M246 69H261" stroke="#c9bb92" stroke-width="4" stroke-linecap="round"/>
  <g class="travels"><path d="M150 10h20l10 10v28h-30Z" fill="#fcfdf8" stroke="#55621f" stroke-width="2.500" stroke-linejoin="round"/><path d="M170 10v10h10M156 30h18M156 38h12" fill="none" stroke="#55621f" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"/></g>
</svg>`;
const BAR = '<span class="meter" hidden><b></b></span>';

const CONTENT = `
  <section class="here" data-slot="waiting"><h3 data-i18n="syncForHere"></h3><ul class="files" data-slot="here"></ul></section>
  <div class="beside">
    <section class="card start" data-slot="start">${PICTURE}<h3 data-i18n="syncTitle"></h3><p data-i18n="syncWhy"></p>
      <button type="button" class="main" data-do="account" data-i18n="syncSignIn"></button>
      <button type="button" class="main" data-do="turnOn" data-i18n="syncTurnOn"></button>
      <p class="safe">${ICONS.lock}<span data-i18n="syncLocked"></span></p></section>
    <section class="card start" data-slot="code">${PICTURE}<h3 data-i18n="syncEnterTitle"></h3><p data-i18n="syncEnterWhy"></p>
      <form data-do="enter"><input type="text" name="phrase" class="num" data-i18n-label="syncCode" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" required>
        <button type="submit" class="main" data-i18n="syncEnter"></button></form>
      <details><summary data-i18n="syncLost"></summary><p data-i18n="syncLostWhy"></p><button type="button" class="soft danger" data-do="newCode" data-i18n="syncNewCode"></button></details></section>
    <section class="card quiet" data-slot="wait"><p data-i18n="syncWait"></p></section>
    <section class="card fresh" data-slot="fresh"><h3 data-i18n="syncFresh"></h3>
      <ol><li data-i18n="syncFresh1"></li><li data-i18n="syncFresh2"></li></ol>
      <output class="phrase num" data-slot="phraseNow"></output>
      <div class="buttons"><button type="button" class="soft" data-do="copy">${ICONS.copy}<span data-i18n="syncCopy"></span></button><button type="button" class="link" data-do="done" data-i18n="syncDone"></button></div></section>
    <section class="card send" data-slot="send"><h3 data-i18n="syncSend"></h3>
      <p class="quiet" data-slot="how"></p>
      <p data-slot="noDevice" data-i18n="syncNoDevice"></p>
      <ul class="to" data-slot="to"></ul>
      <div data-slot="onWay"><h4 data-i18n="syncOnWay"></h4><ul class="files" data-slot="away"></ul></div></section>
    <section data-slot="settings"><p class="card box" data-slot="tooLong" data-i18n="syncTooLong"></p>
      <details class="card code-box"><summary>${ICONS.lock}<span data-i18n="syncMore"></span>${ICONS.down}</summary>
        <output class="phrase num" data-slot="phrase"></output>
        <button type="button" class="soft" data-do="copy">${ICONS.copy}<span data-i18n="syncCopy"></span></button>
        <p class="quiet" data-i18n="syncCodeWhy"></p>
        <label class="row"><span data-i18n="syncNotes"></span><input type="checkbox" role="switch" data-do="notes"></label>
        <details><summary data-i18n="syncNewCode"></summary><p class="quiet" data-i18n="syncLostWhy"></p><button type="button" class="soft danger" data-do="newCode" data-i18n="syncNewCode"></button></details>
        <details><summary data-i18n="syncStop"></summary><p class="quiet" data-i18n="syncStopWhy"></p><button type="button" class="soft danger" data-do="stop" data-i18n="syncStop"></button></details></details></section>
  </div>`;
const SECTIONS = { wait: ['wait'], out: ['start'], off: ['start'], code: ['code'], on: ['send', 'settings'] };

/** The picture for a device: what it says it is, or what its name says. */
const pictureOf = ({ name = '', platform }) => ICONS[/tab|ipad|تاب/i.test(name) ? 'tablet' : platform === 'android' || /phone|android|موبايل|تليفون/i.test(name) ? 'phone' : 'laptop'];
/** What kind of file it is, in a few letters. */
const kindOf = (name) => name.match(/\.(\w{1,4})$/)?.[1].toUpperCase() ?? '';

function sizeOf(bytes) {
  const [value, unit] = bytes < 1e6 ? [Math.max(1, Math.round(bytes / 1000)), 'kilobyte'] : [Math.round(bytes / 1e5) / 10, 'megabyte'];
  return new Intl.NumberFormat(getLanguage() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { style: 'unit', unit, unitDisplay: 'short' }).format(value);
}

/** place is the place for notes, where the note already is. onCount(number) hears how many files wait for this device. */
export function createLocker({ place, connection, store, openAccount, onCount }) {
  let state = null; // what cloud/locker.js says, or null while that isn't known
  let devices = new Map();
  let api = null;
  let watching = null;
  let leaveDevices = null;
  let turn = 0;
  const saved = new Map(); // files that arrived while this page is open: id → { name, bytes }

  let fresh = false; // the code was made just now, and the other devices still need it
  const cards = new Map(); // one for each device. They stay the same, because a file is being chosen in one

  /** How far it is, as words and as a bar on what was pressed. */
  function percent(key, inside) {
    const bar = inside?.querySelector('.meter');
    return (part) => {
      sheet.say(key, { percent: Math.round(part * 100) });
      if (!bar) return;
      bar.hidden = part >= 1;
      bar.firstElementChild.style.transform = `scaleX(${part.toFixed(3)})`;
    };
  }
  const waiting = (place) => state?.files.find((file) => file.place === place);

  async function save(name, bytes) {
    const as = await saveFile(name, bytes);
    return as && [surelyOn() === 'phone' ? 'syncSavedPhone' : 'syncSaved', { name: nameInText(as) }];
  }

  const actions = {
    account() { openAccount(); },
    async turnOn() {
      await api.start();
      fresh = true;
    },
    async newCode() {
      await api.start({ replace: true });
      fresh = true;
    },
    done() { fresh = false; },
    async enter({ elements }) {
      if (!readPhrase(elements.phrase.value)) return ['problemCodeWrong', {}, true];
      await api.enter(elements.phrase.value);
      elements.phrase.value = '';
      return ['syncEntered'];
    },
    notes: ({ checked }) => api.setNotes(checked),
    async copy() {
      const output = sheet.part(fresh ? 'phraseNow' : 'phrase');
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

    /** Choosing the file is all it takes. */
    async send(input) {
      const [file] = input.files;
      if (!file) return undefined;
      const card = input.closest('li');
      try {
        if (file.size > LARGEST_FILE) return ['problemFileLarge', {}, true];
        const bytes = new Uint8Array(await file.arrayBuffer());
        await api.send({ name: file.name, bytes, to: input.dataset.device }, percent('syncSending', card));
        return ['syncSent', { name: nameInText(file.name), device: nameOf(input.dataset.device) }];
      } finally {
        input.value = ''; // so the same file can be chosen again
        card.querySelector('.meter').hidden = true;
      }
    },
    async save(pressed) {
      const file = waiting(pressed.dataset.place);
      if (!file) return ['problemFileGone', {}, true];
      const bytes = await api.receive(file, percent('syncGetting', pressed.closest('li')));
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
  function cross(what, at) {
    const made = make('button', '', { type: 'button', class: 'x', 'data-do': what, 'data-place': at, 'aria-label': t('syncDelete') });
    made.innerHTML = ICONS.close;
    return made;
  }
  const nameOf = (id) => (devices.has(id) ? nameInText(deviceTitle(devices.get(id))) : t('syncOldDevice'));
  function row(name, about, ...buttons) {
    const item = make('li');
    item.innerHTML = `<i class="kind"></i><div><bdi></bdi><small></small></div>${BAR}`;
    const [kind, title, more] = ['.kind', 'bdi', 'small'].map((part) => item.querySelector(part));
    if (kindOf(name)) kind.textContent = kindOf(name);
    else kind.innerHTML = ICONS.file;
    [title.textContent, more.textContent] = [name, about];
    item.append(...buttons);
    return item;
  }

  function showFiles() {
    const files = state?.files ?? [];
    const here = files.filter(({ mine, ready }) => mine && ready);
    const away = files.filter(({ mine, ready }) => !mine || !ready);
    onCount(here.length);
    sheet.part('waiting').hidden = here.length + saved.size === 0;
    sheet.part('here').replaceChildren(
      ...here.map(({ place, name, size, from }) => row(name, t('syncFrom', { size: sizeOf(size), device: nameOf(from) }),
        button('syncSave', 'save', { class: 'soft good', 'data-place': place }), cross('remove', place))),
      ...[...saved].map(([id, { name, bytes }]) => row(name, sizeOf(bytes.length), button('syncSaveAgain', 'saveAgain', { class: 'soft', 'data-file': id }))),
    );
    sheet.part('onWay').hidden = away.length === 0;
    sheet.part('away').replaceChildren(...away.map(({ place, name, size, to, ready }) => row(
      name, t(ready ? 'syncToDevice' : 'syncUnfinished', { size: sizeOf(size), device: nameOf(to) }), button('syncTakeBack', 'remove', { class: 'link', 'data-place': place }),
    )));
  }

  function cardFor(id, device) {
    if (!cards.has(id)) {
      const item = make('li');
      item.innerHTML = `<label><input type="file" data-do="send"><i></i><span><strong></strong><small></small></span>${BAR}</label>`;
      item.querySelector('input').dataset.device = id;
      cards.set(id, item);
    }
    const item = cards.get(id);
    item.querySelector('i').innerHTML = pictureOf(device);
    item.querySelector('strong').textContent = deviceTitle(device);
    item.querySelector('small').textContent = t('syncChoose');
    return item;
  }
  function showDevices() {
    const others = [...devices].filter(([id]) => id !== connection.state().device).sort(([, a], [, b]) => b.seen - a.seen);
    for (const id of cards.keys()) if (!others.some(([other]) => other === id)) cards.delete(id);
    for (const [id, device] of others) cardFor(id, device);
    const list = sheet.part('to');
    // In the order they came, so nothing moves away from under a finger.
    if (list.children.length !== cards.size || [...cards.values()].some((card, i) => list.children[i] !== card)) list.replaceChildren(...cards.values());
    sheet.part('noDevice').hidden = others.length > 0;
    sheet.part('how').hidden = others.length === 0;
    sheet.part('how').textContent = t(surelyOn() || !matchMedia('(hover: hover)').matches ? 'syncHow' : 'syncHowDrop', { count: MOST_FILES });
  }

  function update() {
    const { step: where } = connection.state();
    const step = where === 'in' ? state?.step ?? 'wait' : 'out';
    for (const name of new Set(Object.values(SECTIONS).flat())) sheet.part(name).hidden = !SECTIONS[step].includes(name);
    sheet.part('fresh').hidden = !fresh || step !== 'on';
    for (const [name, needs] of [['account', 'out'], ['turnOn', 'off']]) sheet.find(`.main[data-do="${name}"]`).hidden = step !== needs;
    showFiles();
    if (step !== 'on') return;
    showDevices();
    for (const slot of ['phrase', 'phraseNow']) sheet.part(slot).textContent = showPhrase(state.phrase);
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
    const wanted = next && (sheet.shown || Boolean(await store.get('lock')));
    if (now !== turn) return;
    if (!wanted || next !== api) leave();
    if (wanted) {
      api = next;
      watching ??= api.watch((found) => {
        state = found;
        if (sheet.shown) update();
        else showFiles();
      }, (name) => {
        leave();
        if (sheet.shown) sheet.say(name === 'offline' ? 'problemOffline' : name === 'full' ? 'problemFull' : 'problemUnknown', {}, true);
      });
      if (sheet.shown) leaveDevices ??= connection.watchDevices((all) => { devices = all; update(); });
      watching.look();
    }
    update();
  }

  const sheet = createSheet({
    name: 'locker',
    place,
    fades: true,
    content: CONTENT,
    actions,
    update,
    onOpen: follow,
    onClose() {
      leaveDevices?.();
      leaveDevices = null;
      fresh = false;
      sheet.find('[data-slot="code"] form').reset();
      for (const part of sheet.dialog.querySelectorAll('details')) part.open = false;
      follow();
    },
  });
  // A file can be dropped on a device. Beside one, the browser would open it in place of this page.
  for (const name of ['dragenter', 'dragover', 'dragleave', 'drop']) {
    place.addEventListener(name, (event) => {
      const card = event.target.closest?.('.to label');
      for (const other of place.querySelectorAll('.to .over')) if (other !== card) other.classList.remove('over');
      card?.classList.toggle('over', name === 'dragenter' || name === 'dragover');
      if (!card && event.dataTransfer?.types.includes('Files')) event.preventDefault();
    });
  }
  place.querySelector('[data-note="files"]').hidden = false; // there is something to go to now
  connection.onState(follow);
  store.subscribe(follow);
  store.onSave((name) => { if (['lock', 'synced'].includes(name)) follow(); });
  return { open: sheet.open, close: sheet.close, get shown() { return sheet.shown; } };
}
