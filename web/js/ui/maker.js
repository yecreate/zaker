// The cat maker: options on one side, the living cat on the other. Nothing changes
// on the desktop until Save.
import { coloursShown } from '../cat/coat.js';
import { drawCat } from '../cat/rig.js';
import { cleanName, OPTIONS, TOM, WITH_LAYOUTS } from '../core/cat-config.js';
import { readShared, shareCat } from '../core/cat-share.js';
import { createDraft, sameCat } from '../core/draft.js';
import { TOMS } from '../core/palette.js';
import { randomCat } from '../core/random-cat.js';
import { READY_MADE } from '../core/ready-made.js';
import { levelFor, unlocksOf } from '../core/rewards.js';
import { nameInText, t, translate } from './i18n.js';
import { listen } from './input.js';
import { createPhoto } from './photo.js';
import { createTom } from './tom.js';

/* ---------- What can be chosen ---------- */

const READY = {
  tom: 'tom', orange: 'catOrange', black: 'catBlack', tuxedo: 'catTuxedo', calico: 'catCalico', grey: 'catGrey', siamese: 'catSiamese',
};
// In the order they are shown: slim, regular, chunky.
const SHOWN = {
  gender: ['he', 'she'],
  build: ['slim', 'regular', 'chunky'],
  face: ['full', 'slim'],
  fur: ['short', 'fluffy'],
  pattern: ['solid', 'tabby', 'patches', 'tuxedo', 'points', 'calico'],
  eyes: ['round', 'almond'],
  ears: ['pointed', 'rounded', 'folded'],
  tail: ['thick', 'slim', 'short'],
  accessory: OPTIONS.accessory,
};
/** A reward starts in its own colour, until someone chooses another one. */
const OWN_COLOURS = Object.fromEntries(unlocksOf('outfit').map(({ name, colour }) => [name, colour]));
const FURS = ['#fffefc', '#f3e6d2', '#eda55c', '#8a5a3c', '#8f98a3', '#2e2b30'];
/** A few natural colours to choose from. Any other colour is possible too. */
const NATURAL = {
  fur: FURS,
  second: ['#e2934a', '#c8702c', '#6f5a48', '#5f6773', '#3b3536', '#fffefc'],
  third: ['#3a3634', '#8a5a3c', '#e2934a', '#8f98a3', '#c9a27c', '#fffefc'],
  eye: ['#858a4a', '#6fae6a', '#e3a92f', '#d98032', '#5b9fd0', '#8a5a3c'],
  otherEye: ['#5b9fd0', '#6fae6a', '#e3a92f', '#d98032', '#858a4a', '#8a5a3c'],
  nose: ['#dc9a90', '#e8929b', '#b5716a', '#8a5d54', '#6f6068', '#3f302b'],
  innerEar: ['#f3cdbd', '#e8a9a4', '#dcb4a2', '#a5806f', '#7d6770', '#4a4047'],
  accessory: ['#3f8790', '#c2444c', '#e0b04c', '#4d6fa8', '#8a5fa0', '#5f8f55'],
};
const capital = (word) => word[0].toUpperCase() + word.slice(1);
const colourKey = (name) => `colour${capital(name)}`;

/* ---------- Its page ---------- */

const icon = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const words = (key) => `<span data-i18n="${key}"></span>`;
const group = (key, content, more = '') => `<fieldset ${more}><legend data-i18n="${key}"></legend>${content}</fieldset>`;
const radio = (part, value, text) => `<label class="chip"><input type="radio" name="maker-${part}" value="${value}" data-part-choice="${part}">${text}</label>`;
const choice = (part, more) => group(part, `<div class="chips">${
  SHOWN[part].map((value) => radio(part, value, words(part === 'gender' ? value : part + capital(value)) + (part === 'accessory' ? '<small></small>' : ''))).join('')}</div>`, more);
const toggle = (name) => `<label class="chip"><input type="checkbox" data-part-toggle="${name}">${words(name)}</label>`;
const colour = (name) => `<div class="colour" data-colour="${name}"><span data-i18n="${colourKey(name)}"></span><div class="swatches">${
  NATURAL[name].map((value) => `<button type="button" class="swatch" data-value="${value}"></button>`).join('')
}<input type="color" data-any></div></div>`;

const PAGE = `
  <header><h2 id="maker-title" data-i18n="makeCat"></h2>
    <button type="button" class="maker-close" data-maker="close" data-i18n-label="closeMaker">${icon('M7 7 17 17M17 7 7 17')}</button></header>
  <div class="maker-body">
    <section class="maker-preview" data-i18n-label="makeCat">
      <div class="maker-cat"><button type="button" class="pet"></button></div>
      <div class="maker-tools">
        <button type="button" data-maker="turn">${words('turnAround')}</button>
        <button type="button" data-maker="undo">${words('undo')}</button>
        <button type="button" data-maker="random">${words('randomCat')}</button>
        <button type="button" data-maker="tom">${words('backToTom')}</button>
      </div>
    </section>
    <div class="maker-options" tabindex="-1">
      ${group('startWith', `<div class="ready">${Object.entries(READY).map(([name, key]) => (
    `<button type="button" data-ready="${name}">${words(key)}</button>`)).join('')}</div>`)}
      <div class="maker-name"><label for="maker-name" data-i18n="name"></label>
        <input id="maker-name" type="text" dir="auto" autocomplete="off" spellcheck="false" data-i18n-placeholder="tom"></div>
      ${choice('gender')}${choice('build')}${choice('face')}${choice('fur')}${choice('pattern')}
      ${group('layout', `<div class="chips">${[1, 2, 3].map((value) => radio('layout', value, `<span class="num">${value}</span>`)).join('')}${toggle('mirrored')}</div>`, 'data-if="layout"')}
      ${group('furColours', colour('fur') + colour('second') + colour('third'))}
      ${group('white', `<div class="chips">${toggle('socks')}${toggle('chest')}${toggle('tailTip')}</div>`)}
      ${choice('eyes')}
      ${group('colourEye', `${colour('eye')}<div class="chips"><label class="chip"><input type="checkbox" data-maker="twoEyes">${words('twoEyes')}</label></div>${colour('otherEye')}`)}
      ${group('details', colour('nose') + colour('innerEar'))}
      ${choice('ears')}${choice('tail')}
      ${choice('accessory')}<p class="hint locked-note" data-maker="lockedNote" role="status"></p>${group('colourAccessory', colour('accessory'), 'data-if="accessory"')}
      ${group('photo', `<p class="hint" data-i18n="photoPrivate"></p>
        <label class="file"><input type="file" accept="image/*" data-maker="file">${words('photoChoose')}</label>
        <p class="hint problem" data-maker="photoNote" role="status"></p>
        <div data-maker="photo" hidden>
          <div class="chips" role="radiogroup" data-i18n-label="photoFor">${['fur', 'second', 'eye', 'nose'].map((name) => (
    `<label class="chip" data-photo-for="${name}"><input type="radio" name="maker-photo" value="${name}">${words(colourKey(name))}</label>`)).join('')}</div>
          <p class="hint" data-i18n="photoTap"></p>
          <div class="photo"><canvas data-i18n-label="photoLabel" role="img" width="0" height="0"></canvas><i hidden></i></div>
          <button type="button" data-maker="photoRemove">${words('photoRemove')}</button>
        </div>`)}
      ${group('share', `<p class="hint" data-i18n="shareHolds"></p>
        <div class="row"><input type="text" dir="ltr" readonly data-maker="code" data-i18n-label="share"><button type="button" data-maker="copy">${words('copy')}</button></div>
        <label class="hint" for="maker-code" data-i18n="codeFrom"></label>
        <div class="row"><input id="maker-code" type="text" dir="ltr" autocomplete="off" autocapitalize="off" spellcheck="false" data-maker="paste"><button type="button" data-maker="use">${words('codeUse')}</button></div>
        <p class="hint" data-maker="codeNote" role="status"></p>`)}
    </div>
  </div>
  <footer>
    <div data-maker="saving"><button type="button" class="primary" data-maker="save">${words('save')}</button></div>
    <div data-maker="asking" role="alertdialog" aria-labelledby="maker-question" hidden><p id="maker-question" data-i18n="leaveUnsaved"></p>
      <button type="button" data-maker="leave">${words('leave')}</button><button type="button" class="primary" data-maker="stay">${words('stay')}</button></div>
  </footer>`;

/* ---------- How it works ---------- */

/**
 * dialog is an empty <dialog>. onOpen(whether) lets the desktop rest, onSave gets the
 * new cat, and level() says which outfits are unlocked. The others can be tried on, but
 * they never become part of the design.
 */
export function createMaker({ dialog, reducedMotion, onOpen, onSave, level = () => 1 }) {
  let draft;
  let shown; // the design in the preview
  let trying; // a locked outfit he only wears in the preview
  let tom;
  let photo;
  let busy = false;
  let kept = false; // a focus session interrupted, so the changes are still here next time
  let leaving = false;
  let frame = 0;
  const find = (selector) => dialog.querySelector(selector);
  const all = (selector) => [...dialog.querySelectorAll(selector)];
  const part = (name) => find(`[data-maker="${name}"]`);
  const colourOf = (name) => {
    const { colours } = draft.cat;
    return colours[name] ?? (name === 'otherEye' ? colours.eye ?? TOMS.eye : TOMS[name]);
  };

  /** Every change goes through here. Changes with the same step are undone together. */
  function change(more, step) {
    draft.change({ ...draft.cat, ...more, colours: { ...draft.cat.colours, ...more.colours } }, step);
    if (!step) draft.settle();
    update();
  }
  const setColour = (name, value, step) => change({ colours: { [name]: value } }, step);
  const say = (key) => {
    part('codeNote').textContent = key ? t(key) : '';
  };

  function update() {
    const { cat } = draft;
    for (const input of all('[data-part-choice]')) input.checked = String(cat[input.dataset.partChoice]) === input.value;
    for (const input of all('[data-part-choice="accessory"]')) {
      const needs = levelFor('outfit', input.value);
      // What he wears already can stay, also when it was unlocked on another device.
      const locked = needs > level() && input.value !== cat.accessory;
      input.parentElement.classList.toggle('locked', locked);
      input.parentElement.querySelector('small').textContent = locked ? t('level', { level: needs }) : '';
      input.checked = input.value === (trying ?? cat.accessory);
    }
    part('lockedNote').textContent = trying ? t('onlyTrying', { level: levelFor('outfit', trying) }) : '';
    for (const input of all('[data-part-toggle]')) input.checked = cat[input.dataset.partToggle];
    const { gender, name, ...look } = cat;
    for (const button of all('[data-ready]')) {
      const { name: noName, gender: noGender, ...ready } = READY_MADE[button.dataset.ready];
      button.setAttribute('aria-pressed', String(sameCat(ready, look)));
    }
    const furs = coloursShown(cat);
    const visible = { fur: true, second: furs.includes('second'), third: furs.includes('third'), otherEye: Boolean(cat.colours.otherEye) };
    for (const box of all('[data-colour]')) {
      const { colour: id } = box.dataset;
      box.hidden = visible[id] === false;
      const value = colourOf(id);
      box.querySelector('[data-any]').value = value;
      let natural = false;
      for (const button of box.querySelectorAll('.swatch')) {
        const same = button.dataset.value === value;
        natural ||= same;
        button.setAttribute('aria-pressed', String(same));
      }
      box.querySelector('[data-any]').classList.toggle('chosen', !natural);
    }
    find('[data-if="layout"]').hidden = !WITH_LAYOUTS.includes(cat.pattern);
    find('[data-if="accessory"]').hidden = cat.accessory === 'none' || Boolean(trying);
    part('twoEyes').checked = visible.otherEye;
    const second = find('[data-photo-for="second"]');
    second.hidden = !visible.second;
    if (second.hidden && second.firstElementChild.checked) find('[data-photo-for="fur"] input').checked = true;
    part('undo').setAttribute('aria-disabled', String(!draft.canUndo));
    const typed = find('#maker-name');
    if (cleanName(typed.value) !== name) typed.value = name;
    part('code').value = shareCat(cat);
    find('.pet').setAttribute('aria-label', t('pet', { cat: nameInText(name) }));
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(show);
  }
  /** Draw the new design, at most once per frame while a colour is being dragged. */
  function show() {
    const cat = trying
      ? { ...draft.cat, accessory: trying, colours: { ...draft.cat.colours, accessory: OWN_COLOURS[trying] } } : draft.cat;
    if (shown && sameCat({ ...shown, name: '', gender: 'he' }, { ...cat, name: '', gender: 'he' })) return;
    shown = cat;
    tom.setLook(cat);
  }

  function ask(asking) {
    part('asking').hidden = !asking;
    part('saving').hidden = asking;
    if (asking) part('stay').focus();
  }
  function close() {
    leaving = true;
    dialog.close();
  }
  const mayClose = () => (draft.changed ? ask(true) : close());

  async function copy() {
    const field = part('code');
    try {
      await navigator.clipboard.writeText(field.value);
      say('copied');
    } catch {
      field.focus();
      field.select();
      say('copyByHand');
    }
  }
  function useCode() {
    const { cat, problem } = readShared(part('paste').value);
    if (problem) return say(problem === 'newer' ? 'codeNewer' : 'codeBad');
    part('paste').value = '';
    const locked = levelFor('outfit', cat.accessory) > level();
    replace(locked ? { ...cat, accessory: 'none' } : cat);
    return say(locked ? 'codeLocked' : 'codeUsed');
  }

  const ACTIONS = {
    close: mayClose,
    leave: close,
    stay() {
      ask(false);
      part('save').focus();
    },
    async save() {
      await onSave(draft.cat);
      close();
    },
    turn: () => tom.turnAround(),
    undo() {
      trying = undefined;
      draft.undo();
      update();
    },
    random: () => replace(randomCat(draft.cat, Math.random, OPTIONS.accessory.filter((name) => levelFor('outfit', name) <= level()))),
    tom: () => replace(TOM),
    copy,
    use: useCode,
    photoRemove: () => photo.drop(),
  };
  /** Take over a whole design, so no colour of the old one stays behind. */
  function replace(next) {
    trying = undefined;
    draft.settle();
    draft.change(next);
    draft.settle();
    update();
  }

  function build() {
    dialog.innerHTML = PAGE;
    for (const button of all('[data-ready]')) button.prepend(drawCat('sitting', { look: READY_MADE[button.dataset.ready] }));
    for (const button of all('.swatch')) button.style.backgroundColor = button.dataset.value;
    tom = createTom({
      place: find('.maker-cat'), head: find('.pet'), look: draft.cat, reducedMotion, staysSitting: true,
    });
    listen({ tom, area: find('.maker-cat'), head: find('.pet'), typing: false });
    photo = createPhoto({
      file: part('file'),
      canvas: find('canvas'),
      dot: find('.photo i'),
      onPick: (value) => setColour(find('input[name="maker-photo"]:checked').value, value),
      onChange({ shown: there, failed }) {
        part('photo').hidden = !there;
        part('photoNote').textContent = failed ? t('photoBad') : '';
      },
    });
    find('[data-photo-for="fur"] input').checked = true;

    dialog.addEventListener('click', ({ target }) => {
      const button = target.closest('button');
      if (!button) return;
      const { maker, ready, value } = button.dataset;
      if (maker) ACTIONS[maker]?.();
      else if (value) setColour(button.closest('[data-colour]').dataset.colour, value);
      else if (ready) {
        const { name, gender } = ready === 'tom' ? TOM : draft.cat;
        replace({ ...READY_MADE[ready], name, gender });
      }
    });
    dialog.addEventListener('input', ({ target }) => {
      const { partChoice, partToggle, any, maker } = target.dataset;
      if (partChoice === 'accessory') {
        trying = undefined;
        if (levelFor('outfit', target.value) > level() && target.value !== draft.cat.accessory) {
          trying = target.value;
          update();
          return;
        }
        const now = draft.cat.colours.accessory;
        const chosen = now && !Object.values(OWN_COLOURS).includes(now) ? now : undefined;
        change({ accessory: target.value, colours: { accessory: chosen ?? OWN_COLOURS[target.value] } });
      } else if (partChoice) change({ [partChoice]: partChoice === 'layout' ? Number(target.value) : target.value });
      else if (partToggle) change({ [partToggle]: target.checked });
      else if (any !== undefined) {
        const { colour: name } = target.closest('[data-colour]').dataset;
        setColour(name, target.value, `colour ${name}`);
      } else if (maker === 'twoEyes') {
        setColour('otherEye', target.checked ? NATURAL.otherEye.find((value) => value !== colourOf('eye')) : undefined);
      } else if (target.id === 'maker-name') change({ name: target.value }, 'name');
      else if (maker === 'paste') say('');
    });
    dialog.addEventListener('change', ({ target }) => {
      if (target.id === 'maker-name') target.value = draft.cat.name;
      draft.settle();
    });
    part('code').addEventListener('focus', ({ target }) => target.select());
  }

  dialog.addEventListener('cancel', (event) => {
    if (event.target !== dialog) return; // closing the file picker is also a cancel
    event.preventDefault();
    if (part('asking').hidden) mayClose();
    else ACTIONS.stay();
  });
  dialog.addEventListener('close', () => {
    // Some browsers close it at the second Escape or Back, whatever the page says.
    if (!leaving && draft.changed) {
      dialog.showModal();
      ask(true);
      return;
    }
    photo.drop();
    cancelAnimationFrame(frame);
    tom.rest(true);
    onOpen(false);
  });

  return {
    open(saved) {
      if (busy || dialog.open) return;
      if (!kept) draft = createDraft(saved);
      kept = false;
      leaving = false;
      trying = undefined;
      if (!tom) build();
      translate(dialog);
      for (const box of all('[data-colour]')) {
        const name = t(colourKey(box.dataset.colour));
        box.querySelector('[data-any]').setAttribute('aria-label', t('anyColour', { part: name }));
        box.querySelectorAll('.swatch').forEach((button, i) => button.setAttribute('aria-label', t('readyColour', { part: name, number: i + 1 })));
      }
      ask(false);
      part('paste').value = '';
      say('');
      onOpen(true);
      dialog.showModal();
      find('.maker-options').scrollTop = 0;
      tom.faceForward();
      tom.rest(false);
      update();
    },
    /** It is closed during focus. A session can also start on another tab. */
    setBusy(value) {
      busy = value;
      if (!busy || !dialog.open) return;
      kept = draft.changed;
      close();
    },
  };
}
